// Low-level SFNT, TTC/OTC, WOFF 1.0, and WOFF 2.0 container unpacker (100% pure TypeScript + native Brotli/zlib).

import { inflate, type Item } from "glint";
import { say } from "../words.ts";
import type { FontFormat, TableEntry } from "./types.ts";

/** Maximum font file size unpacked in full (48 MB — guards against hostile/corrupt files). */
export const MAX_FONT_BYTES = 48 * 1_048_576;

/** Maximum uncompressed payload accepted from WOFF/WOFF2 streams (96 MB). */
const MAX_UNCOMPRESSED_BYTES = 96 * 1_048_576;

/** W3C WOFF 2.0 Table 1 — 63 known SFNT table tags indexed 0..62 (63 = explicit 4-byte tag). */
const WOFF2_KNOWN_TAGS: readonly string[] = [
    "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ",
    "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
    "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc",
    "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
    "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

/** An unpacked SFNT face whose individual tables can be retrieved as Uint8Arrays. */
export interface FontContainer {
    readonly format: FontFormat;
    readonly outlines: "truetype" | "cff" | "unknown";
    readonly faceIndex: number;
    readonly faceCount: number;
    readonly fileSize: number;
    readonly uncompressedSize: number;
    readonly tables: ReadonlyMap<string, TableEntry>;
    readonly woff2MetadataXml: string;
    readonly isWoff2TransformedGlyf: boolean;
    readonly isWoff2TransformedHmtx: boolean;
    /** Returns the raw uncompressed bytes of SFNT table `tag`, or `null` when absent. */
    table(tag: string): Uint8Array | null;
}

/** Reads a 4-byte ASCII SFNT tag at `offset`. */
export function readTag(bytes: Uint8Array, offset: number): string {
    return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

/** Reads a WOFF2 UIntBase128 integer, returning `{ value, next }` or throwing on overflow/truncation. */
export function readUIntBase128(bytes: Uint8Array, start: number): { value: number; next: number } {
    let accum = 0;
    let offset = start;
    for (let i = 0; i < 5; i += 1) {
        if (offset >= bytes.length) throw new Error(say("The font file ended unexpectedly"));
        const byte = bytes[offset];
        offset += 1;
        if (i === 0 && byte === 0x80) throw new Error(say("The WOFF2 header is damaged"));
        if (accum & 0xfe00_0000) throw new Error(say("The WOFF2 header is damaged"));
        accum = (accum << 7) | (byte & 0x7f);
        if ((byte & 0x80) === 0) return { value: accum >>> 0, next: offset };
    }
    throw new Error(say("The WOFF2 header is damaged"));
}

/** Decompresses a Brotli-encoded chunk using Deno's native Web Streams DecompressionStream("brotli"). */
async function gunzipBrotli(compressed: Uint8Array, limit: number): Promise<Uint8Array> {
    const stream = new DecompressionStream("brotli" as CompressionFormat);
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const writePromise = writer.write(copy).then(() => writer.close());

    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > limit) throw new Error(say("The compressed font is larger than allowed"));
            chunks.push(value);
        }
        await writePromise;
    } catch (error) {
        try {
            await reader.cancel();
        } catch {
            // Ignore secondary cancellation error.
        }
        if (error instanceof Error && error.message.includes("larger than allowed")) throw error;
        throw new Error(say("Could not unpack the WOFF2 font data"));
    }

    const out = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
        out.set(chunk, at);
        at += chunk.byteLength;
    }
    return out;
}

/** Opens a font from raw file bytes (supports TTF, OTF, TTC/OTC, WOFF 1.0, and WOFF 2.0). */
export async function openContainerFromBytes(bytes: Uint8Array, faceIndex = 0): Promise<FontContainer> {
    if (bytes.byteLength < 12) throw new Error(say("This file is too small to be a font"));
    const sig = readTag(bytes, 0);
    if (sig === "wOFF") return openWoff1(bytes);
    if (sig === "wOF2") return await openWoff2(bytes, faceIndex);
    if (sig === "ttcf") return openTtc(bytes, faceIndex);
    return openSfnt(bytes, 0, 0, 1, bytes.byteLength);
}

