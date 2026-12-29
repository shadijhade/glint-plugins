// "Compare fonts…" visual specimen wall and "Font specimen poster…" PNG/SVG exporter.

import { type Call, type Content, find, format, type Item, type Page, pictureOf, ui } from "glint";
import { FONT_TYPES, openFont } from "../font/open.ts";
import { buildFontFaceCss, isOpenLicense, licenseLabel, weightName } from "../font/organize.ts";
import { renderComparisonTileSvg, renderPosterSvg } from "../font/render.ts";
import type { ParsedFont } from "../font/types.ts";
import { say } from "../words.ts";

const MAX_COMPARE_FONTS = 80;
const FONT_TYPE_SET = new Set(FONT_TYPES);

export interface LoadedFont {
    readonly item: Item;
    readonly font: ParsedFont;
}

/** Collects font files from chosen items/folders (recursively inside chosen folders, capped at `limit`). */
export async function gatherFontItems(
    chosen: readonly Item[],
    progress: (text: string) => Promise<void>,
    limit = MAX_COMPARE_FONTS,
): Promise<Item[]> {
    const out: Item[] = [];
    const seen = new Set<string>();

    const add = (item: Item) => {
        if (item.isFolder || item.isOnline || item.isLink) return;
        if (!FONT_TYPE_SET.has(item.type)) return;
        const key = item.path.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push(item);
    };

    for (const item of chosen) {
        if (out.length >= limit) break;
        if (item.isFolder) {
            await progress(say("Scanning {name}…", { name: item.name }));
            for await (const found of find(item, { types: FONT_TYPES })) {
                add(found);
                if (out.length >= limit) break;
            }
        } else {
            add(item);
        }
    }
    return out;
}

/** Loads parsed fonts with progress reporting, tolerating individual corrupt font files. */
export async function loadFonts(
    items: readonly Item[],
    progress: Call["progress"],
): Promise<{ loaded: LoadedFont[]; failed: number }> {
    const loaded: LoadedFont[] = [];
    let failed = 0;
    for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        await progress(i, items.length, item.name);
        try {
            const font = await openFont(item);
            loaded.push({ item, font });
        } catch {
            failed += 1;
        }
    }
    loaded.sort(
        (a, b) =>
            a.font.meta.family.localeCompare(b.font.meta.family) ||
            a.font.meta.weight - b.font.meta.weight ||
            a.item.name.localeCompare(b.item.name),
    );
    return { loaded, failed };
}

type ScriptFilter = "any" | "latin" | "arabic" | "cyrillic" | "greek" | "hebrew" | "cjk";
type LicenseFilter = "any" | "open" | "commercial";

/** Command entry: live side-by-side comparison wall for 1+ selected fonts or an entire folder of fonts. */
export async function compareFonts(call: Call): Promise<() => Page> {
    const fontItems = await gatherFontItems(call.items, (text) => call.progress(text));
    if (fontItems.length === 0) throw new Error(say("No readable font files were found here"));

    const { loaded, failed } = await loadFonts(fontItems, call.progress);
    if (loaded.length === 0) throw new Error(say("None of these font files could be read"));

    return buildCompareView(call, loaded, failed);
}

/** Reusable comparison gallery view (returns a standalone Page). */
export function buildCompareView(
    call: Pick<Call, "copy" | "notify" | "reveal">,
    loaded: readonly LoadedFont[],
    failed: number,
    onBack?: () => void,
): () => Page {
    const body = buildCompareContent(call, loaded, failed, onBack);
    return () => ui.page(say("Compare {n} fonts", { n: loaded.length }), body());
}

