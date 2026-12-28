// Main "Tidy up…" and "Spring clean…" workbench page: Recipes, Custom Rules, Agent, visual impact bars, and undoable plan().

import { type Call, type Content, format, type Item, type Page, plan, ui } from "glint";
import { collectScope } from "../tidy/collect.ts";
import { buildPlanSteps, groupLabelOf, summarizeProposals } from "../tidy/plan.ts";
import { runRecipe } from "../tidy/recipes.ts";
import { applyCustomRules } from "../tidy/rules.ts";
import { findDesk, loadRules, recordRun, removeDesk, upsertDesk } from "../tidy/storage.ts";
import {
    type CaseStyle,
    type CustomRule,
    DEFAULT_OPTIONS,
    type Proposal,
    type RecipeId,
    type RecipeOptions,
    type Scope,
    type TimelineStyle,
} from "../tidy/types.ts";
import { say } from "../words.ts";
import { createAgentTab } from "./agent.ts";
import { createRulesEditor } from "./rules-ui.ts";

export interface WorkbenchLaunch {
    readonly items: readonly Item[];
    readonly initialRecipe?: RecipeId;
    readonly initialMode?: "recipes" | "rules" | "agent";
    readonly initialOptions?: Partial<RecipeOptions>;
    readonly onBack?: () => void;
}

type TabId = "recipes" | "rules" | "agent" | "skipped";

/** Command entry: opens Tidy workbench on the chosen folder(s) or selected files. */
export async function tidyCommand(call: Call): Promise<() => Page> {
    return openWorkbench(call, { items: call.items });
}

/** Command entry: opens Tidy workbench directly in Spring Clean mode on a folder. */
export async function springCleanCommand(call: Call): Promise<() => Page> {
    return openWorkbench(call, { items: call.items, initialRecipe: "spring" });
}