/**
 * Fast-path loader for columns and marks: for uncompressed TTF/OTF/TTC files larger than 256 KB,
 * reads ONLY the table directory plus small metadata tables instead of loading multi-megabyte glyph tables.
 */
export async function openMetadataContainer(item: Item, faceIndex = 0): Promise<FontContainer> {
    if (item.size > MAX_FONT_BYTES) throw new Error(say("The font file is larger than 48 MB"));
    if (item.size <= 384 * 1024 || item.type === "woff" || item.type === "woff2") {
        return await openContainerFromBytes(await item.bytes(), faceIndex);
    }

    const headBytes = await item.bytes(0, 4096);
    if (headBytes.byteLength < 12) throw new Error(say("This file is too small to be a font"));
    const sig = readTag(headBytes, 0);
    if (sig === "wOFF" || sig === "wOF2") {
        return await openContainerFromBytes(await item.bytes(), faceIndex);
    }

    const view = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    let sfntOffset = 0;
    let faceCount = 1;
    let chosenFace = 0;

    if (sig === "ttcf") {
        faceCount = view.getUint32(8, false);
        if (faceCount === 0 || faceCount > 512) throw new Error(say("The font collection header is damaged"));
        chosenFace = Math.min(Math.max(0, faceIndex), faceCount - 1);
        const offsetPos = 12 + chosenFace * 4;
        if (offsetPos + 4 > headBytes.byteLength) {
            return await openContainerFromBytes(await item.bytes(), faceIndex);
        }
        sfntOffset = view.getUint32(offsetPos, false);
    }

    const dirHead = sfntOffset + 12 <= headBytes.byteLength
        ? headBytes.subarray(sfntOffset)
        : await item.bytes(sfntOffset, 4096);
    if (dirHead.byteLength < 12) throw new Error(say("The font header is incomplete"));

    const dirView = new DataView(dirHead.buffer, dirHead.byteOffset, dirHead.byteLength);
    const flavor = dirView.getUint32(0, false);
    const outlines = outlinesForFlavor(flavor);
    if (outlines === "unknown") throw new Error(say("This file does not start with a recognized font header"));

    const numTables = dirView.getUint16(4, false);
    if (numTables === 0 || numTables > 256) throw new Error(say("The font table directory is damaged"));
    const dirBytesNeeded = 12 + numTables * 16;
    const dirBuf = dirHead.byteLength >= dirBytesNeeded ? dirHead : await item.bytes(sfntOffset, dirBytesNeeded);
    const fullDirView = new DataView(dirBuf.buffer, dirBuf.byteOffset, dirBuf.byteLength);

    const tables = new Map<string, TableEntry>();
    for (let i = 0; i < numTables; i += 1) {
        const at = 12 + i * 16;
        if (at + 16 > dirBuf.byteLength) break;
        const tag = readTag(dirBuf, at);
        const offset = fullDirView.getUint32(at + 8, false);
        const length = fullDirView.getUint32(at + 12, false);
        if (offset + length <= item.size) {
            tables.set(tag, { tag, offset, length });
        }
    }

    // Read only the compact metadata tables needed for columns, marks, and details.
    const wantedTags = ["head", "hhea", "maxp", "name", "OS/2", "post", "fvar", "GSUB", "GPOS", "cmap"];
    const loaded = new Map<string, Uint8Array>();
    for (const tag of wantedTags) {
        const entry = tables.get(tag);
        if (!entry || entry.length === 0 || entry.length > 2 * 1_048_576) continue;
        loaded.set(tag, await item.bytes(entry.offset, entry.length));
    }

    const format: FontFormat =
        sig === "ttcf" ? (outlines === "cff" ? "otc" : "ttc") : outlines === "cff" ? "otf" : "ttf";

    return {
        format,
        outlines,
        faceIndex: chosenFace,
        faceCount,
        fileSize: item.size,
        uncompressedSize: item.size,
        tables,
        woff2MetadataXml: "",
        isWoff2TransformedGlyf: false,
        isWoff2TransformedHmtx: false,
        table: (tag) => loaded.get(tag) ?? null,
    };
}

