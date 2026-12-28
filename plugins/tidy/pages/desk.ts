// Sidebar "Tidy" place: Saved Desks with live clutter counts, Sweep All, Drop-to-Tidy, Custom Rules, and History.

import { type Content, folders, format, type Item, type Page, plan, type Stay, ui } from "glint";
import { collectScope } from "../tidy/collect.ts";
import { buildPlanSteps, summarizeProposals } from "../tidy/plan.ts";
import { runRecipe } from "../tidy/recipes.ts";
import { applyCustomRules } from "../tidy/rules.ts";
import {
    loadBadgesEnabled,
    loadDesks,
    loadRules,
    loadRuns,
    pathKey,
    recordRun,
    removeDesk,
    saveBadgesEnabled,
    upsertDesk,
} from "../tidy/storage.ts";
import { type CustomRule, DEFAULT_OPTIONS, type DeskConfig, type Proposal, type RunRecord } from "../tidy/types.ts";
import { say } from "../words.ts";
import { createRulesEditor } from "./rules-ui.ts";
import { openWorkbench, recipeLabel } from "./tidy.ts";

type DeskTab = "desks" | "rules" | "history";

interface DeskRow {
    readonly config: DeskConfig;
    readonly item: Item | null;
    readonly proposals: readonly Proposal[];
    readonly count: number | null;
}

/** Sidebar place entry for Tidy. */
export async function deskPlace(stay: Stay): Promise<() => Page> {
    let tab: DeskTab = "desks";
    let customRules: CustomRule[] = await loadRules();
    let runs: RunRecord[] = await loadRuns();
    let badgesEnabled = await loadBadgesEnabled();
    let rows: DeskRow[] = [];
    let activeChild: (() => Page) | null = null;

    async function refreshDesks() {
        const [configs, pickedFolders] = await Promise.all([loadDesks(), folders.all()]);
        const pickedByKey = new Map(pickedFolders.map((item) => [pathKey(item.path), item]));

        // Merge any picked folder that doesn't have an explicit DeskConfig yet.
        const mergedConfigs = [...configs];
        const seen = new Set(configs.map((c) => pathKey(c.path)));
        for (const folder of pickedFolders) {
            const key = pathKey(folder.path);
            if (!seen.has(key)) {
                seen.add(key);
                const created: DeskConfig = {
                    path: folder.path,
                    name: folder.name,
                    mode: "recipe",
                    recipe: "downloads",
                };
                mergedConfigs.push(created);
                await upsertDesk(created);
            }
        }

        const nextRows: DeskRow[] = [];
        for (const config of mergedConfigs) {
            const item = pickedByKey.get(pathKey(config.path)) ?? null;
            if (!item) {
                nextRows.push({ config, item: null, proposals: [], count: null });
                continue;
            }
            try {
                const options = { ...DEFAULT_OPTIONS, ...(config.options ?? {}) };
                const scope = await collectScope([item], {
                    includeHidden: options.includeHidden,
                    verifyCopies: false,
                    inspectSubfolders: config.recipe === "unbox" || config.recipe === "spring",
                });
                const proposals =
                    config.mode === "rules"
                        ? applyCustomRules(scope, customRules).proposals
                        : runRecipe(config.recipe, scope, options);
                nextRows.push({ config, item, proposals, count: proposals.length });
            } catch {
                nextRows.push({ config, item, proposals: [], count: null });
            }
        }
        rows = nextRows;
        runs = await loadRuns();
    }

    await stay.progress(say("Checking your Tidy Desks…"));
    await refreshDesks();

    const rulesEditor = createRulesEditor({
        rules: () => customRules,
        setRules: (next) => {
            customRules = next;
        },
        copy: stay.copy,
        notify: stay.notify,
    });

    async function openChild(items: readonly Item[], config?: DeskConfig) {
        activeChild = await openWorkbench(stay, {
            items,
            initialRecipe: config?.recipe,
            initialMode: config?.mode === "rules" ? "rules" : "recipes",
            initialOptions: config?.options,
            onBack: () => {
                activeChild = null;
                void refreshDesks().then(() => stay.show());
            },
        });
        stay.show();
    }

    async function addFolder() {
        const picked = await folders.pick(say("Choose a folder to add to your Tidy Desk"));
        if (!picked) return;
        await upsertDesk({
            path: picked.path,
            name: picked.name,
            mode: "recipe",
            recipe: "downloads",
        });
        await refreshDesks();
        stay.notify(say("Added {name} to Tidy Desk", { name: picked.name }));
    }

    async function forgetDesk(row: DeskRow) {
        await removeDesk(row.config.path);
        if (row.item) await folders.forget(row.item);
        await refreshDesks();
        stay.notify(say("Removed {name} from Tidy Desk", { name: row.config.name }));
    }

    async function sweepAll() {
        const allProposals = rows.flatMap((row) => row.proposals);
        if (allProposals.length === 0) return;
        const steps = buildPlanSteps(allProposals);
        if (steps.length === 0) return;

        const done = await plan(say("Sweep all Tidy Desks ({n} changes)", { n: allProposals.length }), steps);
        if (done.length === 0) return;

        const emptyMap = new Map<string, string>();
        for (const row of rows) {
            if (row.proposals.length === 0) continue;
            const summary = summarizeProposals(row.proposals, emptyMap);
            await recordRun(
                {
                    at: new Date().toISOString(),
                    folder: row.config.name,
                    label: row.config.mode === "rules" ? say("Custom rules") : recipeLabel(row.config.recipe),
                    moved: summary.moves + summary.both,
                    renamed: summary.renames + summary.both,
                    recycled: summary.recycles,
                    freedBytes: summary.freedBytes,
                },
                row.config.path,
            );
        }
        stay.notify(say("{n} changes applied (press Ctrl+Z in Glint to undo)", { n: allProposals.length }));
        await refreshDesks();
    }

    async function toggleBadges(enabled: boolean) {
        badgesEnabled = enabled;
        await saveBadgesEnabled(enabled);
    }

    return () => {
        if (activeChild) return activeChild();

        const totalPending = rows.reduce((sum, row) => sum + (row.count ?? 0), 0);

        return ui.page(
            say("Tidy"),
            ui.dropped(say("Tidy these files or folders"), (items) => openChild(items)),
            ui.tabs<DeskTab>(
                tab,
                [
                    { value: "desks", label: say("Desks"), icon: "inbox" },
                    { value: "rules", label: say("Custom rules"), icon: "sliders-horizontal" },
                    { value: "history", label: say("History"), icon: "clock" },
                ],
                async (next) => {
                    tab = next;
                    if (next === "desks" || next === "history") await refreshDesks();
                },
            ),
            tab === "desks" && showDesksTab(rows, badgesEnabled, {
                onOpen: (row) => {
                    if (row.item) return openChild([row.item], row.config);
                    return addFolder();
                },
                onRemove: forgetDesk,
                onAdd: addFolder,
                onRefresh: refreshDesks,
                onToggleBadges: toggleBadges,
            }),
            tab === "rules" && rulesEditor.show(),
            tab === "history" && showHistoryTab(runs),
            tab === "desks" &&
                ui.button(say("Add folder…"), addFolder, { icon: "folder-plus", main: rows.length === 0 }),
            tab === "desks" &&
                totalPending > 0 &&
                ui.button(say("Sweep all ({n})…", { n: totalPending }), sweepAll, {
                    main: true,
                    icon: "broom-sparkles",
                }),
        );
    };
}

