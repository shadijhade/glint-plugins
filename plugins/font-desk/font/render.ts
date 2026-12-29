// Pure SVG vector renderers for font thumbnails, live specimens, metric guides, glyph sheets, and comparison posters.

import type { GlyphOutline, ParsedFont, PathOp } from "./types.ts";

const encoder = new TextEncoder();

/** Escapes XML text entities cleanly. */
function xml(text: string): string {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

function fmt(n: number): string {
    return Math.abs(n) < 0.05 ? "0" : String(Math.round(n * 10) / 10);
}

/** Converts Y-up font PathOps into a Y-down SVG `d` path string placed at `(originX, baselineY)` with `scale`. */
export function opsToSvgPath(ops: readonly PathOp[], scale: number, originX: number, baselineY: number): string {
    const parts: string[] = [];
    for (const cmd of ops) {
        switch (cmd.op) {
            case "M":
                parts.push(`M${fmt(originX + cmd.x * scale)} ${fmt(baselineY - cmd.y * scale)}`);
                break;
            case "L":
                parts.push(`L${fmt(originX + cmd.x * scale)} ${fmt(baselineY - cmd.y * scale)}`);
                break;
            case "Q":
                parts.push(
                    `Q${fmt(originX + cmd.cx * scale)} ${fmt(baselineY - cmd.cy * scale)} ${fmt(originX + cmd.x * scale)} ${fmt(baselineY - cmd.y * scale)}`,
                );
                break;
            case "C":
                parts.push(
                    `C${fmt(originX + cmd.c1x * scale)} ${fmt(baselineY - cmd.c1y * scale)} ${fmt(originX + cmd.c2x * scale)} ${fmt(baselineY - cmd.c2y * scale)} ${fmt(originX + cmd.x * scale)} ${fmt(baselineY - cmd.y * scale)}`,
                );
                break;
            case "Z":
                parts.push("Z");
                break;
        }
    }
    return parts.join("");
}

/** Picks the best 2-character hero sample that actually exists in `font` (handles Latin, Arabic, Hebrew, Cyrillic, Greek, CJK, and icon fonts). */
export function pickHeroSample(font: ParsedFont): string {
    const candidates = ["Aa", "Ag", "AB", "01", "Аа", "Αα", "أب", "אב", "永文"];
    for (const pair of candidates) {
        const chars = [...pair];
        if (chars.every((ch) => hasDrawableGlyph(font, ch.codePointAt(0)!))) {
            return pair;
        }
    }
    // Fallback for icon/symbol fonts: pick first 2 drawable mapped codepoints.
    const found: string[] = [];
    for (const cp of font.codePoints()) {
        if (cp <= 0x20) continue;
        if (hasDrawableGlyph(font, cp)) {
            found.push(String.fromCodePoint(cp));
            if (found.length === 2) break;
        }
    }
    return found.join("") || "Aa";
}

function hasDrawableGlyph(font: ParsedFont, cp: number): boolean {
    const gid = font.glyphId(cp);
    if (gid <= 0) return false;
    const outline = font.outline(gid);
    return outline !== null && outline.ops.length > 0;
}

/** Lays out a line of characters into glyph outlines + total advance width in font design units. */
function layoutRun(
    font: ParsedFont,
    text: string,
    trackingUnits = 0,
): { items: { outline: GlyphOutline | null; x: number }[]; width: number; minX: number; maxX: number; minY: number; maxY: number } {
    const items: { outline: GlyphOutline | null; x: number }[] = [];
    let cursor = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const chars = [...text];
    for (let i = 0; i < chars.length; i += 1) {
        const cp = chars[i].codePointAt(0) ?? 32;
        const gid = font.glyphId(cp);
        const outline = gid > 0 ? font.outline(gid) : null;
        const adv = gid > 0 ? font.advanceWidth(gid) : Math.round(font.meta.metrics.unitsPerEm * 0.35);

        if (outline && outline.ops.length > 0) {
            minX = Math.min(minX, cursor + outline.xMin);
            maxX = Math.max(maxX, cursor + outline.xMax);
            minY = Math.min(minY, outline.yMin);
            maxY = Math.max(maxY, outline.yMax);
        }
        items.push({ outline, x: cursor });
        cursor += adv + (i < chars.length - 1 ? trackingUnits : 0);
    }

    if (!Number.isFinite(minX)) {
        return { items, width: Math.max(cursor, 1), minX: 0, maxX: Math.max(cursor, 1), minY: 0, maxY: font.meta.metrics.unitsPerEm };
    }
    return { items, width: Math.max(cursor, maxX - minX, 1), minX, maxX, minY, maxY };
}

/** Renders a line of text into SVG `<path>` elements placed at `(startX, baselineY)` with `scale`. */
function renderRunPaths(
    items: readonly { outline: GlyphOutline | null; x: number }[],
    scale: number,
    startX: number,
    baselineY: number,
    fill: string,
): string {
    const paths: string[] = [];
    for (const { outline, x } of items) {
        if (!outline || outline.ops.length === 0) continue;
        const d = opsToSvgPath(outline.ops, scale, startX + x * scale, baselineY);
        if (d) paths.push(`<path d="${d}" fill="${fill}"/>`);
    }
    return paths.join("");
}

/**
 * Renders a crisp 256×256 Swiss-style vector specimen thumbnail for Glint's Grid view.
 * Uses a high-contrast warm alabaster card with subtle border so it reads sharply on both light and dark themes.
 */
export function renderThumbnailSvg(font: ParsedFont): Uint8Array {
    const sample = pickHeroSample(font);
    const run = layoutRun(font, sample, 0);
    const upm = Math.max(font.meta.metrics.unitsPerEm, 256);

    const boxW = Math.max(run.maxX - run.minX, upm * 0.45);
    const boxH = Math.max(run.maxY - run.minY, upm * 0.55);
    const scale = Math.min(182 / boxW, 134 / boxH);

    const drawnW = (run.maxX - run.minX) * scale;
    const drawnH = (run.maxY - run.minY) * scale;
    const startX = (256 - drawnW) / 2 - run.minX * scale;
    const baselineY = 114 + drawnH / 2 + run.minY * scale;

    const badge = thumbnailBadge(font);
    const paths = renderRunPaths(run.items, scale, startX, baselineY, "#18181b");
    const captionBase =
        font.meta.subfamily && font.meta.subfamily.toLowerCase() !== "regular"
            ? `${font.meta.family} · ${font.meta.subfamily}`
            : font.meta.family;
    const caption = captionBase.length > 20 ? `${captionBase.slice(0, 19)}…` : captionBase;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f3f0ea"/></linearGradient></defs>
<rect x="10" y="10" width="236" height="236" rx="34" fill="url(#bg)" stroke="#d6d3cd" stroke-width="3"/>
<line x1="28" y1="${fmt(baselineY)}" x2="228" y2="${fmt(baselineY)}" stroke="${badge.color}" stroke-opacity="0.22" stroke-width="2" stroke-dasharray="5 5"/>
${paths}
<line x1="28" y1="202" x2="228" y2="202" stroke="#e4e0d8" stroke-width="1.5"/>
<text x="128" y="226" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="14" font-weight="600" fill="#52525b">${xml(caption)}</text>
</svg>`;
    return encoder.encode(svg);
}

function thumbnailBadge(font: ParsedFont): { label: string; color: string; width: number } {
    if (font.meta.isVariable) return { label: "VAR", color: "#7c3aed", width: 52 };
    if (font.meta.isMonospace) return { label: "MONO", color: "#0d9488", width: 64 };
    if (font.meta.format === "woff2") return { label: "WOFF2", color: "#2563eb", width: 70 };
    if (font.meta.format === "woff") return { label: "WOFF", color: "#0284c7", width: 62 };
    if (font.meta.format === "otf" || font.meta.format === "otc") return { label: "OTF", color: "#e11d48", width: 50 };
    return { label: font.meta.format.toUpperCase(), color: "#4f46e5", width: 50 };
}

export interface SpecimenOptions {
    readonly text: string;
    readonly size: number;
    readonly tracking: number;
    readonly waterfall: boolean;
    readonly guides: boolean;
    readonly dark: boolean;
    readonly width?: number;
}

/** Wraps `text` into lines that fit inside `maxWidthPx` using real glyph advance widths. */
function wrapLines(font: ParsedFont, text: string, scale: number, tracking: number, maxWidthPx: number): string[] {
    const out: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
        if (!paragraph.trim()) {
            out.push("");
            continue;
        }
        const words = paragraph.split(/\s+/);
        let line = "";
        for (const word of words) {
            const candidate = line ? `${line} ${word}` : word;
            const run = layoutRun(font, candidate, tracking);
            if (line && run.width * scale > maxWidthPx) {
                out.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }
        if (line) out.push(line);
    }
    return out.length > 0 ? out.slice(0, 10) : ["Aa"];
}

/** Renders the live interactive Specimen (single phrase with optional typography metric guides, or 5-size Waterfall). */
export function renderSpecimenSvg(font: ParsedFont, options: SpecimenOptions): Uint8Array {
    const width = options.width ?? 760;
    const padX = 32;
    const padY = 28;
    const upm = Math.max(font.meta.metrics.unitsPerEm, 256);
    const { ascender, descender, xHeight, capHeight } = font.meta.metrics;
    const bg = options.dark ? "#16151c" : "#faf9f6";
    const border = options.dark ? "#2c2a36" : "#e2dfd7";
    const ink = options.dark ? "#f4f4f6" : "#18181b";
    const muted = options.dark ? "#8b8899" : "#71717a";

    const elements: string[] = [];
    let height: number;

    if (options.waterfall) {
        const sizes = [16, 22, 30, 42, 58];
        const sample = (options.text.replace(/\s+/g, " ").trim() || "The quick brown fox jumps over 0123456789").slice(0, 80);
        const labelGutter = 54;
        let y = padY;
        for (const px of sizes) {
            const scale = px / upm;
            const ascPx = (ascender / upm) * px;
            const descPx = Math.abs(descender / upm) * px;
            const baselineY = y + ascPx + 6;

            elements.push(
                `<text x="${padX}" y="${fmt(baselineY)}" font-family="Segoe UI, sans-serif" font-size="11" fill="${muted}">${px}px</text>`,
            );
            const run = layoutRun(font, sample, options.tracking);
            elements.push(
                `<g clip-path="url(#clip)">${renderRunPaths(run.items, scale, padX + labelGutter, baselineY, ink)}</g>`,
            );
            y = baselineY + descPx + 14;
            elements.push(`<line x1="${padX}" y1="${fmt(y - 6)}" x2="${width - padX}" y2="${fmt(y - 6)}" stroke="${border}" stroke-width="1"/>`);
        }
        height = Math.max(220, Math.ceil(y + 12));
    } else {
        const px = Math.min(96, Math.max(18, options.size));
        const scale = px / upm;
        const lines = wrapLines(font, options.text || "The quick brown fox jumps over the lazy dog", scale, options.tracking, width - padX * 2 - (options.guides ? 68 : 0));
        const ascPx = Math.max((ascender / upm) * px, px * 0.72);
        const descPx = Math.max(Math.abs(descender / upm) * px, px * 0.22);
        const lineStep = (ascPx + descPx) * 1.24;

        let y = padY;
        for (let idx = 0; idx < lines.length; idx += 1) {
            const baselineY = y + ascPx;
            if (options.guides && idx === 0) {
                const guideSpecs: { gy: number; color: string; label: string }[] = [
                    { gy: baselineY - ascPx, color: "#6366f1", label: "Asc" },
                ];
                if (capHeight && capHeight > 0) {
                    guideSpecs.push({ gy: baselineY - capHeight * scale, color: "#0ea5e9", label: "Cap" });
                }
                if (xHeight && xHeight > 0) {
                    guideSpecs.push({ gy: baselineY - xHeight * scale, color: "#10b981", label: "x-h" });
                }
                guideSpecs.push({ gy: baselineY, color: "#ec4899", label: "Base" });
                guideSpecs.push({ gy: baselineY + descPx, color: "#f59e0b", label: "Desc" });
                guideSpecs.sort((a, b) => a.gy - b.gy);

                let lastLabelY = -Infinity;
                for (const g of guideSpecs) {
                    elements.push(
                        `<line x1="${padX}" y1="${fmt(g.gy)}" x2="${width - padX - 38}" y2="${fmt(g.gy)}" stroke="${g.color}" stroke-width="1" stroke-dasharray="4 4" stroke-opacity="0.72"/>`,
                    );
                    const ly = Math.max(g.gy + 3, lastLabelY + 12);
                    lastLabelY = ly;
                    elements.push(
                        `<text x="${width - padX}" y="${fmt(ly)}" text-anchor="end" font-family="Segoe UI, sans-serif" font-size="10" font-weight="600" fill="${g.color}">${g.label}</text>`,
                    );
                }
            }
            const run = layoutRun(font, lines[idx], options.tracking);
            elements.push(`<g clip-path="url(#clip)">${renderRunPaths(run.items, scale, padX, baselineY, ink)}</g>`);
            y += lineStep;
        }
        height = Math.max(170, Math.ceil(y + padY));
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><clipPath id="clip"><rect x="${padX - 4}" y="0" width="${width - padX * 2 + 8}" height="${height}"/></clipPath></defs>
<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" fill="${bg}" stroke="${border}" stroke-width="1.5"/>
${elements.join("\n")}
</svg>`;
    return encoder.encode(svg);
}

/** Renders a crisp visual Glyph Contact Sheet (8 columns × up to 6 rows) with hex codepoint labels. */
export function renderGlyphSheetSvg(
    font: ParsedFont,
    codePoints: readonly number[],
    dark: boolean,
): Uint8Array {
    const cols = 8;
    const cellW = 88;
    const cellH = 88;
    const pad = 16;
    const rows = Math.max(1, Math.ceil(codePoints.length / cols));
    const width = pad * 2 + cols * cellW;
    const height = pad * 2 + rows * cellH;

    const bg = dark ? "#16151c" : "#faf9f6";
    const cellBg = dark ? "#1e1d26" : "#ffffff";
    const border = dark ? "#2e2c39" : "#e5e2da";
    const ink = dark ? "#f4f4f6" : "#18181b";
    const muted = dark ? "#8b8899" : "#71717a";
    const upm = Math.max(font.meta.metrics.unitsPerEm, 256);

    const cells: string[] = [];
    for (let i = 0; i < codePoints.length; i += 1) {
        const cp = codePoints[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = pad + col * cellW;
        const cy = pad + row * cellH;
        const gid = font.glyphId(cp);
        const outline = gid > 0 ? font.outline(gid) : null;

        cells.push(
            `<rect x="${cx + 3}" y="${cy + 3}" width="${cellW - 6}" height="${cellH - 6}" rx="10" fill="${cellBg}" stroke="${border}" stroke-width="1"/>`,
        );

        if (outline && outline.ops.length > 0) {
            const gw = Math.max(outline.xMax - outline.xMin, upm * 0.25);
            const gh = Math.max(outline.yMax - outline.yMin, upm * 0.35);
            const scale = Math.min(48 / gw, 42 / gh, 42 / upm);
            const drawW = (outline.xMax - outline.xMin) * scale;
            const drawH = (outline.yMax - outline.yMin) * scale;
            const ox = cx + (cellW - drawW) / 2 - outline.xMin * scale;
            const by = cy + 36 + drawH / 2 + outline.yMin * scale;
            const d = opsToSvgPath(outline.ops, scale, ox, by);
            if (d) cells.push(`<path d="${d}" fill="${ink}"/>`);
        }

        const hex = cp.toString(16).toUpperCase().padStart(4, "0");
        cells.push(
            `<text x="${cx + cellW / 2}" y="${cy + cellH - 11}" text-anchor="middle" font-family="Consolas, monospace" font-size="10" fill="${muted}">${hex}</text>`,
        );
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${bg}" stroke="${border}" stroke-width="1.5"/>
${cells.join("\n")}
</svg>`;
    return encoder.encode(svg);
}

/** Renders a sleek 16:9 specimen tile for the side-by-side "Compare fonts…" gallery. */
export function renderComparisonTileSvg(font: ParsedFont, phrase: string, dark: boolean): Uint8Array {
    const width = 640;
    const height = 360;
    const bg = dark ? "#181720" : "#faf9f6";
    const border = dark ? "#2e2c3a" : "#e2dfd7";
    const ink = dark ? "#f4f4f6" : "#18181b";
    const muted = dark ? "#9390a3" : "#71717a";
    const badge = thumbnailBadge(font);

    const sample = phrase.trim() || "Quick brown fox 0123";
    const upm = Math.max(font.meta.metrics.unitsPerEm, 256);
    const run = layoutRun(font, sample, 0);
    const maxW = width - 64;
    const maxH = 160;
    const scale = Math.min(maxW / Math.max(run.width, 1), maxH / upm, 96 / upm);
    const drawnW = run.width * scale;
    const startX = Math.max(32, (width - drawnW) / 2);
    const ascPx = (font.meta.metrics.ascender / upm) * (scale * upm);
    const baselineY = 186 + ascPx * 0.34;

    // Secondary alphabet/digits line below the hero sample.
    const subSample = "ABCDEFGHIJKLMNOPQRSTUVWXYZ  0123456789";
    const subRun = layoutRun(font, subSample, 0);
    const subScale = Math.min((width - 64) / Math.max(subRun.width, 1), 24 / upm);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><clipPath id="c"><rect x="24" y="56" width="${width - 48}" height="284"/></clipPath></defs>
<rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="20" fill="${bg}" stroke="${border}" stroke-width="2"/>
<text x="32" y="42" font-family="Segoe UI, sans-serif" font-size="16" font-weight="600" fill="${muted}">${xml(font.meta.family)} · ${xml(font.meta.subfamily)}</text>
<rect x="${width - 32 - badge.width}" y="18" width="${badge.width}" height="26" rx="13" fill="${badge.color}"/>
<text x="${width - 32 - badge.width / 2}" y="36" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="12" font-weight="700" fill="#ffffff">${badge.label}</text>
<line x1="32" y1="${fmt(baselineY)}" x2="${width - 32}" y2="${fmt(baselineY)}" stroke="${badge.color}" stroke-opacity="0.22" stroke-width="1.5" stroke-dasharray="5 5"/>
<g clip-path="url(#c)">${renderRunPaths(run.items, scale, startX, baselineY, ink)}</g>
<line x1="32" y1="274" x2="${width - 32}" y2="274" stroke="${border}" stroke-width="1"/>
<g clip-path="url(#c)">${renderRunPaths(subRun.items, subScale, 32, 318, muted)}</g>
</svg>`;
    return encoder.encode(svg);
}

/** Renders a full high-resolution specimen poster for saving as SVG or PNG beside the font. */
export function renderPosterSvg(font: ParsedFont, headline: string, dark: boolean): Uint8Array {
    const width = 1200;
    const height = 860;
    const bg = dark ? "#14131a" : "#faf8f4";
    const card = dark ? "#1d1b26" : "#ffffff";
    const border = dark ? "#2f2d3c" : "#e3dfd6";
    const ink = dark ? "#f5f5f7" : "#18181b";
    const muted = dark ? "#9390a3" : "#71717a";
    const badge = thumbnailBadge(font);
    const upm = Math.max(font.meta.metrics.unitsPerEm, 256);

    const hero = headline.trim() || font.meta.family;
    const heroRun = layoutRun(font, hero, 0);
    const heroScale = Math.min(1080 / Math.max(heroRun.width, 1), 130 / upm);

    const alphaUpper = layoutRun(font, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", 0);
    const alphaLower = layoutRun(font, "abcdefghijklmnopqrstuvwxyz", 0);
    const digits = layoutRun(font, "0123456789  !@#$%&*()+=[]{}?", 0);
    const alphaScale = Math.min(1080 / Math.max(alphaUpper.width, alphaLower.width, digits.width, 1), 46 / upm);

    const sizes = [18, 26, 36, 48];
    const waterfallLines: string[] = [];
    let wy = 556;
    const sample = "Sphinx of black quartz, judge my vow.";
    const sampleRun = layoutRun(font, sample, 0);
    const maxLineW = width - 180;
    for (const px of sizes) {
        const s = Math.min(px / upm, maxLineW / Math.max(sampleRun.width, 1));
        waterfallLines.push(`<text x="60" y="${fmt(wy)}" font-family="Segoe UI, sans-serif" font-size="13" fill="${muted}">${px}px</text>`);
        waterfallLines.push(`<g clip-path="url(#poster-clip)">${renderRunPaths(sampleRun.items, s, 120, wy, ink)}</g>`);
        wy += Math.max(px * 1.48, 36);
    }

    const axesText = font.meta.axes.length > 0
        ? `Axes: ${font.meta.axes.map((a) => `${a.tag} ${a.min}–${a.max}`).join(", ")}`
        : `${font.meta.outlines.toUpperCase()} · UPM ${font.meta.metrics.unitsPerEm}`;
    const footerParts = [
        font.meta.foundry || null,
        font.meta.scripts.length > 0 ? font.meta.scripts.map((s) => s.label).join(", ") : null,
        font.meta.version || null,
    ].filter((part): part is string => Boolean(part));
    const footerText = footerParts.join(" · ");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><clipPath id="poster-clip"><rect x="52" y="0" width="${width - 104}" height="${height}"/></clipPath></defs>
<rect width="${width}" height="${height}" fill="${bg}"/>
<rect x="32" y="32" width="${width - 64}" height="${height - 64}" rx="24" fill="${card}" stroke="${border}" stroke-width="2"/>
<text x="60" y="84" font-family="Segoe UI, sans-serif" font-size="22" font-weight="700" fill="${ink}">${xml(font.meta.family)} — ${xml(font.meta.subfamily)}</text>
<text x="60" y="110" font-family="Segoe UI, sans-serif" font-size="14" fill="${muted}">Weight ${font.meta.weight} · ${font.meta.glyphCount} glyphs · ${xml(axesText)}</text>
<rect x="${width - 60 - badge.width - 14}" y="58" width="${badge.width + 14}" height="32" rx="16" fill="${badge.color}"/>
<text x="${width - 60 - (badge.width + 14) / 2}" y="79" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="14" font-weight="700" fill="#ffffff">${badge.label}</text>
<line x1="60" y1="134" x2="${width - 60}" y2="134" stroke="${border}" stroke-width="1.5"/>
<g clip-path="url(#poster-clip)">${renderRunPaths(heroRun.items, heroScale, 60, 272, ink)}</g>
<line x1="60" y1="312" x2="${width - 60}" y2="312" stroke="${border}" stroke-width="1"/>
<g clip-path="url(#poster-clip)">${renderRunPaths(alphaUpper.items, alphaScale, 60, 376, ink)}</g>
<g clip-path="url(#poster-clip)">${renderRunPaths(alphaLower.items, alphaScale, 60, 434, ink)}</g>
<g clip-path="url(#poster-clip)">${renderRunPaths(digits.items, alphaScale, 60, 492, muted)}</g>
<line x1="60" y1="518" x2="${width - 60}" y2="518" stroke="${border}" stroke-width="1"/>
${waterfallLines.join("\n")}
<line x1="60" y1="766" x2="${width - 60}" y2="766" stroke="${border}" stroke-width="1"/>
<text x="60" y="798" font-family="Segoe UI, sans-serif" font-size="13" fill="${muted}">${xml(footerText || font.meta.postScriptName || font.meta.fullName)}</text>
</svg>`;
    return encoder.encode(svg);
}
