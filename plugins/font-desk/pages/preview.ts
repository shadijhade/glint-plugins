// Rich interactive Font preview for Glint's preview pane and Quick Look: Specimen, Glyphs, Details, and CSS.

import { type Content, format, type Look, type Page, ui } from "glint";
import { openFont } from "../font/open.ts";
import { buildFontFaceCss, classLabel, isOpenLicense, licenseLabel, weightName } from "../font/organize.ts";
import { renderGlyphSheetSvg, renderSpecimenSvg } from "../font/render.ts";
import { FEATURE_NAMES, type ParsedFont } from "../font/types.ts";
import { say } from "../words.ts";

type PreviewTab = "specimen" | "glyphs" | "details" | "css";

type PresetId = "pangram" | "alphabet" | "code" | "numbers" | "arabic" | "cyrillic" | "greek" | "hebrew";

type GlyphBlockId = "basic" | "punct" | "latin-ext" | "symbols" | "greek" | "cyrillic" | "arabic" | "hebrew" | "all";

const GLYPHS_PER_PAGE = 48;

const PRESET_TEXTS: Readonly<Record<PresetId, string>> = {
    pangram: "The quick brown fox jumps over the lazy dog",
    alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789",
    code: "const ratio = (a !== b) => a >= 0 ? [1lI, 0O] : { ok: true };",
    numbers: "0123456789  $1,248.50  €940.00  +42.8%  2026-12-29",
    arabic: "أبجد هوز حطي كلمن سعفص قرشت ثخذ ضظغ 0123456789",
    cyrillic: "Съешь же ещё этих мягких французских булок, да выпей чаю",
    greek: "Ταχίστη αλώπηξ βαφής ψημένη γη, δρασκελίζει υπέρ νωθρού κυνός",
    hebrew: "דג סקרן שט בים מאוכזב ולפתע מצא חברה 0123456789",
};