interface DesksCallbacks {
    onOpen: (row: DeskRow) => Promise<void>;
    onRemove: (row: DeskRow) => Promise<void>;
    onAdd: () => Promise<void>;
    onRefresh: () => Promise<void>;
    onToggleBadges: (enabled: boolean) => Promise<void>;
}

function showDesksTab(rows: readonly DeskRow[], badgesEnabled: boolean, cb: DesksCallbacks): Content {
    return [
        ui.switch(say("Show live badges on Tidy Desk folders"), badgesEnabled, {
            id: "desk-badges",
            hint: say("Shows how many items match your saved recipe when you open a pinned desk folder"),
            change: cb.onToggleBadges,
        }),
        rows.length === 0
            ? ui.note(
                  say(
                      "Add recurring folders like Downloads or Desktop to keep them one click from tidy — or drop files right onto this page.",
                  ),
                  "info",
              )
            : ui.table(
                  [
                      {
                          title: say("Folder"),
                          value: (row: DeskRow) => row.item ?? { folder: row.config.name, path: row.config.path },
                      },
                      {
                          title: say("Recipe"),
                          value: (row: DeskRow) =>
                              row.config.mode === "rules" ? say("Custom rules") : recipeLabel(row.config.recipe),
                      },
                      {
                          title: say("Status"),
                          value: (row: DeskRow) => statusChip(row),
                      },
                      {
                          title: say("Last tidied"),
                          value: (row: DeskRow) =>
                              row.config.lastRun ? format.date(new Date(row.config.lastRun)) : say("Never"),
                      },
                  ],
                  rows,
                  {
                      id: "desks-table",
                      item: (row) => row.item ?? { path: row.config.path, isFolder: true },
                      open: cb.onOpen,
                      menu: [
                          { label: say("Tidy now…"), icon: "broom-sparkles", press: cb.onOpen },
                          { label: say("Remove from Desk"), icon: "bookmark-x", danger: true, press: cb.onRemove },
                      ],
                  },
              ),
        rows.length > 0 && ui.button(say("Refresh"), cb.onRefresh, { icon: "refresh-cw" }),
    ];
}

function showHistoryTab(runs: readonly RunRecord[]): Content {
    if (runs.length === 0) {
        return ui.note(say("No tidy runs yet. Applied plans are logged here so you can track what was organized."), "info");
    }
    return ui.table(
        [
            { title: say("When"), value: (r: RunRecord) => new Date(r.at), kind: "date" },
            { title: say("Folder"), value: (r: RunRecord) => r.folder },
            { title: say("Mode"), value: (r: RunRecord) => r.label },
            { title: say("Moved"), value: (r: RunRecord) => r.moved, kind: "number" },
            { title: say("Renamed"), value: (r: RunRecord) => r.renamed, kind: "number" },
            { title: say("Recycled"), value: (r: RunRecord) => r.recycled, kind: "number" },
            {
                title: say("Freed"),
                value: (r: RunRecord) => (r.freedBytes > 0 ? { size: r.freedBytes } : null),
                kind: "size",
            },
        ],
        runs,
        { id: "history-table" },
    );
}

function statusChip(row: DeskRow) {
    if (!row.item) return { chip: say("Open folder to tidy"), tone: "info" as const };
    if (row.count === null) return { chip: say("Unreadable"), tone: "warn" as const };
    if (row.count === 0) return { chip: say("All tidy"), tone: "good" as const };
    return { chip: say("{n} to tidy", { n: row.count }), tone: "info" as const };
}