function outlinesForFlavor(flavor: number): "truetype" | "cff" | "unknown" {
    if (flavor === 0x0001_0000 || flavor === 0x7472_7565 /* true */ || flavor === 0x7479_7031 /* typ1 */) {
        return "truetype";
    }
    if (flavor === 0x4f54_544f /* OTTO */) return "cff";
    return "unknown";
}

function openTtc(bytes: Uint8Array, faceIndex: number): FontContainer {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const faceCount = view.getUint32(8, false);
    if (faceCount === 0 || faceCount > 512) throw new Error(say("The font collection header is damaged"));
    const chosen = Math.min(Math.max(0, faceIndex), faceCount - 1);
    const pos = 12 + chosen * 4;
    if (pos + 4 > bytes.byteLength) throw new Error(say("The font collection is incomplete"));
    const sfntOffset = view.getUint32(pos, false);
    return openSfnt(bytes, sfntOffset, chosen, faceCount, bytes.byteLength, true);
}

function openSfnt(
    bytes: Uint8Array,
    sfntOffset: number,
    faceIndex: number,
    faceCount: number,
    fileSize: number,
    isCollection = false,
): FontContainer {
    if (sfntOffset + 12 > bytes.byteLength) throw new Error(say("The font header is incomplete"));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const flavor = view.getUint32(sfntOffset, false);
    const outlines = outlinesForFlavor(flavor);
    if (outlines === "unknown") throw new Error(say("This file does not start with a recognized font header"));

    const numTables = view.getUint16(sfntOffset + 4, false);
    if (numTables === 0 || numTables > 256) throw new Error(say("The font table directory is damaged"));
    if (sfntOffset + 12 + numTables * 16 > bytes.byteLength) throw new Error(say("The font table directory is incomplete"));

    const tables = new Map<string, TableEntry>();
    for (let i = 0; i < numTables; i += 1) {
        const at = sfntOffset + 12 + i * 16;
        const tag = readTag(bytes, at);
        const offset = view.getUint32(at + 8, false);
        const length = view.getUint32(at + 12, false);
        if (offset + length <= bytes.byteLength) {
            tables.set(tag, { tag, offset, length });
        }
    }

    const format: FontFormat = isCollection
        ? outlines === "cff"
            ? "otc"
            : "ttc"
        : outlines === "cff"
          ? "otf"
          : "ttf";

    return {
        format,
        outlines,
        faceIndex,
        faceCount,
        fileSize,
        uncompressedSize: fileSize,
        tables,
        woff2MetadataXml: "",
        isWoff2TransformedGlyf: false,
        isWoff2TransformedHmtx: false,
        table(tag) {
            const entry = tables.get(tag);
            return entry ? bytes.subarray(entry.offset, entry.offset + entry.length) : null;
        },
    };
}