/** Interactive preview handler for TTF, OTF, TTC/OTC, WOFF, and WOFF2 fonts. */
export async function fontPreview({ item, copy, notify }: Look): Promise<() => Page> {
    let faceIndex = 0;
    let font: ParsedFont = await openFont(item, faceIndex);

    let tab: PreviewTab = "specimen";
    let preset: PresetId = defaultPresetFor(font);
    let customText = PRESET_TEXTS[preset];
    let size = 44;
    let tracking = 0;
    let waterfall = false;
    let guides = true;
    let lightPaper = false;

    let glyphBlock: GlyphBlockId = defaultBlockFor(font);
    let glyphQuery = "";
    let glyphPage = 0;

    async function switchFace(next: number) {
        faceIndex = next;
        font = await openFont(item, faceIndex);
        glyphPage = 0;
    }

    function applyPreset(next: PresetId) {
        preset = next;
        customText = PRESET_TEXTS[next];
    }

    return () => {
        const { meta } = font;
        const headerFacts = format.facts([
            meta.subfamily,
            `${meta.weight} (${weightName(meta.weight)})`,
            meta.isVariable && say("Variable"),
            meta.isMonospace && say("Monospace"),
            say("{n} glyphs", { n: meta.glyphCount }),
            licenseLabel(meta.licenseKind),
        ]);

        const availablePresets = presetsFor(font);
        const filteredGlyphs = filterCodePoints(font, glyphBlock, glyphQuery);
        const totalGlyphPages = Math.max(1, Math.ceil(filteredGlyphs.length / GLYPHS_PER_PAGE));
        const safePage = Math.min(glyphPage, totalGlyphPages - 1);
        const pageSlice = filteredGlyphs.slice(safePage * GLYPHS_PER_PAGE, (safePage + 1) * GLYPHS_PER_PAGE);
        const css = buildFontFaceCss([{ item, meta }]);

        return ui.page(
            meta.family,
            ui.tabs<PreviewTab>(
                tab,
                [
                    { value: "specimen", label: say("Specimen"), icon: "type" },
                    { value: "glyphs", label: say("Glyphs"), icon: "grid-3x3" },
                    { value: "details", label: say("Details"), icon: "info" },
                    { value: "css", label: "CSS", icon: "code" },
                ],
                (value) => void (tab = value),
            ),
            ui.plain(headerFacts),
            meta.faceCount > 1 &&
                ui.choice(
                    say("Collection face"),
                    faceIndex,
                    Array.from({ length: meta.faceCount }, (_, idx) => ({
                        value: idx,
                        label: say("Face {n} of {total}", { n: idx + 1, total: meta.faceCount }),
                    })),
                    { id: "face", change: (value) => switchFace(value) },
                ),
            tab === "specimen" && [
                ui.picture(
                    renderSpecimenSvg(font, {
                        text: customText,
                        size,
                        tracking,
                        waterfall,
                        guides,
                        dark: !lightPaper,
                    }),
                    meta.fullName,
                ),
                ui.input(say("Sample text"), customText, {
                    id: "sample-text",
                    placeholder: say("Type anything to preview in this font…"),
                    change: (value) => void (customText = value),
                }),
                ui.columns(
                    ui.choice<PresetId>(say("Preset"), preset, availablePresets, {
                        id: "preset",
                        change: (value) => applyPreset(value),
                    }),
                    !waterfall &&
                        ui.slider(say("Size"), size, {
                            id: "font-size",
                            min: 18,
                            max: 88,
                            step: 2,
                            unit: "px",
                            change: (value) => void (size = value),
                        }),
                ),
                ui.columns(
                    ui.switch(say("Waterfall"), waterfall, {
                        id: "waterfall",
                        change: (value) => void (waterfall = value),
                    }),
                    !waterfall &&
                        ui.switch(say("Metric guides"), guides, {
                            id: "guides",
                            change: (value) => void (guides = value),
                        }),
                    ui.switch(say("Light paper"), lightPaper, {
                        id: "light-paper",
                        change: (value) => void (lightPaper = value),
                    }),
                ),
                !waterfall &&
                    ui.slider(say("Tracking"), tracking, {
                        id: "tracking",
                        min: -40,
                        max: 160,
                        step: 10,
                        change: (value) => void (tracking = value),
                    }),
            ],
            tab === "glyphs" && showGlyphsTab(font, {
                glyphBlock,
                glyphQuery,
                filteredGlyphs,
                pageSlice,
                safePage,
                totalGlyphPages,
                lightPaper,
                onBlock: (b) => {
                    glyphBlock = b;
                    glyphPage = 0;
                },
                onQuery: (q) => {
                    glyphQuery = q;
                    glyphPage = 0;
                },
                onPage: (p) => void (glyphPage = p),
            }),
            tab === "details" && showDetailsTab(font),
            tab === "css" && [
                webSizeNote(item.size, meta.format),
                ui.code(css, "css"),
                ui.button(say("Copy @font-face"), async () => {
                    await copy(css);
                    notify(say("Copied @font-face CSS"));
                }, { icon: "copy", main: true }),
            ],
        );
    };
}

interface GlyphTabState {
    glyphBlock: GlyphBlockId;
    glyphQuery: string;
    filteredGlyphs: readonly number[];
    pageSlice: readonly number[];
    safePage: number;
    totalGlyphPages: number;
    lightPaper: boolean;
    onBlock: (b: GlyphBlockId) => void;
    onQuery: (q: string) => void;
    onPage: (p: number) => void;
}

function showGlyphsTab(font: ParsedFont, s: GlyphTabState): Content {
    const inspected = inspectSingleGlyph(font, s.glyphQuery);
    return [
        ui.columns(
            ui.choice<GlyphBlockId>(
                say("Block"),
                s.glyphBlock,
                [
                    { value: "basic", label: say("Basic Latin") },
                    { value: "punct", label: say("Digits & Punctuation") },
                    { value: "latin-ext", label: say("Latin Extended") },
                    { value: "symbols", label: say("Symbols & Arrows") },
                    { value: "greek", label: say("Greek") },
                    { value: "cyrillic", label: say("Cyrillic") },
                    { value: "arabic", label: say("Arabic") },
                    { value: "hebrew", label: say("Hebrew") },
                    { value: "all", label: say("All mapped glyphs") },
                ],
                { id: "glyph-block", change: s.onBlock },
            ),
            ui.input(say("Find character or U+hex"), s.glyphQuery, {
                id: "glyph-query",
                placeholder: "A, €, U+2192",
                change: s.onQuery,
            }),
        ),
        inspected && ui.facts(inspected),
        s.pageSlice.length === 0
            ? ui.note(say("No mapped glyphs in this block."), "info")
            : ui.picture(renderGlyphSheetSvg(font, s.pageSlice, !s.lightPaper), say("Glyph map")),
        s.filteredGlyphs.length > GLYPHS_PER_PAGE && [
            ui.button(say("Previous"), () => s.onPage(Math.max(0, s.safePage - 1)), {
                icon: "arrow-left",
                off: s.safePage === 0,
            }),
            ui.button(say("Next"), () => s.onPage(Math.min(s.totalGlyphPages - 1, s.safePage + 1)), {
                icon: "arrow-right",
                off: s.safePage >= s.totalGlyphPages - 1,
            }),
        ],
        s.filteredGlyphs.length > 0 &&
            ui.plain(
                say("Page {page} of {total} ({n} glyphs)", {
                    page: s.safePage + 1,
                    total: s.totalGlyphPages,
                    n: s.filteredGlyphs.length,
                }),
            ),
    ];
}