/** Reusable comparison gallery blocks (embeds cleanly inside Sidebar Font Desk without nesting ui.page). */
export function buildCompareContent(
    call: Pick<Call, "copy" | "notify" | "reveal">,
    loaded: readonly LoadedFont[],
    failed: number,
    onBack?: () => void,
): () => Content {
    let phrase = "Quick brown fox 0123";
    let search = "";
    let script: ScriptFilter = "any";
    let license: LicenseFilter = "any";
    let onlyVariable = false;
    let onlyMono = false;
    let lightPaper = false;

    async function savePoster(entry: LoadedFont, asPng: boolean) {
        const svg = renderPosterSvg(entry.font, phrase, !lightPaper);
        if (asPng) {
            const png = await pictureOf(svg).encode("png");
            const written = await entry.item.beside(`${entry.item.stem} specimen.png`).write(png);
            call.notify(say("Saved {name}", { name: written.name }));
            await call.reveal(written);
        } else {
            const written = await entry.item.beside(`${entry.item.stem} specimen.svg`).write(svg);
            call.notify(say("Saved {name}", { name: written.name }));
            await call.reveal(written);
        }
    }

    return () => {
        const q = search.trim().toLowerCase();
        const visible = loaded.filter(({ item, font }) => {
            const { meta } = font;
            if (q && !`${meta.family} ${meta.subfamily} ${meta.foundry} ${item.name}`.toLowerCase().includes(q)) {
                return false;
            }
            if (script !== "any" && !meta.scripts.some((s) => s.id === script)) return false;
            if (license === "open" && !isOpenLicense(meta.licenseKind)) return false;
            if (license === "commercial" && meta.licenseKind !== "commercial") return false;
            if (onlyVariable && !meta.isVariable) return false;
            if (onlyMono && !meta.isMonospace) return false;
            return true;
        });

        return [
            ui.input(say("Preview phrase"), phrase, {
                id: "compare-phrase",
                placeholder: say("Type a headline, logo, or code snippet to test across every font…"),
                change: (value) => void (phrase = value),
            }),
            ui.columns(
                ui.input(say("Filter by name"), search, {
                    id: "compare-search",
                    placeholder: say("Inter, Mono, Bold…"),
                    change: (value) => void (search = value),
                }),
                ui.choice<ScriptFilter>(
                    say("Script"),
                    script,
                    [
                        { value: "any", label: say("Any script") },
                        { value: "latin", label: say("Latin") },
                        { value: "arabic", label: say("Arabic") },
                        { value: "cyrillic", label: say("Cyrillic") },
                        { value: "greek", label: say("Greek") },
                        { value: "hebrew", label: say("Hebrew") },
                        { value: "cjk", label: "CJK" },
                    ],
                    { id: "compare-script", change: (value) => void (script = value) },
                ),
                ui.choice<LicenseFilter>(
                    say("License"),
                    license,
                    [
                        { value: "any", label: say("Any license") },
                        { value: "open", label: say("Free / Open") },
                        { value: "commercial", label: say("Commercial") },
                    ],
                    { id: "compare-license", change: (value) => void (license = value) },
                ),
            ),
            ui.columns(
                ui.switch(say("Variable only"), onlyVariable, {
                    id: "compare-var",
                    change: (value) => void (onlyVariable = value),
                }),
                ui.switch(say("Monospace only"), onlyMono, {
                    id: "compare-mono",
                    change: (value) => void (onlyMono = value),
                }),
                ui.switch(say("Light paper"), lightPaper, {
                    id: "compare-light",
                    change: (value) => void (lightPaper = value),
                }),
            ),
            failed > 0 && ui.note(say("{n} files could not be read as fonts.", { n: failed }), "warn"),
            visible.length === 0
                ? ui.note(say("No fonts match these filters."), "info")
                : ui.tiles(visible, {
                      id: "compare-tiles",
                      size: "large",
                      ratio: 16 / 9,
                      item: (entry) => entry.item,
                      picture: (entry) => renderComparisonTileSvg(entry.font, phrase, !lightPaper),
                      title: (entry) => `${entry.font.meta.family} — ${entry.font.meta.subfamily}`,
                      detail: (entry) =>
                          format.facts([
                              `${entry.font.meta.weight} ${weightName(entry.font.meta.weight)}`,
                              entry.font.meta.format.toUpperCase(),
                              licenseLabel(entry.font.meta.licenseKind),
                              format.size(entry.item.size),
                          ]),
                      menu: [
                          {
                              label: say("Copy @font-face"),
                              icon: "code",
                              press: async (entry) => {
                                  await call.copy(buildFontFaceCss([{ item: entry.item, meta: entry.font.meta }]));
                                  call.notify(say("Copied @font-face CSS"));
                              },
                          },
                          {
                              label: say("Save specimen poster (PNG)"),
                              icon: "image",
                              press: (entry) => savePoster(entry, true),
                          },
                          {
                              label: say("Save specimen poster (SVG)"),
                              icon: "file-code",
                              press: (entry) => savePoster(entry, false),
                          },
                      ],
                  }),
            onBack && ui.button(say("Back"), onBack, { icon: "arrow-left", keys: "Escape" }),
            visible.length > 0 &&
                ui.button(say("Copy CSS for {n} fonts", { n: visible.length }), async () => {
                    const css = buildFontFaceCss(visible.map(({ item, font }) => ({ item, meta: font.meta })));
                    await call.copy(css);
                    call.notify(say("Copied @font-face CSS"));
                }, { icon: "copy", main: true }),
        ];
    };
}

/** Command entry: customize and export a high-resolution PNG or SVG specimen poster next to a single font. */
export async function specimenPoster({ items: [item], notify, reveal, close }: Call): Promise<() => Page> {
    const font = await openFont(item);
    let headline = font.meta.family;
    let lightPaper = false;
    let formatOut: "png" | "svg" = "png";

    async function save() {
        const svg = renderPosterSvg(font, headline, !lightPaper);
        if (formatOut === "png") {
            const png = await pictureOf(svg).encode("png");
            const written = await item.beside(`${item.stem} specimen.png`).write(png);
            notify(say("Saved {name}", { name: written.name }));
            await reveal(written);
        } else {
            const written = await item.beside(`${item.stem} specimen.svg`).write(svg);
            notify(say("Saved {name}", { name: written.name }));
            await reveal(written);
        }
        close();
    }

    return () =>
        ui.page(
            say("Specimen poster — {name}", { name: font.meta.family }),
            ui.picture(renderPosterSvg(font, headline, !lightPaper), font.meta.fullName),
            ui.input(say("Headline"), headline, {
                id: "poster-headline",
                change: (value) => void (headline = value),
            }),
            ui.columns(
                ui.choice<"png" | "svg">(
                    say("Output format"),
                    formatOut,
                    [
                        { value: "png", label: "PNG (1200 × 860)" },
                        { value: "svg", label: say("SVG (vector)") },
                    ],
                    { id: "poster-fmt", change: (value) => void (formatOut = value) },
                ),
                ui.switch(say("Light paper"), lightPaper, {
                    id: "poster-light",
                    change: (value) => void (lightPaper = value),
                }),
            ),
            ui.button(say("Save poster"), save, { main: true, icon: "save" }),
        );
}