function openWoff1(bytes: Uint8Array): FontContainer {
    if (bytes.byteLength < 44) throw new Error(say("The WOFF header is incomplete"));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const flavor = view.getUint32(4, false);
    const outlines = outlinesForFlavor(flavor);
    const numTables = view.getUint16(12, false);
    const totalSfntSize = view.getUint32(16, false);
    const metaOffset = view.getUint32(28, false);
    const metaLength = view.getUint32(32, false);
    const metaOrigLength = view.getUint32(36, false);

    if (numTables === 0 || numTables > 256 || 44 + numTables * 20 > bytes.byteLength) {
        throw new Error(say("The WOFF table directory is damaged"));
    }

    const tables = new Map<string, TableEntry>();
    for (let i = 0; i < numTables; i += 1) {
        const at = 44 + i * 20;
        const tag = readTag(bytes, at);
        const offset = view.getUint32(at + 4, false);
        const compLength = view.getUint32(at + 8, false);
        const origLength = view.getUint32(at + 12, false);
        if (offset + compLength <= bytes.byteLength && origLength <= MAX_UNCOMPRESSED_BYTES) {
            tables.set(tag, { tag, offset, length: origLength, compLength });
        }
    }

    let woff2MetadataXml = "";
    if (metaOffset > 0 && metaLength > 0 && metaOffset + metaLength <= bytes.byteLength && metaOrigLength <= 1_048_576) {
        try {
            const raw = bytes.subarray(metaOffset, metaOffset + metaLength);
            const xmlBytes = metaLength < metaOrigLength ? inflate(raw, { format: "zlib", most: metaOrigLength }).bytes : raw;
            woff2MetadataXml = new TextDecoder("utf-8", { fatal: false }).decode(xmlBytes);
        } catch {
            // Optional XML metadata; ignore if malformed.
        }
    }

    const cache = new Map<string, Uint8Array>();
    return {
        format: "woff",
        outlines,
        faceIndex: 0,
        faceCount: 1,
        fileSize: bytes.byteLength,
        uncompressedSize: totalSfntSize || bytes.byteLength,
        tables,
        woff2MetadataXml,
        isWoff2TransformedGlyf: false,
        isWoff2TransformedHmtx: false,
        table(tag) {
            const cached = cache.get(tag);
            if (cached) return cached;
            const entry = tables.get(tag);
            if (!entry) return null;
            const compLen = entry.compLength ?? entry.length;
            const slice = bytes.subarray(entry.offset, entry.offset + compLen);
            const unpacked = compLen < entry.length
                ? inflate(slice, { format: "zlib", most: Math.max(entry.length, 64) }).bytes
                : slice;
            cache.set(tag, unpacked);
            return unpacked;
        },
    };
}