/** Builds a stateful Tidy workbench view (reused by commands, Sidebar Desk, and Ctrl+K search). */
export async function openWorkbench(
    call: Pick<Call, "progress" | "notify" | "copy" | "show" | "close">,
    launch: WorkbenchLaunch,
): Promise<() => Page> {
    if (launch.items.length === 0) throw new Error(say("Choose a folder or files to tidy first"));

    const savedDesk = launch.items.length === 1 && launch.items[0].isFolder
        ? await findDesk(launch.items[0].path)
        : undefined;

    let options: RecipeOptions = {
        ...DEFAULT_OPTIONS,
        ...(savedDesk?.options ?? {}),
        ...(launch.initialOptions ?? {}),
    };
    let recipe: RecipeId = launch.initialRecipe ?? savedDesk?.recipe ?? "downloads";
    let tab: TabId = launch.initialMode ?? (savedDesk?.mode === "rules" && !launch.initialRecipe ? "rules" : "recipes");
    let customRules: CustomRule[] = await loadRules();
    let isPinnedDesk = Boolean(savedDesk);
    let verifiedCopiesLoaded = false;

    const collect = (verifyCopies: boolean) =>
        collectScope(launch.items, {
            includeHidden: options.includeHidden,
            verifyCopies,
            inspectSubfolders: true,
            progress: (text) => call.progress(text),
        });

    await call.progress(say("Scanning files…"));
    let scope: Scope = await collect(recipe === "spring");
    verifiedCopiesLoaded = recipe === "spring";

    let proposals: Proposal[] = [];
    let ruleHits = new Map<string, number>();
    let agentProposals: Proposal[] = [];
    let excluded = new Set<string>();
    let overrides = new Map<string, Proposal>();
    const past: { excluded: Set<string>; overrides: Map<string, Proposal> }[] = [];
    const future: { excluded: Set<string>; overrides: Map<string, Proposal> }[] = [];

    function snapshot() {
        past.push({ excluded: new Set(excluded), overrides: new Map(overrides) });
        future.length = 0;
    }

    function undoPlanEdit() {
        const prev = past.pop();
        if (!prev) return;
        future.push({ excluded: new Set(excluded), overrides: new Map(overrides) });
        excluded = prev.excluded;
        overrides = prev.overrides;
    }

    function redoPlanEdit() {
        const next = future.pop();
        if (!next) return;
        past.push({ excluded: new Set(excluded), overrides: new Map(overrides) });
        excluded = next.excluded;
        overrides = next.overrides;
    }

    function recompute() {
        if (tab === "recipes") {
            proposals = runRecipe(recipe, scope, options);
        } else if (tab === "rules") {
            const evaluated = applyCustomRules(scope, customRules);
            proposals = evaluated.proposals;
            ruleHits = evaluated.hits;
        } else if (tab === "agent") {
            proposals = agentProposals;
        }
        // Keep overrides and exclusions that still match current proposals.
        const validIds = new Set(proposals.map((p) => p.id));
        for (const id of [...excluded]) {
            if (!validIds.has(id)) excluded.delete(id);
        }
        for (const id of [...overrides.keys()]) {
            if (!validIds.has(id)) overrides.delete(id);
        }
    }

    async function ensureSpringScan() {
        if (!verifiedCopiesLoaded) {
            await call.progress(say("Checking duplicate downloads…"));
            scope = await collect(true);
            verifiedCopiesLoaded = true;
        }
    }

    async function reloadScope() {
        await call.progress(say("Scanning files…"));
        scope = await collect(recipe === "spring");
        verifiedCopiesLoaded = recipe === "spring";
        recompute();
    }

    recompute();

    const rulesEditor = createRulesEditor({
        rules: () => customRules,
        setRules: (next) => {
            customRules = next;
            recompute();
        },
        hits: () => ruleHits,
        copy: call.copy,
        notify: call.notify,
    });

    const agentTab = await createAgentTab({
        scope,
        proposals: () => agentProposals,
        applyProposals: (next) => {
            agentProposals = next;
            if (tab === "agent") recompute();
            call.show();
        },
        progress: call.progress,
        show: call.show,
    });

    function effectiveProposals(): Proposal[] {
        return proposals.map((p) => overrides.get(p.id) ?? p);
    }

    function activeProposals(): Proposal[] {
        return effectiveProposals().filter((p) => !excluded.has(p.id));
    }

    async function applyPlan() {
        const chosen = activeProposals();
        if (chosen.length === 0) return;
        const steps = buildPlanSteps(chosen);
        if (steps.length === 0) throw new Error(say("All selected items are already in place"));

        const title = say("Tidy {name} ({n} changes)", { name: scope.baseName, n: chosen.length });
        const done = await plan(title, steps);
        if (done.length === 0) return;

        const moved = done.filter((step) => "move" in step).length;
        const renamed = done.filter((step) => "rename" in step).length;
        const recycled = done.filter((step) => "recycle" in step).length;
        const freedBytes = done.reduce((sum, step) => {
            if (!("recycle" in step)) return sum;
            const target = typeof step.recycle === "string" ? step.recycle : step.recycle.path;
            const hit = chosen.find((p) => p.item.path.toLowerCase() === target.toLowerCase());
            return sum + (hit?.item.size ?? 0);
        }, 0);
        await recordRun(
            {
                at: new Date().toISOString(),
                folder: scope.baseName,
                label: tab === "rules" ? say("Custom rules") : tab === "agent" ? say("Agent") : recipeLabel(recipe),
                moved,
                renamed,
                recycled,
                freedBytes,
            },
            !scope.isSelection ? scope.base : undefined,
        );
        call.notify(say("{n} changes applied (press Ctrl+Z in Glint to undo)", { n: done.length }));
        if (launch.onBack) launch.onBack();
        else call.close();
    }

    async function togglePinDesk() {
        if (scope.isSelection) return;
        if (isPinnedDesk) {
            await removeDesk(scope.base);
            isPinnedDesk = false;
            call.notify(say("Removed {name} from Tidy Desk", { name: scope.baseName }));
        } else {
            await upsertDesk({
                path: scope.base,
                name: scope.baseName,
                mode: tab === "rules" ? "rules" : "recipe",
                recipe,
                options,
            });
            isPinnedDesk = true;
            call.notify(say("Saved {name} to Tidy Desk", { name: scope.baseName }));
        }
    }

    async function switchRecipe(next: RecipeId) {
        recipe = next;
        excluded.clear();
        overrides.clear();
        past.length = 0;
        future.length = 0;
        if (next === "spring") await ensureSpringScan();
        recompute();
    }

    async function switchTab(next: TabId) {
        tab = next;
        if (next === "recipes" && recipe === "spring") await ensureSpringScan();
        recompute();
    }

    return () => {
        const all = effectiveProposals();
        const active = all.filter((p) => !excluded.has(p.id));
        const summary = summarizeProposals(active, scope.existingFolders);
        const onlyRecycles = active.length > 0 && active.every((p) => p.action === "recycle");

        const tabs: { value: TabId; label: string; icon: "sparkles" | "sliders-horizontal" | "bot" | "eye-off" }[] = [
            { value: "recipes", label: say("Recipes"), icon: "sparkles" },
            { value: "rules", label: say("Custom rules"), icon: "sliders-horizontal" },
            { value: "agent", label: say("Agent"), icon: "bot" },
            ...(scope.skipped.length > 0
                ? [{ value: "skipped" as const, label: say("Skipped ({n})", { n: scope.skipped.length }), icon: "eye-off" as const }]
                : []),
        ];

        return ui.page(
            say("Tidy {name}", { name: scope.baseName }),
            ui.tabs(tab, tabs, (value) => switchTab(value)),
            tab === "recipes" && showRecipeControls(recipe, options, switchRecipe, async (patch) => {
                const hiddenChanged = patch.includeHidden !== undefined && patch.includeHidden !== options.includeHidden;
                options = { ...options, ...patch };
                if (hiddenChanged) await reloadScope();
                else recompute();
            }),
            tab === "rules" && rulesEditor.show(),
            tab === "agent" && agentTab.show(),
            tab === "skipped" && showSkippedTab(scope),
            tab !== "skipped" && showPreviewSection(tab, all, active, summary, {
                onTickChange: (picked) => {
                    snapshot();
                    const pickedIds = new Set(picked.map((p) => p.id));
                    excluded = new Set(all.filter((p) => !pickedIds.has(p.id)).map((p) => p.id));
                },
                onSkipOne: (p) => {
                    snapshot();
                    excluded.add(p.id);
                },
                onSkipGroup: (p) => {
                    snapshot();
                    const group = groupLabelOf(p);
                    for (const row of all) {
                        if (groupLabelOf(row) === group) excluded.add(row.id);
                    }
                },
                onKeepOnlyMove: (p) => {
                    snapshot();
                    overrides.set(p.id, { ...p, action: "move", toName: p.item.name });
                },
                onKeepOnlyRename: (p) => {
                    snapshot();
                    overrides.set(p.id, { ...p, action: "rename", folder: "" });
                },
            }),
            launch.onBack && ui.button(say("Back"), launch.onBack, { icon: "arrow-left", keys: "Escape" }),
            ui.button(say("Undo"), undoPlanEdit, {
                icon: "undo-2",
                small: true,
                keys: "Ctrl+Z",
                off: past.length === 0,
            }),
            ui.button(say("Redo"), redoPlanEdit, {
                icon: "redo-2",
                small: true,
                keys: "Ctrl+Y",
                off: future.length === 0,
            }),
            !scope.isSelection &&
                ui.button(isPinnedDesk ? say("Unpin desk") : say("Save to Desk"), togglePinDesk, {
                    icon: isPinnedDesk ? "bookmark-x" : "bookmark-plus",
                }),
            ui.button(say("Apply {n} changes…", { n: active.length }), applyPlan, {
                main: !onlyRecycles,
                danger: onlyRecycles,
                icon: onlyRecycles ? "trash-2" : "check-check",
                off: active.length === 0 || agentTab.isBusy(),
            }),
        );
    };
}

