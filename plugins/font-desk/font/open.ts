// Unified entry points for opening font files (full outline reader or lightweight metadata reader).

import type { Item } from "glint";
import { createCffReader } from "./cff.ts";
import { createTrueTypeReader, type RawOutline } from "./glyf.ts";
import { type FontContainer, MAX_FONT_BYTES, openContainerFromBytes, openMetadataContainer } from "./sfnt.ts";
import { extractMetadata, parseHmtx } from "./tables.ts";
import type { FontMetadata, GlyphOutline, ParsedFont } from "./types.ts";
import { createWoff2GlyfReader } from "./woff2-glyf.ts";
import { say } from "../words.ts";

/** Supported font file extensions. */
export const FONT_TYPES: readonly string[] = ["ttf", "otf", "ttc", "otc", "woff", "woff2"];

/** Builds a full `ParsedFont` (metadata + cmap + metrics + lazy vector outlines) from a container. */
export function buildParsedFont(container: FontContainer, fallbackName: string): ParsedFont {
    const { meta, head, hhea, cmap } = extractMetadata(container, fallbackName);
    const hmtx = parseHmtx(
        container.table("hmtx"),
        hhea.numberOfHMetrics,
        meta.glyphCount,
        container.isWoff2TransformedHmtx,
        Math.round(head.unitsPerEm * 0.55),
    );

    let outlineReader: ((gid: number) => RawOutline | null) | null = null;
    const outlineCache = new Map<number, GlyphOutline | null>();

    const getReader = () => {
        if (outlineReader) return outlineReader;
        if (container.outlines === "cff") {
            outlineReader = createCffReader(container.table("CFF "));
        } else if (container.isWoff2TransformedGlyf) {
            outlineReader = createWoff2GlyfReader(container.table("glyf"));
        } else {
            outlineReader = createTrueTypeReader(
                container.table("glyf"),
                container.table("loca"),
                head.indexToLocFormat,
                meta.glyphCount,
            );
        }
        return outlineReader;
    };

    return {
        meta,
        glyphId: (cp) => cmap.glyphId(cp),
        codePoints: () => cmap.codePoints(),
        advanceWidth: (gid) => hmtx.advanceWidth(gid),
        outline(gid: number): GlyphOutline | null {
            if (outlineCache.has(gid)) return outlineCache.get(gid) ?? null;
            const raw = getReader()(gid);
            const built: GlyphOutline | null = raw
                ? {
                      gid,
                      advanceWidth: hmtx.advanceWidth(gid),
                      lsb: hmtx.lsb(gid),
                      xMin: raw.xMin,
                      yMin: raw.yMin,
                      xMax: raw.xMax,
                      yMax: raw.yMax,
                      ops: raw.ops,
                  }
                : null;
            outlineCache.set(gid, built);
            return built;
        },
    };
}

/** Parses raw font bytes (used by tests and in-memory inspection). */
export async function parseFontBytes(bytes: Uint8Array, fallbackName = "Font", faceIndex = 0): Promise<ParsedFont> {
    const container = await openContainerFromBytes(bytes, faceIndex);
    return buildParsedFont(container, fallbackName);
}

/** Opens a full `ParsedFont` from a Glint `Item`, enforcing the 48 MB safety cap. */
export async function openFont(item: Item, faceIndex = 0): Promise<ParsedFont> {
    if (item.isOnline) throw new Error(say("This font is online-only and not on disk yet"));
    if (item.size > MAX_FONT_BYTES) throw new Error(say("The font file is larger than 48 MB"));
    const bytes = await item.bytes();
    return await parseFontBytes(bytes, item.stem, faceIndex);
}

/** Fast metadata-only reader for Glint columns and marks (avoids loading multi-MB glyph tables on TTF/OTF/TTC). */
export async function readFontMetadata(item: Item, faceIndex = 0): Promise<FontMetadata> {
    if (item.isOnline) throw new Error(say("This font is online-only and not on disk yet"));
    const container = await openMetadataContainer(item, faceIndex);
    return extractMetadata(container, item.stem).meta;
}