function showDetailsTab(font: ParsedFont): Content {
    const { meta } = font;
    const { metrics } = meta;
    const ratio =
        meta.uncompressedSize > meta.fileSize
            ? `${Math.round((1 - meta.fileSize / meta.uncompressedSize) * 100)}%`
            : null;

    return [
        ui.facts({
            [say("Family")]: meta.family,
            [say("Style")]: `${meta.subfamily} (${meta.weight} ${weightName(meta.weight)})`,
            [say("Category")]: classLabel(meta.fontClass),
            [say("Format")]: `${meta.format.toUpperCase()} (${meta.outlines === "cff" ? "CFF PostScript" : "TrueType"})`,
            [say("File size")]: { size: meta.fileSize },
            [say("Compression saved")]: ratio,
            [say("Glyphs")]: meta.glyphCount,
            [say("License")]: {
                chip: licenseLabel(meta.licenseKind),
                tone: isOpenLicense(meta.licenseKind)
                    ? "good"
                    : meta.licenseKind === "commercial"
                      ? "warn"
                      : "info",
            },
            [say("Foundry")]: meta.foundry || null,
            [say("Designer")]: meta.designer || null,
            [say("Version")]: meta.version || null,
            [say("PostScript name")]: meta.postScriptName ? { code: meta.postScriptName } : null,
            [say("Design metrics")]: format.facts([
                `UPM ${metrics.unitsPerEm}`,
                `Asc ${metrics.ascender}`,
                `Desc ${metrics.descender}`,
                metrics.xHeight ? `x-h ${metrics.xHeight}` : null,
                metrics.capHeight ? `Cap ${metrics.capHeight}` : null,
            ]),
        }),
        meta.axes.length > 0 && [
            ui.text`**${say("Variable axes")}**`,
            ui.table(
                [
                    { title: say("Tag"), kind: "code", value: (a) => a.tag },
                    { title: say("Axis"), value: (a) => a.name },
                    { title: say("Range"), value: (a) => `${a.min} – ${a.max}` },
                    { title: say("Default"), kind: "number", value: (a) => a.defaultValue },
                ],
                meta.axes,
                { id: "axes-table" },
            ),
        ],
        meta.scripts.length > 0 && [
            ui.text`**${say("Script coverage")}**`,
            ui.bars(
                meta.scripts.map((s) => [s.label, s.percent] as const),
                { most: 100 },
            ),
        ],
        meta.features.length > 0 && [
            ui.text`**${say("OpenType features")}**`,
            ui.table(
                [
                    { title: say("Tag"), kind: "code", value: (tag: string) => tag },
                    { title: say("Feature"), value: (tag: string) => FEATURE_NAMES[tag] ?? tag },
                ],
                meta.features,
                { id: "features-table" },
            ),
        ],
        meta.copyright && ui.plain(meta.copyright),
    ];
}

function webSizeNote(sizeBytes: number, fmt: string) {
    if (fmt === "woff2" && sizeBytes <= 120 * 1024) {
        return ui.note(say("Ready for the web: compact WOFF2 ({size}).", { size: format.size(sizeBytes) }), "good");
    }
    if (sizeBytes > 250 * 1024) {
        return ui.note(
            say("Large for web use ({size}). Consider converting to WOFF2 or subsetting unused characters.", {
                size: format.size(sizeBytes),
            }),
            "warn",
        );
    }
    return ui.note(
        say("Format is {format} ({size}). WOFF2 is recommended for production websites.", {
            format: fmt.toUpperCase(),
            size: format.size(sizeBytes),
        }),
        "info",
    );
}