function showRecipeControls(
    recipe: RecipeId,
    options: RecipeOptions,
    onRecipe: (next: RecipeId) => Promise<void>,
    onOptions: (patch: Partial<RecipeOptions>) => Promise<void>,
): Content {
    return [
        ui.columns(
            ui.choice(
                say("Recipe"),
                recipe,
                [
                    { value: "downloads", label: say("Downloads Desk") },
                    { value: "clusters", label: say("Topic Clusters") },
                    { value: "timeline", label: say("Timeline Archive") },
                    { value: "polish", label: say("Name Polish") },
                    { value: "kind", label: say("By Kind") },
                    { value: "extension", label: say("By Extension") },
                    { value: "unbox", label: say("Unbox Wrappers") },
                    { value: "spring", label: say("Spring Clean") },
                ],
                { id: "recipe", hint: recipeHint(recipe), change: (value) => onRecipe(value) },
            ),
            ui.switch(say("Include hidden files"), options.includeHidden, {
                id: "include-hidden",
                change: (value) => onOptions({ includeHidden: value }),
            }),
        ),
        recipe === "downloads" &&
            ui.columns(
                ui.switch(say("Group screenshots by month & paperwork by year"), options.splitYear, {
                    id: "dl-split",
                    change: (value) => onOptions({ splitYear: value }),
                }),
                ui.switch(say("Recycle unfinished downloads older than 1 day"), options.recycleTemp, {
                    id: "dl-temp",
                    change: (value) => onOptions({ recycleTemp: value }),
                }),
            ),
        recipe === "clusters" &&
            ui.slider(say("Minimum files per topic folder"), options.minClusterSize, {
                id: "cluster-min",
                min: 2,
                max: 6,
                step: 1,
                change: (value) => onOptions({ minClusterSize: value }),
            }),
        recipe === "timeline" &&
            ui.columns(
                ui.choice<TimelineStyle>(
                    say("Folder layout"),
                    options.timelineStyle,
                    [
                        { value: "yearFullMonth", label: "2026\\2026-12" },
                        { value: "yearMonth", label: "2026\\12" },
                        { value: "year", label: "2026" },
                        { value: "shelves", label: say("Age shelves (This week, This month…)") },
                    ],
                    { id: "time-style", change: (value) => onOptions({ timelineStyle: value }) },
                ),
                ui.number(say("Only files older than"), options.olderThanDays, {
                    id: "time-older",
                    min: 0,
                    unit: say("days"),
                    hint: say("0 includes every file"),
                    change: (value) => onOptions({ olderThanDays: Math.max(0, value ?? 0) }),
                }),
            ),
        recipe === "polish" &&
            ui.columns(
                ui.choice<CaseStyle>(
                    say("Casing"),
                    options.caseStyle,
                    [
                        { value: "keep", label: say("Keep as is") },
                        { value: "title", label: say("Title Case") },
                        { value: "sentence", label: say("Sentence case") },
                        { value: "kebab", label: "kebab-case" },
                        { value: "snake", label: "snake_case" },
                        { value: "lower", label: say("lowercase") },
                    ],
                    { id: "polish-case", change: (value) => onOptions({ caseStyle: value }) },
                ),
                ui.switch(say("Prefix with modified date"), options.addDatePrefix, {
                    id: "polish-date",
                    change: (value) => onOptions({ addDatePrefix: value }),
                }),
                ui.switch(say("Strip trailing (1), (2)"), options.stripCopyNumbers, {
                    id: "polish-nums",
                    change: (value) => onOptions({ stripCopyNumbers: value }),
                }),
            ),
        recipe === "spring" &&
            ui.number(say("Recycle installers older than"), options.staleInstallerDays, {
                id: "spring-days",
                min: 1,
                unit: say("days"),
                hint: say("Also sweeps stale temp files, empty folders, and hash-verified duplicate copies"),
                change: (value) => onOptions({ staleInstallerDays: Math.max(1, value ?? 30) }),
            }),
    ];
}

