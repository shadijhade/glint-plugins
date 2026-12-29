// "Audit & CSS sheet…" and "Organize fonts…" commands for web readiness, license review, and undoable family sorting.

import { type Call, type Item, type Page, plan, ui } from "glint";
import { readFontMetadata } from "../font/open.ts";
import {
    auditFonts,
    buildFontFaceCss,
    type FontMove,
    type FontRecord,
    isOpenLicense,
    licenseLabel,
    type OrganizeLayout,
    planFontOrganization,
    stepsForFontMoves,
} from "../font/organize.ts";
import { say } from "../words.ts";
import { gatherFontItems } from "./compare.ts";

const MAX_AUDIT_FONTS = 500;

async function loadMetadataRecords(
    items: readonly Item[],
    progress: Call["progress"],
): Promise<{ records: FontRecord[]; failed: number }> {
    const records: FontRecord[] = [];
    let failed = 0;
    for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        await progress(i, items.length, item.name);
        try {
            const meta = await readFontMetadata(item);
            records.push({ item, meta });
        } catch {
            failed += 1;
        }
    }
    records.sort(
        (a, b) =>
            a.meta.family.localeCompare(b.meta.family) ||
            a.meta.weight - b.meta.weight ||
            a.item.name.localeCompare(b.item.name),
    );
    return { records, failed };
}

type AuditTab = "audit" | "css" | "inventory";

/** Command entry: audits a font library for web readiness, licensing, and duplicates, and exports @font-face CSS. */
export async function auditAndCss(call: Call): Promise<() => Page> {
    const fontItems = await gatherFontItems(call.items, (text) => call.progress(text), MAX_AUDIT_FONTS);
    if (fontItems.length === 0) throw new Error(say("No readable font files were found here"));

    const { records, failed } = await loadMetadataRecords(fontItems, call.progress);
    if (records.length === 0) throw new Error(say("None of these font files could be read"));

    const findings = auditFonts(records);
    const families = new Set(records.map((r) => r.meta.family.toLowerCase())).size;
    const variableCount = records.filter((r) => r.meta.isVariable).length;
    const openCount = records.filter((r) => isOpenLicense(r.meta.licenseKind)).length;
    const totalBytes = records.reduce((sum, r) => sum + r.item.size, 0);

    let tab: AuditTab = "audit";
    let urlPrefix = "./fonts/";

    async function saveCssFile() {
        const css = buildFontFaceCss(records, urlPrefix);
        const anchor = call.items[0];
        const place = anchor.isFolder ? anchor.inside("fonts.css") : anchor.beside("fonts.css");
        const written = await place.write(css);
        call.notify(say("Saved {name}", { name: written.name }));
        await call.reveal(written);
    }

    return () => {
        const css = buildFontFaceCss(records, urlPrefix);
        return ui.page(
            say("Font Audit ({n} fonts)", { n: records.length }),
            ui.tabs<AuditTab>(
                tab,
                [
                    { value: "audit", label: say("Audit ({n})", { n: findings.length }), icon: "shield-alert" },
                    { value: "css", label: "@font-face CSS", icon: "code" },
                    { value: "inventory", label: say("All fonts"), icon: "list" },
                ],
                (value) => void (tab = value),
            ),
            ui.columns(
                ui.facts({
                    [say("Fonts")]: records.length,
                    [say("Families")]: families,
                }),
                ui.facts({
                    [say("Variable")]: variableCount,
                    [say("Open license")]: openCount,
                }),
                ui.facts({
                    [say("Total size")]: { size: totalBytes },
                    [say("Unreadable")]: failed > 0 ? failed : null,
                }),
            ),
            tab === "audit" &&
                (findings.length === 0
                    ? ui.note(say("No web, licensing, or duplicate issues found."), "good")
                    : ui.table(
                          [
                              { title: say("Font"), value: (f) => f.item },
                              {
                                  title: say("Finding"),
                                  value: (f) => ({ chip: f.issue, tone: f.tone }),
                              },
                              { title: say("Recommendation"), value: (f) => f.advice },
                          ],
                          findings,
                          { id: "audit-table", item: (f) => f.item },
                      )),
            tab === "css" && [
                ui.input(say("URL prefix"), urlPrefix, {
                    id: "css-prefix",
                    code: true,
                    change: (value) => void (urlPrefix = value),
                }),
                ui.code(css, "css"),
            ],
            tab === "inventory" &&
                ui.table(
                    [
                        { title: say("Font"), value: (r: FontRecord) => r.item },
                        { title: say("Family"), value: (r: FontRecord) => r.meta.family },
                        { title: say("Style"), value: (r: FontRecord) => r.meta.subfamily },
                        { title: say("Weight"), kind: "number", value: (r: FontRecord) => r.meta.weight },
                        { title: say("Format"), value: (r: FontRecord) => r.meta.format.toUpperCase() },
                        { title: say("License"), value: (r: FontRecord) => licenseLabel(r.meta.licenseKind) },
                        { title: say("Size"), kind: "size", value: (r: FontRecord) => r.item.size },
                    ],
                    records,
                    { id: "inventory-table", item: (r) => r.item },
                ),
            ui.button(say("Copy CSS"), async () => {
                await call.copy(css);
                call.notify(say("Copied @font-face CSS"));
            }, { icon: "copy" }),
            ui.button(say("Save fonts.css"), saveCssFile, { main: true, icon: "save" }),
        );
    };
}

