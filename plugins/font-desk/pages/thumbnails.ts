// Grid thumbnails, list columns, and quiet folder marks for font files.

import type { Item, Marks, Thumbnail, Value } from "glint";
import { FONT_TYPES, openFont, readFontMetadata } from "../font/open.ts";
import { licenseLabel } from "../font/organize.ts";
import { renderThumbnailSvg } from "../font/render.ts";
import type { FontMetadata } from "../font/types.ts";

/** Maximum font file size rendered as a Grid thumbnail (20 MB keeps scrolling responsive). */
const MAX_THUMBNAIL_BYTES = 20 * 1_048_576;

/** Maximum cached metadata entries held in process memory for columns and marks. */
const MAX_CACHE = 600;

/** Maximum font files marked in a single open folder. */
const MAX_MARKED_FONTS = 250;

const FONT_TYPE_SET = new Set(FONT_TYPES);

const metaCache = new Map<string, FontMetadata | null>();

function cacheKey(item: Item): string {
    return `${item.path.toLowerCase()}|${item.size}|${item.modified.getTime()}`;
}

async function cachedMetadata(item: Item): Promise<FontMetadata | null> {
    if (item.isFolder || item.isOnline || item.isLink || !FONT_TYPE_SET.has(item.type)) return null;
    const key = cacheKey(item);
    if (metaCache.has(key)) return metaCache.get(key) ?? null;

    let meta: FontMetadata | null = null;
    try {
        meta = await readFontMetadata(item);
    } catch {
        meta = null;
    }
    if (metaCache.size >= MAX_CACHE) {
        const oldest = metaCache.keys().next().value;
        if (oldest !== undefined) metaCache.delete(oldest);
    }
    metaCache.set(key, meta);
    return meta;
}

/** Draws a crisp Swiss vector specimen thumbnail ("Aa") from the font's real glyph outlines. */
export async function fontThumbnail(item: Item): Promise<Thumbnail> {
    if (item.isFolder || item.isOnline || item.isLink || item.size > MAX_THUMBNAIL_BYTES) return;
    try {
        const font = await openFont(item);
        return renderThumbnailSvg(font);
    } catch {
        return;
    }
}

export async function familyColumn(item: Item): Promise<Value> {
    return (await cachedMetadata(item))?.family ?? null;
}

export async function styleColumn(item: Item): Promise<Value> {
    return (await cachedMetadata(item))?.subfamily ?? null;
}

export async function weightColumn(item: Item): Promise<Value> {
    return (await cachedMetadata(item))?.weight ?? null;
}

export async function glyphsColumn(item: Item): Promise<Value> {
    return (await cachedMetadata(item))?.glyphCount ?? null;
}

export async function licenseColumn(item: Item): Promise<Value> {
    const meta = await cachedMetadata(item);
    return meta ? licenseLabel(meta.licenseKind) : null;
}

export async function variableColumn(item: Item): Promise<Value> {
    const meta = await cachedMetadata(item);
    return meta ? meta.isVariable : null;
}

/** Quiet marks on font files in an open folder: highlights Variable, Monospace, and WOFF2 fonts. */
export async function fontBadges(folder: Item): Promise<Marks> {
    let entries: Item[];
    try {
        entries = await folder.list();
    } catch {
        return {};
    }
    const fonts = entries.filter((item) => !item.isFolder && !item.isOnline && !item.isLink && FONT_TYPE_SET.has(item.type));
    if (fonts.length === 0) return {};

    const marks: Marks = {};
    for (const item of fonts.slice(0, MAX_MARKED_FONTS)) {
        const meta = await cachedMetadata(item);
        if (!meta) continue;
        if (meta.isVariable) {
            const axes = meta.axes.map((a) => `${a.tag} ${a.min}–${a.max}`).join(", ");
            marks[item.name] = { text: "VAR", tone: "good", tip: `${meta.family} (${axes})` };
        } else if (meta.isMonospace) {
            marks[item.name] = { text: "MONO", tone: "info", tip: `${meta.family} · ${meta.subfamily}` };
        } else if (meta.format === "woff2") {
            marks[item.name] = { text: "WOFF2", tone: "info", tip: `${meta.family} · ${meta.subfamily}` };
        } else if (meta.faceCount > 1) {
            marks[item.name] = {
                text: meta.format.toUpperCase(),
                tone: "info",
                tip: `${meta.family} (${meta.faceCount} faces)`,
            };
        }
    }
    return marks;
}