interface PreviewActions {
    onTickChange: (picked: Proposal[]) => void;
    onSkipOne: (proposal: Proposal) => void;
    onSkipGroup: (proposal: Proposal) => void;
    onKeepOnlyMove: (proposal: Proposal) => void;
    onKeepOnlyRename: (proposal: Proposal) => void;
}

function showPreviewSection(
    tab: TabId,
    all: readonly Proposal[],
    active: readonly Proposal[],
    summary: ReturnType<typeof summarizeProposals>,
    actions: PreviewActions,
): Content {
    if (all.length === 0) {
        if (tab === "agent") return null;
        return ui.note(say("Everything here is already tidy for this view."), "good");
    }

    const sorted = [...all].sort(
        (a, b) => groupLabelOf(a).localeCompare(groupLabelOf(b)) || a.item.name.localeCompare(b.item.name),
    );
    const activeSet = new Set(active.map((p) => p.id));

    return [
        ui.columns(
            ui.facts({
                [say("Selected changes")]: say("{n} of {total}", { n: active.length, total: all.length }),
                [say("Breakdown")]: format.facts([
                    summary.moves > 0 && say("{n} moves", { n: summary.moves }),
                    summary.renames > 0 && say("{n} renames", { n: summary.renames }),
                    summary.both > 0 && say("{n} rename & move", { n: summary.both }),
                    summary.recycles > 0 && say("{n} to Recycle Bin", { n: summary.recycles }),
                ]),
            }),
            (summary.newFolders.length > 0 || summary.freedBytes > 0) &&
                ui.facts({
                    [say("New folders")]: summary.newFolders.length > 0 ? summary.newFolders.length : null,
                    [say("Space freed")]: summary.freedBytes > 0 ? { size: summary.freedBytes } : null,
                }),
        ),
        ui.table(
            [
                { title: say("Item"), value: (p: Proposal) => p.item },
                { title: say("Action"), value: (p: Proposal) => actionChip(p) },
                { title: say("Becomes"), value: (p: Proposal) => becomesValue(p) },
                { title: say("Why"), value: (p: Proposal) => p.reason },
            ],
            sorted,
            {
                id: "plan-table",
                group: (p) => groupLabelOf(p),
                pick: "many",
                picked: sorted.filter((p) => activeSet.has(p.id)),
                item: (p) => p.item,
                change: actions.onTickChange,
                menu: [
                    { label: say("Skip this item"), icon: "ban", press: actions.onSkipOne },
                    { label: say("Skip this group"), icon: "layers-minus", press: actions.onSkipGroup },
                    {
                        label: say("Keep only move"),
                        icon: "folder-input",
                        when: (p) => p.action === "both",
                        press: actions.onKeepOnlyMove,
                    },
                    {
                        label: say("Keep only rename"),
                        icon: "pencil",
                        when: (p) => p.action === "both",
                        press: actions.onKeepOnlyRename,
                    },
                ],
            },
        ),
        summary.bars.length > 1 && ui.bars(summary.bars.slice(0, 6)),
    ];
}

