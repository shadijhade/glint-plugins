// Reusable Custom Rules editor section: list, live hit counts, add/edit form, priority reorder, and JSON import/export.

import { type Content, ui } from "glint";
import { kindLabel } from "../tidy/recipes.ts";
import { exportRulesJson, parseRulesJson, starterRules } from "../tidy/rules.ts";
import { validateRelativeFolder } from "../tidy/safety.ts";
import { saveRules } from "../tidy/storage.ts";
import type { ActionKind, CustomRule, FileKind } from "../tidy/types.ts";
import { say } from "../words.ts";

export interface RulesEditorHost {
    readonly rules: () => readonly CustomRule[];
    readonly setRules: (rules: CustomRule[]) => void;
    /** Optional per-rule hit count when editing rules inside a live folder workbench. */
    readonly hits?: () => ReadonlyMap<string, number>;
    readonly copy: (text: string) => Promise<void>;
    readonly notify: (text: string) => void;
}

interface DraftRule {
    id: string;
    name: string;
    kind: FileKind | "any";
    extensions: string;
    nameMatch: string;
    minAgeDays: number | null;
    minSizeMb: number | null;
    action: ActionKind;
    folder: string;
    rename: string;
}

function emptyDraft(): DraftRule {
    return {
        id: "",
        name: "",
        kind: "any",
        extensions: "",
        nameMatch: "",
        minAgeDays: null,
        minSizeMb: null,
        action: "move",
        folder: "{kind}",
        rename: "{date} {clean}",
    };
}

function draftFromRule(rule: CustomRule): DraftRule {
    return {
        id: rule.id,
        name: rule.name,
        kind: rule.when.kind ?? "any",
        extensions: (rule.when.extensions ?? []).join(", "),
        nameMatch: rule.when.nameMatch ?? "",
        minAgeDays: rule.when.minAgeDays ?? null,
        minSizeMb: rule.when.minSizeMb ?? null,
        action: rule.then.kind,
        folder: rule.then.folder ?? "",
        rename: rule.then.rename ?? "",
    };
}

const KIND_CHOICES: readonly (FileKind | "any")[] = [
    "any", "screenshot", "paperwork", "installer", "archive", "picture", "video", "audio", "document", "code",
    "asset", "unfinished", "other",
];