/** Command entry: organizes font files into Family / Foundry / License / Class folders with optional clean renaming. */
export async function organizeFonts(call: Call): Promise<() => Page> {
    const fontItems = await gatherFontItems(call.items, (text) => call.progress(text), MAX_AUDIT_FONTS);
    if (fontItems.length === 0) throw new Error(say("No readable font files were found here"));

    const { records } = await loadMetadataRecords(fontItems, call.progress);
    if (records.length === 0) throw new Error(say("None of these font files could be read"));

    const anchor = call.items[0];
    const base = anchor.isFolder ? anchor.path : anchor.parent;

    let layout: OrganizeLayout = "family";
    let renameClean = false;
    let excluded = new Set<string>();

    function computeMoves(): FontMove[] {
        return planFontOrganization(records, base, layout, renameClean);
    }

    async function apply(moves: readonly FontMove[]) {
        const active = moves.filter((m) => !excluded.has(m.item.path));
        const steps = stepsForFontMoves(active);
        if (steps.length === 0) return;
        const done = await plan(say("Organize {n} fonts", { n: active.length }), steps);
        if (done.length === 0) return;
        call.notify(say("Organized {n} fonts (press Ctrl+Z in Glint to undo)", { n: active.length }));
        call.close();
    }

    return () => {
        const moves = computeMoves();
        const active = moves.filter((m) => !excluded.has(m.item.path));
        const activeSet = new Set(active.map((m) => m.item.path));

        return ui.page(
            say("Organize fonts"),
            ui.columns(
                ui.choice<OrganizeLayout>(
                    say("Folder layout"),
                    layout,
                    [
                        { value: "family", label: say("Family (Inter\\)") },
                        { value: "foundryFamily", label: say("Foundry & Family (Google\\Inter\\)") },
                        { value: "licenseFamily", label: say("License & Family (SIL OFL\\Inter\\)") },
                        { value: "classFamily", label: say("Category & Family (Monospace\\JetBrains Mono\\)") },
                    ],
                    {
                        id: "org-layout",
                        change: (value) => {
                            layout = value;
                            excluded.clear();
                        },
                    },
                ),
                ui.switch(say("Rename cleanly (Family Style.ext)"), renameClean, {
                    id: "org-rename",
                    change: (value) => {
                        renameClean = value;
                        excluded.clear();
                    },
                }),
            ),
            moves.length === 0
                ? ui.note(say("All fonts are already organized this way."), "good")
                : ui.table(
                      [
                          { title: say("Font"), value: (m: FontMove) => m.item },
                          {
                              title: say("Becomes"),
                              value: (m: FontMove) =>
                                  m.folder
                                      ? { file: `${m.folder}\\${m.toName}` }
                                      : { file: m.toName },
                          },
                          { title: say("Details"), value: (m: FontMove) => m.reason },
                      ],
                      moves,
                      {
                          id: "org-table",
                          group: (m) => m.folder || say("Rename in place"),
                          pick: "many",
                          picked: moves.filter((m) => activeSet.has(m.item.path)),
                          item: (m) => m.item,
                          change: (picked) => {
                              const keep = new Set(picked.map((m) => m.item.path));
                              excluded = new Set(moves.filter((m) => !keep.has(m.item.path)).map((m) => m.item.path));
                          },
                      },
                  ),
            ui.button(say("Apply {n} changes…", { n: active.length }), () => apply(moves), {
                main: true,
                icon: "check-check",
                off: active.length === 0,
            }),
        );
    };
}