function defaultPresetFor(font: ParsedFont): PresetId {
    if (font.meta.isMonospace) return "code";
    const hasLatin = font.meta.scripts.some((s) => s.id === "latin");
    if (!hasLatin) {
        for (const id of ["arabic", "cyrillic", "greek", "hebrew"] as const) {
            if (font.meta.scripts.some((s) => s.id === id)) return id;
        }
    }
    return "pangram";
}

function defaultBlockFor(font: ParsedFont): GlyphBlockId {
    if (font.glyphId(0x41) > 0) return "basic";
    if (font.glyphId(0x0627) > 0) return "arabic";
    if (font.glyphId(0x0410) > 0) return "cyrillic";
    if (font.glyphId(0x0391) > 0) return "greek";
    if (font.glyphId(0x05d0) > 0) return "hebrew";
    return "all";
}

function presetsFor(font: ParsedFont): { value: PresetId; label: string }[] {
    const out: { value: PresetId; label: string }[] = [
        { value: "pangram", label: say("Pangram") },
        { value: "alphabet", label: say("Alphabet & Digits") },
        { value: "code", label: say("Code sample") },
        { value: "numbers", label: say("Numbers & Currency") },
    ];
    const scripts = new Set(font.meta.scripts.map((s) => s.id));
    if (scripts.has("arabic")) out.push({ value: "arabic", label: say("Arabic") });
    if (scripts.has("cyrillic")) out.push({ value: "cyrillic", label: say("Cyrillic") });
    if (scripts.has("greek")) out.push({ value: "greek", label: say("Greek") });
    if (scripts.has("hebrew")) out.push({ value: "hebrew", label: say("Hebrew") });
    return out;
}

function filterCodePoints(font: ParsedFont, block: GlyphBlockId, query: string): number[] {
    const trimmed = query.trim();
    if (trimmed) {
        const hexMatch = /^(?:u\+|0x)?([0-9a-f]{4,6})$/i.exec(trimmed);
        if (hexMatch) {
            const cp = Number.parseInt(hexMatch[1], 16);
            return font.glyphId(cp) > 0 ? [cp] : [];
        }
        const unique = new Set<number>();
        for (const ch of [...trimmed]) {
            const cp = ch.codePointAt(0);
            if (cp !== undefined && font.glyphId(cp) > 0) unique.add(cp);
        }
        return [...unique];
    }

    const all = font.codePoints();
    switch (block) {
        case "basic":
            return all.filter((cp) => (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a));
        case "punct":
            return all.filter(
                (cp) =>
                    (cp >= 0x21 && cp <= 0x40) ||
                    (cp >= 0x5b && cp <= 0x60) ||
                    (cp >= 0x7b && cp <= 0x7e),
            );
        case "latin-ext":
            return all.filter((cp) => cp >= 0x00a0 && cp <= 0x024f);
        case "symbols":
            return all.filter((cp) => cp >= 0x2000 && cp <= 0x2bff);
        case "greek":
            return all.filter((cp) => cp >= 0x0370 && cp <= 0x03ff);
        case "cyrillic":
            return all.filter((cp) => cp >= 0x0400 && cp <= 0x04ff);
        case "arabic":
            return all.filter((cp) => cp >= 0x0600 && cp <= 0x06ff);
        case "hebrew":
            return all.filter((cp) => cp >= 0x0590 && cp <= 0x05ff);
        case "all":
            return all.filter((cp) => cp > 0x20).slice(0, 4800);
    }
}

function inspectSingleGlyph(font: ParsedFont, query: string): Record<string, string | number | { code: string }> | null {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const hexMatch = /^(?:u\+|0x)?([0-9a-f]{4,6})$/i.exec(trimmed);
    const cp = hexMatch ? Number.parseInt(hexMatch[1], 16) : [...trimmed].length === 1 ? trimmed.codePointAt(0) : undefined;
    if (cp === undefined) return null;
    const gid = font.glyphId(cp);
    if (gid <= 0) return null;
    const outline = font.outline(gid);
    return {
        [say("Unicode")]: { code: `U+${cp.toString(16).toUpperCase().padStart(4, "0")}` },
        [say("Glyph ID")]: gid,
        [say("Advance width")]: font.advanceWidth(gid),
        ...(outline
            ? {
                  [say("Bounding box")]: `${Math.round(outline.xMin)}, ${Math.round(outline.yMin)} → ${Math.round(outline.xMax)}, ${Math.round(outline.yMax)}`,
              }
            : {}),
    };
}