function showSkippedTab(scope: Scope): Content {
    return ui.table(
        [
            { title: say("Item"), value: (s) => s.item },
            { title: say("Why it was skipped"), value: (s) => s.why },
        ],
        scope.skipped,
        { id: "skipped-table", item: (s) => s.item },
    );
}

function actionChip(proposal: Proposal) {
    if (proposal.action === "recycle") return { chip: say("Recycle"), tone: "warn" as const };
    if (proposal.extraRecycle) return { chip: say("Unbox"), tone: "good" as const };
    if (proposal.action === "both") return { chip: say("Rename & Move"), tone: "good" as const };
    if (proposal.action === "rename") return { chip: say("Rename"), tone: "info" as const };
    return { chip: say("Move"), tone: "info" as const };
}

function becomesValue(proposal: Proposal) {
    if (proposal.action === "recycle") return say("Recycle Bin");
    if (proposal.action === "rename") return { file: proposal.toName };
    if (proposal.extraRecycle) return { file: proposal.toName };
    if (proposal.action === "both") return { file: `${proposal.folder}\\${proposal.toName}` };
    return { folder: proposal.folder };
}

export function recipeLabel(recipe: RecipeId): string {
    switch (recipe) {
        case "downloads":
            return say("Downloads Desk");
        case "clusters":
            return say("Topic Clusters");
        case "timeline":
            return say("Timeline Archive");
        case "polish":
            return say("Name Polish");
        case "kind":
            return say("By Kind");
        case "extension":
            return say("By Extension");
        case "unbox":
            return say("Unbox Wrappers");
        case "spring":
            return say("Spring Clean");
    }
}

function recipeHint(recipe: RecipeId): string {
    switch (recipe) {
        case "downloads":
            return say("Files screenshots, paperwork, installers, archives, media and code into clean folders");
        case "clusters":
            return say("Groups loose files that share a project or topic prefix into their own folders");
        case "timeline":
            return say("Files items by year, month, or age shelves, optionally leaving recent files loose");
        case "polish":
            return say("Decodes %20 links, cleans Copy chains and repeated extensions, and normalizes casing");
        case "kind":
            return say("Sorts files into broad categories: Pictures, Documents, Videos, Audio, Archives, Code");
        case "extension":
            return say("Sorts files into one folder per file type (PDF, PNG, ZIP…)");
        case "unbox":
            return say("Lifts single files out of redundant wrapper subfolders and recycles the empty shells");
        case "spring":
            return say("Sweeps stale downloads, old installers, empty folders, and hash-verified duplicate copies");
    }
}