/** Creates an interactive Custom Rules editor controller usable in both Tidy workbench and Sidebar Desk. */
export function createRulesEditor(host: RulesEditorHost): { show: () => Content } {
    let mode: "list" | "edit" | "import" = "list";
    let draft: DraftRule = emptyDraft();
    let importText = "";
    let formError = "";

    async function persist(next: CustomRule[]) {
        host.setRules(next);
        await saveRules(next);
    }

    async function toggle(rule: CustomRule) {
        const next = host.rules().map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r));
        await persist(next);
    }

    async function moveOrder(rule: CustomRule, delta: -1 | 1) {
        const list = [...host.rules()];
        const at = list.findIndex((r) => r.id === rule.id);
        const to = at + delta;
        if (at < 0 || to < 0 || to >= list.length) return;
        [list[at], list[to]] = [list[to], list[at]];
        await persist(list);
    }

    async function remove(rule: CustomRule) {
        await persist(host.rules().filter((r) => r.id !== rule.id));
    }

    async function loadStarters() {
        const existing = new Set(host.rules().map((r) => r.id));
        const added = starterRules().filter((r) => !existing.has(r.id));
        if (added.length === 0) {
            host.notify(say("Starter rules are already loaded"));
            return;
        }
        await persist([...host.rules(), ...added]);
        host.notify(say("Added {n} starter rules", { n: added.length }));
    }

    async function saveDraft() {
        formError = "";
        const name = draft.name.trim();
        if (!name) {
            formError = say("Give this rule a name");
            return;
        }
        const folder = draft.folder.trim();
        const rename = draft.rename.trim();
        if (draft.action === "move" || draft.action === "both") {
            const sample = folder.replace(/\{[a-z]+\}/gi, "sample");
            const checked = validateRelativeFolder(sample);
            if (!folder || !checked.ok || !checked.folder) {
                formError = say("Enter a destination folder, such as Paperwork\\{year}");
                return;
            }
        }
        if ((draft.action === "rename" || draft.action === "both") && !rename) {
            formError = say("Enter a rename pattern, such as {date} {clean}");
            return;
        }
        const extensions = draft.extensions
            .split(/[,\s;]+/)
            .map((ext) => ext.trim().replace(/^\./, "").toLowerCase())
            .filter(Boolean);

        const built: CustomRule = {
            id: draft.id || `rule-${Date.now()}-${Math.floor(Math.random() * 10_000)}`,
            name,
            enabled: true,
            when: {
                kind: draft.kind,
                ...(extensions.length > 0 ? { extensions } : {}),
                ...(draft.nameMatch.trim() ? { nameMatch: draft.nameMatch.trim() } : {}),
                ...(draft.minAgeDays !== null && draft.minAgeDays > 0 ? { minAgeDays: draft.minAgeDays } : {}),
                ...(draft.minSizeMb !== null && draft.minSizeMb > 0 ? { minSizeMb: draft.minSizeMb } : {}),
            },
            then: {
                kind: draft.action,
                ...(draft.action === "move" || draft.action === "both" ? { folder } : {}),
                ...(draft.action === "rename" || draft.action === "both" ? { rename } : {}),
            },
        };

        const current = host.rules();
        const exists = current.some((r) => r.id === built.id);
        const next = exists
            ? current.map((r) => (r.id === built.id ? { ...built, enabled: r.enabled } : r))
            : [...current, built];
        await persist(next);
        mode = "list";
    }

    async function doImport() {
        formError = "";
        try {
            const imported = parseRulesJson(importText);
            const existing = new Set(host.rules().map((r) => r.id));
            const merged = [...host.rules()];
            for (const rule of imported) {
                const id = existing.has(rule.id) ? `${rule.id}-${merged.length}` : rule.id;
                existing.add(id);
                merged.push({ ...rule, id });
            }
            await persist(merged);
            importText = "";
            mode = "list";
            host.notify(say("Imported {n} rules", { n: imported.length }));
        } catch (error) {
            formError = error instanceof Error ? error.message : say("That isn't valid JSON");
        }
    }

    async function doExport() {
        await host.copy(exportRulesJson(host.rules()));
        host.notify(say("Copied rules as JSON"));
    }

    function showEditForm(): Content {
        return [
            ui.text(draft.id ? say("Edit rule") : say("New rule")),
            formError && ui.note(formError, "bad"),
            ui.input(say("Rule name"), draft.name, {
                id: "rule-name",
                placeholder: say("For example: Invoices by year"),
                change: (value) => void (draft.name = value),
            }),
            ui.columns(
                ui.choice(
                    say("File kind"),
                    draft.kind,
                    KIND_CHOICES.map((value) => ({
                        value,
                        label: value === "any" ? say("Any kind") : kindLabel(value),
                    })),
                    { id: "rule-kind", change: (value) => void (draft.kind = value) },
                ),
                ui.input(say("Extensions"), draft.extensions, {
                    id: "rule-ext",
                    placeholder: say("pdf, docx"),
                    hint: say("Leave empty for any extension"),
                    change: (value) => void (draft.extensions = value),
                }),
            ),
            ui.columns(
                ui.input(say("Name matches"), draft.nameMatch, {
                    id: "rule-match",
                    code: true,
                    placeholder: say("*invoice* or /^IMG_/i"),
                    change: (value) => void (draft.nameMatch = value),
                }),
                ui.number(say("Older than"), draft.minAgeDays, {
                    id: "rule-age",
                    min: 0,
                    unit: say("days"),
                    change: (value) => void (draft.minAgeDays = value),
                }),
                ui.number(say("Larger than"), draft.minSizeMb, {
                    id: "rule-size",
                    min: 0,
                    unit: say("MB"),
                    change: (value) => void (draft.minSizeMb = value),
                }),
            ),
            ui.choice(
                say("Action"),
                draft.action,
                [
                    { value: "move", label: say("Move to folder") },
                    { value: "rename", label: say("Rename") },
                    { value: "both", label: say("Rename and move") },
                    { value: "recycle", label: say("Move to Recycle Bin") },
                ],
                { id: "rule-action", change: (value) => void (draft.action = value) },
            ),
            (draft.action === "move" || draft.action === "both") &&
                ui.input(say("Destination folder"), draft.folder, {
                    id: "rule-folder",
                    code: true,
                    placeholder: "Paperwork\\{year}",
                    hint: say("Tokens: {year}, {month}, {day}, {date}, {kind}, {ext}, {parent}"),
                    change: (value) => void (draft.folder = value),
                }),
            (draft.action === "rename" || draft.action === "both") &&
                ui.input(say("New name pattern"), draft.rename, {
                    id: "rule-rename",
                    code: true,
                    placeholder: "{date} {clean}",
                    hint: say("Tokens: {stem}, {clean}, {title}, {kebab}, {snake}, {lower}, {date}, {year}"),
                    change: (value) => void (draft.rename = value),
                }),
            ui.columns(
                ui.button(say("Save rule"), saveDraft, { icon: "check" }),
                ui.button(say("Cancel"), () => {
                    formError = "";
                    mode = "list";
                }, { icon: "x", keys: "Escape" }),
            ),
        ];
    }

    function showImportForm(): Content {
        return [
            formError && ui.note(formError, "bad"),
            ui.input(say("Paste rules JSON"), importText, {
                id: "rule-import",
                lines: 6,
                code: true,
                placeholder: '{ "tidyRules": 1, "rules": [...] }',
                change: (value) => void (importText = value),
            }),
            ui.columns(
                ui.button(say("Import rules"), doImport, { icon: "check", off: importText.trim() === "" }),
                ui.button(say("Cancel"), () => {
                    formError = "";
                    mode = "list";
                }, { icon: "x", keys: "Escape" }),
            ),
        ];
    }

    return {
        show: (): Content => {
            if (mode === "edit") return showEditForm();
            if (mode === "import") return showImportForm();

            const rules = host.rules();
            const hits = host.hits?.();
            return [
                rules.length === 0
                    ? ui.note(
                          say(
                              "No custom rules yet. Add a rule of your own or load the starter pack. The first matching rule wins.",
                          ),
                          "info",
                      )
                    : ui.table(
                          [
                              { title: say("Rule"), value: (r: CustomRule) => r.name },
                              { title: say("Matches"), value: (r: CustomRule) => describeCondition(r) },
                              { title: say("Does"), value: (r: CustomRule) => describeAction(r) },
                              ...(hits
                                  ? [
                                        {
                                            title: say("Hits"),
                                            kind: "number" as const,
                                            value: (r: CustomRule) => (r.enabled ? (hits.get(r.id) ?? 0) : 0),
                                        },
                                    ]
                                  : []),
                              {
                                  title: say("State"),
                                  value: (r: CustomRule) =>
                                      r.enabled
                                          ? { chip: say("On"), tone: "good" as const }
                                          : { chip: say("Off"), tone: "info" as const },
                              },
                          ],
                          rules,
                          {
                              id: "rules-table",
                              open: (rule) => {
                                  draft = draftFromRule(rule);
                                  formError = "";
                                  mode = "edit";
                              },
                              menu: [
                                  { label: say("Edit"), icon: "pencil", press: (r) => {
                                      draft = draftFromRule(r);
                                      formError = "";
                                      mode = "edit";
                                  } },
                                  {
                                      label: say("Turn on / off"),
                                      icon: "power",
                                      press: (r) => toggle(r),
                                  },
                                  { label: say("Move up"), icon: "arrow-up", press: (r) => moveOrder(r, -1) },
                                  { label: say("Move down"), icon: "arrow-down", press: (r) => moveOrder(r, 1) },
                                  { label: say("Delete"), icon: "trash-2", danger: true, press: (r) => remove(r) },
                              ],
                          },
                      ),
                [
                    ui.button(say("Add rule…"), () => {
                        draft = emptyDraft();
                        formError = "";
                        mode = "edit";
                    }, { icon: "plus" }),
                    ui.button(say("Load starter rules"), loadStarters, { icon: "sparkles" }),
                    rules.length > 0 && ui.button(say("Copy JSON"), doExport, { icon: "copy" }),
                    ui.button(say("Import JSON…"), () => {
                        importText = "";
                        formError = "";
                        mode = "import";
                    }, { icon: "folder-input" }),
                ],
            ];
        },
    };
}

function describeCondition(rule: CustomRule): string {
    const parts: string[] = [];
    if (rule.when.kind && rule.when.kind !== "any") parts.push(kindLabel(rule.when.kind));
    if (rule.when.extensions && rule.when.extensions.length > 0) {
        parts.push(rule.when.extensions.map((e) => `.${e}`).join(", "));
    }
    if (rule.when.nameMatch) parts.push(rule.when.nameMatch);
    if (rule.when.minAgeDays) parts.push(`>${rule.when.minAgeDays}d`);
    if (rule.when.minSizeMb) parts.push(`>${rule.when.minSizeMb} MB`);
    return parts.join(" · ") || say("All files");
}

function describeAction(rule: CustomRule): string {
    switch (rule.then.kind) {
        case "recycle":
            return say("Recycle Bin");
        case "move":
            return `→ ${rule.then.folder ?? ""}`;
        case "rename":
            return rule.then.rename ?? "";
        case "both":
            return `${rule.then.rename ?? ""} → ${rule.then.folder ?? ""}`;
    }
}