async function openWoff2(bytes: Uint8Array, faceIndex: number): Promise<FontContainer> {
    if (bytes.byteLength < 48) throw new Error(say("The WOFF2 header is incomplete"));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const flavor = view.getUint32(4, false);
    const numTables = view.getUint16(12, false);
    const totalSfntSize = view.getUint32(16, false);
    const totalCompressedSize = view.getUint32(20, false);
    const metaOffset = view.getUint32(28, false);
    const metaLength = view.getUint32(32, false);
    const metaOrigLength = view.getUint32(36, false);

    if (numTables === 0 || numTables > 256) throw new Error(say("The WOFF2 table directory is damaged"));

    // Parse variable-length WOFF2 table directory starting at byte 48.
    let pos = 48;
    const entries: { tag: string; origLength: number; transformLength: number; transform: number }[] = [];
    for (let i = 0; i < numTables; i += 1) {
        if (pos >= bytes.length) throw new Error(say("The WOFF2 table directory is incomplete"));
        const flags = bytes[pos];
        pos += 1;
        const tagIndex = flags & 0x3f;
        const transform = (flags >> 6) & 0x03;

        let tag: string;
        if (tagIndex === 63) {
            if (pos + 4 > bytes.length) throw new Error(say("The WOFF2 table directory is incomplete"));
            tag = readTag(bytes, pos);
            pos += 4;
        } else {
            tag = WOFF2_KNOWN_TAGS[tagIndex];
        }

        const orig = readUIntBase128(bytes, pos);
        pos = orig.next;

        // Per W3C WOFF2 §5: glyf & loca default to transformed when transformVersion === 0;
        // hmtx is transformed when transformVersion === 1; other tables have transformLength if transform !== 0.
        const isGlyfOrLoca = tag === "glyf" || tag === "loca";
        const hasTransformLength = isGlyfOrLoca ? transform === 0 : transform !== 0;
        let transformLength = orig.value;
        if (hasTransformLength) {
            const xform = readUIntBase128(bytes, pos);
            pos = xform.next;
            transformLength = xform.value;
        }
        entries.push({ tag, origLength: orig.value, transformLength, transform });
    }

    // Handle WOFF2 collection directory if flavor is "ttcf".
    let chosenIndices: Set<number> | null = null;
    let faceCount = 1;
    let chosenFace = 0;
    let effectiveFlavor = flavor;

    if (flavor === 0x7474_6366 /* ttcf */) {
        if (pos + 4 > bytes.length) throw new Error(say("The WOFF2 collection header is incomplete"));
        pos += 4; // collection version
        const numFonts = readUIntBase128(bytes, pos);
        pos = numFonts.next;
        faceCount = Math.max(1, numFonts.value);
        chosenFace = Math.min(Math.max(0, faceIndex), faceCount - 1);

        for (let f = 0; f < faceCount; f += 1) {
            const fontTables = readUIntBase128(bytes, pos);
            pos = fontTables.next;
            if (pos + 4 > bytes.length) throw new Error(say("The WOFF2 collection entry is incomplete"));
            const subFlavor = view.getUint32(pos, false);
            pos += 4;
            const set = new Set<number>();
            for (let t = 0; t < fontTables.value; t += 1) {
                const idx = readUIntBase128(bytes, pos);
                pos = idx.next;
                set.add(idx.value);
            }
            if (f === chosenFace) {
                chosenIndices = set;
                effectiveFlavor = subFlavor;
            }
        }
    }

    if (pos + totalCompressedSize > bytes.byteLength) {
        throw new Error(say("The WOFF2 compressed stream is truncated"));
    }
    const compressed = bytes.subarray(pos, pos + totalCompressedSize);
    const streamLimit = Math.min(MAX_UNCOMPRESSED_BYTES, Math.max(totalSfntSize * 2, 4 * 1_048_576));
    const unpacked = await gunzipBrotli(compressed, streamLimit);

    // Slice every table out of the single concatenated Brotli stream in directory order.
    const tables = new Map<string, TableEntry>();
    const buffers = new Map<string, Uint8Array>();
    let streamAt = 0;
    let isWoff2TransformedGlyf = false;
    let isWoff2TransformedHmtx = false;

    for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const len = entry.transformLength;
        const slice = streamAt + len <= unpacked.byteLength
            ? unpacked.subarray(streamAt, streamAt + len)
            : new Uint8Array(0);
        streamAt += len;

        if (chosenIndices && !chosenIndices.has(i)) continue;
        tables.set(entry.tag, {
            tag: entry.tag,
            offset: streamAt - len,
            length: len,
            transform: entry.transform,
        });
        buffers.set(entry.tag, slice);
        if (entry.tag === "glyf" && entry.transform === 0) isWoff2TransformedGlyf = true;
        if (entry.tag === "hmtx" && entry.transform === 1) isWoff2TransformedHmtx = true;
    }

    let woff2MetadataXml = "";
    if (metaOffset > 0 && metaLength > 0 && metaOffset + metaLength <= bytes.byteLength && metaOrigLength <= 1_048_576) {
        try {
            const rawMeta = bytes.subarray(metaOffset, metaOffset + metaLength);
            const xmlBytes = await gunzipBrotli(rawMeta, Math.max(metaOrigLength * 2, 65_536));
            woff2MetadataXml = new TextDecoder("utf-8", { fatal: false }).decode(xmlBytes);
        } catch {
            // Optional XML metadata; ignore if malformed.
        }
    }

    const outlines = outlinesForFlavor(effectiveFlavor);
    return {
        format: "woff2",
        outlines,
        faceIndex: chosenFace,
        faceCount,
        fileSize: bytes.byteLength,
        uncompressedSize: totalSfntSize || unpacked.byteLength,
        tables,
        woff2MetadataXml,
        isWoff2TransformedGlyf,
        isWoff2TransformedHmtx,
        table: (tag) => buffers.get(tag) ?? null,
    };
}
