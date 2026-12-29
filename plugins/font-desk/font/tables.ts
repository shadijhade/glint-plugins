// SFNT metadata table parsers: head, hhea, maxp, hmtx, post, OS/2, name, cmap, fvar, GSUB/GPOS, and license/script analysis.

import type { FontContainer } from "./sfnt.ts";
import { readTag } from "./sfnt.ts";
import type {
    FontClass,
    FontMetadata,
    FontMetrics,
    LicenseKind,
    ScriptCoverage,
    VariableAxis,
    VariableInstance,
} from "./types.ts";

/** Representative codepoint probes for major writing systems (fast coverage percentage). */
const SCRIPT_PROBES: readonly { id: string; label: string; points: readonly number[] }[] = [
    { id: "latin", label: "Latin", points: range(0x41, 0x5a).concat(range(0x61, 0x7a)) },
    {
        id: "latin-ext",
        label: "Latin Extended",
        points: [0xc0, 0xc4, 0xc7, 0xc9, 0xd1, 0xd6, 0xdc, 0xdf, 0xe0, 0xe4, 0xe7, 0xe9, 0xf1, 0xf6, 0xfc, 0x104, 0x11e, 0x130, 0x141, 0x15e],
    },
    { id: "greek", label: "Greek", points: range(0x0391, 0x03a1).concat(range(0x03b1, 0x03c9)) },
    { id: "cyrillic", label: "Cyrillic", points: range(0x0410, 0x044f) },
    { id: "arabic", label: "Arabic", points: range(0x0627, 0x064a) },
    { id: "hebrew", label: "Hebrew", points: range(0x05d0, 0x05ea) },
    { id: "devanagari", label: "Devanagari", points: range(0x0905, 0x0939) },
    { id: "thai", label: "Thai", points: range(0x0e01, 0x0e2e) },
    {
        id: "cjk",
        label: "CJK",
        points: [0x4e00, 0x4e01, 0x4e03, 0x4e09, 0x4e0a, 0x4e0b, 0x4e2d, 0x4eba, 0x5927, 0x5c0f, 0x6587, 0x65e5, 0x6708, 0x6c34, 0x6c38, 0x751f],
    },
    {
        id: "symbols",
        label: "Symbols & Arrows",
        points: [0x2022, 0x20ac, 0x2190, 0x2191, 0x2192, 0x2193, 0x221e, 0x2248, 0x2260, 0x2264, 0x2265, 0x2713],
    },
];

function range(from: number, to: number): number[] {
    const out: number[] = [];
    for (let cp = from; cp <= to; cp += 1) out.push(cp);
    return out;
}

export interface HeadTable {
    readonly unitsPerEm: number;
    readonly xMin: number;
    readonly yMin: number;
    readonly xMax: number;
    readonly yMax: number;
    readonly indexToLocFormat: number;
    readonly macStyle: number;
}

export interface HheaTable {
    readonly ascender: number;
    readonly descender: number;
    readonly lineGap: number;
    readonly numberOfHMetrics: number;
}

export interface HmtxReader {
    advanceWidth(gid: number): number;
    lsb(gid: number): number;
}

export interface CmapTable {
    glyphId(codePoint: number): number;
    codePoints(): readonly number[];
}

export function parseHead(bytes: Uint8Array | null): HeadTable {
    if (!bytes || bytes.byteLength < 54) {
        return { unitsPerEm: 1000, xMin: 0, yMin: -200, xMax: 1000, yMax: 800, indexToLocFormat: 1, macStyle: 0 };
    }
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
        unitsPerEm: v.getUint16(18, false) || 1000,
        xMin: v.getInt16(36, false),
        yMin: v.getInt16(38, false),
        xMax: v.getInt16(40, false),
        yMax: v.getInt16(42, false),
        macStyle: v.getUint16(44, false),
        indexToLocFormat: v.getInt16(50, false),
    };
}

export function parseHhea(bytes: Uint8Array | null): HheaTable {
    if (!bytes || bytes.byteLength < 36) {
        return { ascender: 800, descender: -200, lineGap: 0, numberOfHMetrics: 1 };
    }
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
        ascender: v.getInt16(4, false),
        descender: v.getInt16(6, false),
        lineGap: v.getInt16(8, false),
        numberOfHMetrics: v.getUint16(34, false) || 1,
    };
}

export function parseMaxpGlyphCount(bytes: Uint8Array | null): number {
    if (!bytes || bytes.byteLength < 6) return 0;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return v.getUint16(4, false);
}

/** Parses horizontal metrics (`hmtx`), including WOFF2 transformed `hmtx` (transformVersion === 1). */
export function parseHmtx(
    bytes: Uint8Array | null,
    numberOfHMetrics: number,
    numGlyphs: number,
    isWoff2Transformed: boolean,
    fallbackAdvance: number,
): HmtxReader {
    if (!bytes || bytes.byteLength < 2) {
        return { advanceWidth: () => fallbackAdvance, lsb: () => 0 };
    }
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = Math.max(1, numberOfHMetrics);

    if (isWoff2Transformed) {
        // W3C WOFF2 §5.4: flags byte, then advanceWidth[numberOfHMetrics], optional proportional lsbs, optional mono lsbs.
        const flags = bytes[0];
        const hasPropLsb = (flags & 1) === 0;
        const hasMonoLsb = (flags & 2) === 0;
        const advances = new Uint16Array(count);
        let pos = 1;
        for (let i = 0; i < count && pos + 2 <= bytes.byteLength; i += 1) {
            advances[i] = v.getUint16(pos, false);
            pos += 2;
        }
        const propLsbAt = pos;
        if (hasPropLsb) pos += count * 2;
        const monoLsbAt = pos;
        return {
            advanceWidth(gid: number) {
                const idx = gid < count ? gid : count - 1;
                return advances[idx] ?? fallbackAdvance;
            },
            lsb(gid: number) {
                if (gid < count && hasPropLsb && propLsbAt + gid * 2 + 2 <= bytes.byteLength) {
                    return v.getInt16(propLsbAt + gid * 2, false);
                }
                if (gid >= count && hasMonoLsb) {
                    const offset = monoLsbAt + (gid - count) * 2;
                    if (offset + 2 <= bytes.byteLength) return v.getInt16(offset, false);
                }
                return 0;
            },
        };
    }

    const totalHMetricsBytes = count * 4;
    const monoCount = Math.max(0, numGlyphs - count);
    return {
        advanceWidth(gid: number) {
            const idx = gid < count ? gid : count - 1;
            const at = idx * 4;
            return at + 2 <= bytes.byteLength ? v.getUint16(at, false) : fallbackAdvance;
        },
        lsb(gid: number) {
            if (gid < count) {
                const at = gid * 4 + 2;
                return at + 2 <= bytes.byteLength ? v.getInt16(at, false) : 0;
            }
            const extra = gid - count;
            if (extra < monoCount) {
                const at = totalHMetricsBytes + extra * 2;
                return at + 2 <= bytes.byteLength ? v.getInt16(at, false) : 0;
            }
            return 0;
        },
    };
}

/** Parses `name` table strings, preferring Windows Unicode English (3/1/0x0409) > Unicode > Mac Roman. */
export function parseNames(bytes: Uint8Array | null): Map<number, string> {
    const best = new Map<number, { priority: number; text: string }>();
    if (!bytes || bytes.byteLength < 6) return new Map();

    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = v.getUint16(2, false);
    const stringOffset = v.getUint16(4, false);
    if (6 + count * 12 > bytes.byteLength || stringOffset > bytes.byteLength) return new Map();

    for (let i = 0; i < count; i += 1) {
        const at = 6 + i * 12;
        const platform = v.getUint16(at, false);
        const encoding = v.getUint16(at + 2, false);
        const language = v.getUint16(at + 4, false);
        const nameId = v.getUint16(at + 6, false);
        const length = v.getUint16(at + 8, false);
        const offset = v.getUint16(at + 10, false);

        const start = stringOffset + offset;
        if (length === 0 || start + length > bytes.byteLength) continue;

        let priority = 0;
        let text = "";
        const slice = bytes.subarray(start, start + length);

        if (platform === 3 && (encoding === 1 || encoding === 10)) {
            priority = language === 0x0409 ? 100 : 80;
            text = decodeUtf16Be(slice);
        } else if (platform === 0) {
            priority = 90;
            text = decodeUtf16Be(slice);
        } else if (platform === 1 && encoding === 0) {
            priority = language === 0 ? 60 : 40;
            text = decodeLatin1(slice);
        } else {
            continue;
        }

        const trimmed = text.replace(/\0/g, "").trim();
        if (!trimmed) continue;
        const prev = best.get(nameId);
        if (!prev || priority > prev.priority) {
            best.set(nameId, { priority, text: trimmed });
        }
    }

    const out = new Map<number, string>();
    for (const [id, entry] of best) out.set(id, entry.text);
    return out;
}

function decodeUtf16Be(bytes: Uint8Array): string {
    const units: number[] = [];
    for (let i = 0; i + 1 < bytes.byteLength; i += 2) {
        units.push((bytes[i] << 8) | bytes[i + 1]);
    }
    // Decode in chunks to avoid call-stack overflow on very long license texts.
    let out = "";
    for (let i = 0; i < units.length; i += 2048) {
        out += String.fromCharCode(...units.slice(i, i + 2048));
    }
    return out;
}

function decodeLatin1(bytes: Uint8Array): string {
    let out = "";
    for (let i = 0; i < bytes.byteLength; i += 1) {
        out += String.fromCharCode(bytes[i]);
    }
    return out;
}

/** Parses `OS/2` weight, width, selection flags, PANOSE classification, and vertical metrics. */
function parseOs2(bytes: Uint8Array | null) {
    if (!bytes || bytes.byteLength < 68) {
        return {
            weight: 400,
            widthClass: 5,
            isItalic: false,
            isBold: false,
            panoseFamily: 0,
            panoseSerif: 0,
            panoseProportion: 0,
            typoAscender: null as number | null,
            typoDescender: null as number | null,
            typoLineGap: null as number | null,
            xHeight: null as number | null,
            capHeight: null as number | null,
        };
    }
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = v.getUint16(0, false);
    const weight = v.getUint16(4, false) || 400;
    const widthClass = v.getUint16(6, false) || 5;
    const panoseFamily = bytes[32];
    const panoseSerif = bytes[33];
    const panoseProportion = bytes[35];
    const fsSelection = v.getUint16(62, false);
    const typoAscender = bytes.byteLength >= 70 ? v.getInt16(68, false) : null;
    const typoDescender = bytes.byteLength >= 72 ? v.getInt16(70, false) : null;
    const typoLineGap = bytes.byteLength >= 74 ? v.getInt16(72, false) : null;
    const xHeight = version >= 2 && bytes.byteLength >= 88 ? v.getInt16(86, false) || null : null;
    const capHeight = version >= 2 && bytes.byteLength >= 90 ? v.getInt16(88, false) || null : null;

    return {
        weight,
        widthClass,
        isItalic: (fsSelection & 0x01) !== 0 || (fsSelection & 0x200) !== 0,
        isBold: (fsSelection & 0x20) !== 0,
        panoseFamily,
        panoseSerif,
        panoseProportion,
        typoAscender,
        typoDescender,
        typoLineGap,
        xHeight,
        capHeight,
    };
}

function parsePost(bytes: Uint8Array | null): { isFixedPitch: boolean; italicAngle: number } {
    if (!bytes || bytes.byteLength < 16) return { isFixedPitch: false, italicAngle: 0 };
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const italicAngle = v.getInt32(4, false) / 65536;
    const isFixedPitch = v.getUint32(12, false) !== 0;
    return { isFixedPitch, italicAngle };
}

/** Parses `fvar` variable axes and named instances. */
function parseFvar(
    bytes: Uint8Array | null,
    names: ReadonlyMap<number, string>,
): { axes: VariableAxis[]; instances: VariableInstance[] } {
    if (!bytes || bytes.byteLength < 16) return { axes: [], instances: [] };
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const axesOffset = v.getUint16(4, false);
    const axisCount = v.getUint16(8, false);
    const axisSize = v.getUint16(10, false);
    const instanceCount = v.getUint16(12, false);
    const instanceSize = v.getUint16(14, false);
    if (axisSize < 20 || axesOffset + axisCount * axisSize > bytes.byteLength) return { axes: [], instances: [] };

    const axes: VariableAxis[] = [];
    for (let i = 0; i < axisCount; i += 1) {
        const at = axesOffset + i * axisSize;
        const tag = readTag(bytes, at);
        const min = round2(v.getInt32(at + 4, false) / 65536);
        const defaultValue = round2(v.getInt32(at + 8, false) / 65536);
        const max = round2(v.getInt32(at + 12, false) / 65536);
        const nameId = v.getUint16(at + 18, false);
        axes.push({ tag, name: names.get(nameId) ?? axisLabelFallback(tag), min, defaultValue, max });
    }

    const instances: VariableInstance[] = [];
    const instBase = axesOffset + axisCount * axisSize;
    if (instanceSize >= 4 + axisCount * 4) {
        for (let i = 0; i < Math.min(instanceCount, 64); i += 1) {
            const at = instBase + i * instanceSize;
            if (at + 4 + axisCount * 4 > bytes.byteLength) break;
            const nameId = v.getUint16(at, false);
            const coords: number[] = [];
            for (let a = 0; a < axisCount; a += 1) {
                coords.push(round2(v.getInt32(at + 4 + a * 4, false) / 65536));
            }
            const name = names.get(nameId);
            if (name) instances.push({ name, coordinates: coords });
        }
    }
    return { axes, instances };
}

function axisLabelFallback(tag: string): string {
    switch (tag) {
        case "wght":
            return "Weight";
        case "wdth":
            return "Width";
        case "opsz":
            return "Optical Size";
        case "slnt":
            return "Slant";
        case "ital":
            return "Italic";
        case "GRAD":
            return "Grade";
        default:
            return tag;
    }
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

/** Collects unique OpenType layout feature tags from `GSUB` and `GPOS` FeatureList tables. */
function parseOpenTypeFeatures(gsub: Uint8Array | null, gpos: Uint8Array | null): string[] {
    const tags = new Set<string>();
    for (const table of [gsub, gpos]) {
        if (!table || table.byteLength < 10) continue;
        const v = new DataView(table.buffer, table.byteOffset, table.byteLength);
        const featureListOffset = v.getUint16(6, false);
        if (featureListOffset === 0 || featureListOffset + 2 > table.byteLength) continue;
        const count = v.getUint16(featureListOffset, false);
        for (let i = 0; i < Math.min(count, 512); i += 1) {
            const at = featureListOffset + 2 + i * 6;
            if (at + 6 > table.byteLength) break;
            const tag = readTag(table, at);
            if (/^[a-zA-Z0-9 ]{4}$/.test(tag)) tags.add(tag.trim());
        }
    }
    return [...tags].sort();
}

/** Parses `cmap` Unicode-to-glyph mapping (Format 12 > Format 4 > Format 6 > Format 0). */
export function parseCmap(bytes: Uint8Array | null): CmapTable {
    const empty: CmapTable = { glyphId: () => 0, codePoints: () => [] };
    if (!bytes || bytes.byteLength < 4) return empty;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const numSubtables = v.getUint16(2, false);
    if (4 + numSubtables * 8 > bytes.byteLength) return empty;

    let bestOffset = -1;
    let bestScore = -1;
    for (let i = 0; i < numSubtables; i += 1) {
        const at = 4 + i * 8;
        const platform = v.getUint16(at, false);
        const encoding = v.getUint16(at + 2, false);
        const offset = v.getUint32(at + 4, false);
        if (offset + 2 > bytes.byteLength) continue;
        const format = v.getUint16(offset, false);
        let score = 0;
        if ((platform === 3 && encoding === 10) || (platform === 0 && encoding === 4)) {
            score = format === 12 ? 100 : 70;
        } else if ((platform === 3 && encoding === 1) || (platform === 0 && encoding === 3)) {
            score = format === 4 ? 90 : format === 12 ? 95 : 50;
        } else if (platform === 3 && encoding === 0) {
            score = format === 4 ? 60 : 30; // Symbol fonts (e.g. Wingdings)
        } else if (platform === 0) {
            score = format === 4 ? 85 : format === 6 ? 40 : 20;
        } else if (platform === 1 && encoding === 0) {
            score = format === 0 || format === 6 ? 15 : 10;
        }
        if (score > bestScore) {
            bestScore = score;
            bestOffset = offset;
        }
    }
    if (bestOffset < 0) return empty;

    const format = v.getUint16(bestOffset, false);
    if (format === 12) return parseCmapFormat12(bytes, bestOffset);
    if (format === 4) return parseCmapFormat4(bytes, bestOffset);
    if (format === 6) return parseCmapFormat6(bytes, bestOffset);
    if (format === 0) return parseCmapFormat0(bytes, bestOffset);
    return empty;
}

function parseCmapFormat12(bytes: Uint8Array, offset: number): CmapTable {
    if (offset + 16 > bytes.byteLength) return { glyphId: () => 0, codePoints: () => [] };
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const numGroups = Math.min(v.getUint32(offset + 12, false), 65_536);
    const starts = new Uint32Array(numGroups);
    const ends = new Uint32Array(numGroups);
    const gids = new Uint32Array(numGroups);
    let actual = 0;
    for (let i = 0; i < numGroups; i += 1) {
        const at = offset + 16 + i * 12;
        if (at + 12 > bytes.byteLength) break;
        starts[actual] = v.getUint32(at, false);
        ends[actual] = v.getUint32(at + 4, false);
        gids[actual] = v.getUint32(at + 8, false);
        actual += 1;
    }

    let cachedPoints: number[] | null = null;
    return {
        glyphId(cp: number): number {
            let lo = 0;
            let hi = actual - 1;
            while (lo <= hi) {
                const mid = (lo + hi) >>> 1;
                if (cp < starts[mid]) hi = mid - 1;
                else if (cp > ends[mid]) lo = mid + 1;
                else return gids[mid] + (cp - starts[mid]);
            }
            return 0;
        },
        codePoints(): readonly number[] {
            if (cachedPoints) return cachedPoints;
            const out: number[] = [];
            for (let i = 0; i < actual && out.length < 65_536; i += 1) {
                const end = Math.min(ends[i], starts[i] + (65_536 - out.length));
                for (let cp = starts[i]; cp <= end; cp += 1) {
                    if (gids[i] + (cp - starts[i]) > 0) out.push(cp);
                }
            }
            cachedPoints = out;
            return out;
        },
    };
}

function parseCmapFormat4(bytes: Uint8Array, offset: number): CmapTable {
    if (offset + 14 > bytes.byteLength) return { glyphId: () => 0, codePoints: () => [] };
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const segCount = v.getUint16(offset + 6, false) >>> 1;
    const endPos = offset + 14;
    const startPos = endPos + segCount * 2 + 2;
    const deltaPos = startPos + segCount * 2;
    const rangePos = deltaPos + segCount * 2;
    if (rangePos + segCount * 2 > bytes.byteLength) return { glyphId: () => 0, codePoints: () => [] };

    const mapOne = (cp: number): number => {
        if (cp < 0 || cp > 0xffff) return 0;
        let lo = 0;
        let hi = segCount - 1;
        while (lo <= hi) {
            const mid = (lo + hi) >>> 1;
            const end = v.getUint16(endPos + mid * 2, false);
            if (cp > end) {
                lo = mid + 1;
                continue;
            }
            const start = v.getUint16(startPos + mid * 2, false);
            if (cp < start) {
                hi = mid - 1;
                continue;
            }
            const rangeOffset = v.getUint16(rangePos + mid * 2, false);
            const delta = v.getInt16(deltaPos + mid * 2, false);
            if (rangeOffset === 0) return (cp + delta) & 0xffff;
            const glyphIndexPos = rangePos + mid * 2 + rangeOffset + (cp - start) * 2;
            if (glyphIndexPos + 2 > bytes.byteLength) return 0;
            const gid = v.getUint16(glyphIndexPos, false);
            return gid === 0 ? 0 : (gid + delta) & 0xffff;
        }
        return 0;
    };

    let cachedPoints: number[] | null = null;
    return {
        glyphId: mapOne,
        codePoints(): readonly number[] {
            if (cachedPoints) return cachedPoints;
            const out: number[] = [];
            for (let i = 0; i < segCount; i += 1) {
                const start = v.getUint16(startPos + i * 2, false);
                const end = v.getUint16(endPos + i * 2, false);
                if (start === 0xffff && end === 0xffff) break;
                for (let cp = start; cp <= end && out.length < 65_536; cp += 1) {
                    if (mapOne(cp) > 0) out.push(cp);
                }
            }
            cachedPoints = out;
            return out;
        },
    };
}

function parseCmapFormat6(bytes: Uint8Array, offset: number): CmapTable {
    if (offset + 10 > bytes.byteLength) return { glyphId: () => 0, codePoints: () => [] };
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const firstCode = v.getUint16(offset + 6, false);
    const entryCount = v.getUint16(offset + 8, false);
    const mapOne = (cp: number): number => {
        const idx = cp - firstCode;
        if (idx < 0 || idx >= entryCount) return 0;
        const at = offset + 10 + idx * 2;
        return at + 2 <= bytes.byteLength ? v.getUint16(at, false) : 0;
    };
    return {
        glyphId: mapOne,
        codePoints() {
            const out: number[] = [];
            for (let i = 0; i < entryCount; i += 1) {
                if (mapOne(firstCode + i) > 0) out.push(firstCode + i);
            }
            return out;
        },
    };
}

function parseCmapFormat0(bytes: Uint8Array, offset: number): CmapTable {
    const mapOne = (cp: number): number =>
        cp >= 0 && cp < 256 && offset + 6 + cp < bytes.byteLength ? bytes[offset + 6 + cp] : 0;
    return {
        glyphId: mapOne,
        codePoints() {
            const out: number[] = [];
            for (let cp = 0; cp < 256; cp += 1) {
                if (mapOne(cp) > 0) out.push(cp);
            }
            return out;
        },
    };
}

/** Detects license category from `name` license fields first, then falls back to copyright and WOFF2 XML. */
export function classifyLicense(licenseText: string, licenseUrl: string, copyright: string, xml: string): LicenseKind {
    const primary = `${licenseText}\n${licenseUrl}\n${xml}`.toLowerCase();
    const fallback = copyright.toLowerCase();

    const detect = (text: string): LicenseKind | null => {
        if (!text.trim()) return null;
        if (/\b(?:ofl|open\s+font\s+license|sil\s+open)\b/.test(text)) return "ofl";
        if (/\bapache\s*(?:license|2\.0)\b|apache\.org\/licenses/.test(text)) return "apache";
        if (/\bubuntu\s+font\s+licen[cs]e\b/.test(text)) return "ubuntu";
        if (/\b(?:gpl|gnu\s+general\s+public|agpl|lgpl)\b/.test(text)) return "gpl";
        if (
            /\b(?:microsoft\s+supplied|all\s+rights\s+reserved|proprietary|commercial|eula|monotype|adobe|linotype|myfonts|fontshop)\b/.test(
                text,
            )
        ) {
            return "commercial";
        }
        if (/\bmit\s+license\b|opensource\.org\/licenses\/mit/.test(text)) return "mit";
        return null;
    };

    return detect(primary) ?? detect(fallback) ?? "unknown";
}

function classifyFontClass(
    isMonospace: boolean,
    panoseFamily: number,
    panoseSerif: number,
    panoseProportion: number,
    family: string,
    cmap: CmapTable,
): FontClass {
    if (isMonospace || panoseProportion === 9 || /\b(?:mono|code|console|consolas|courier|fixed|terminal)\b/i.test(family)) {
        return "mono";
    }
    if (panoseFamily === 3 || /\b(?:script|hand|cursive|brush|callig)\b/i.test(family)) return "script";
    if (panoseFamily === 5 || (cmap.glyphId(0x41) === 0 && cmap.glyphId(0x61) === 0 && cmap.glyphId(0x0627) === 0)) {
        return "symbol";
    }
    if (panoseFamily === 4 || /\b(?:display|poster|blackletter|stencil)\b/i.test(family)) return "display";
    if (panoseFamily === 2) {
        if (panoseSerif >= 11 && panoseSerif <= 13) return "sans";
        if (panoseSerif >= 2 && panoseSerif <= 10) return "serif";
    }
    if (/\b(?:serif|times|garamond|georgia|baskerville|cambria|palatino|merriweather|playfair)\b/i.test(family)) {
        return "serif";
    }
    if (/\b(?:sans|inter|roboto|segoe|arial|helvetica|calibri|fira|open\s*sans|alexandria|readex|bahnschrift)\b/i.test(family)) {
        return "sans";
    }
    return "other";
}

function analyzeScripts(cmap: CmapTable): ScriptCoverage[] {
    const out: ScriptCoverage[] = [];
    for (const probe of SCRIPT_PROBES) {
        let found = 0;
        for (const cp of probe.points) {
            if (cmap.glyphId(cp) > 0) found += 1;
        }
        const percent = Math.round((found / probe.points.length) * 100);
        if (percent >= 35) {
            out.push({ id: probe.id, label: probe.label, found, total: probe.points.length, percent });
        }
    }
    return out;
}

/** Extracts full metadata from an already-opened container (works with both fast metadata and full containers). */
export function extractMetadata(
    container: FontContainer,
    fallbackName: string,
): { meta: FontMetadata; head: HeadTable; hhea: HheaTable; cmap: CmapTable } {
    const head = parseHead(container.table("head"));
    const hhea = parseHhea(container.table("hhea"));
    const glyphCount = parseMaxpGlyphCount(container.table("maxp"));
    const names = parseNames(container.table("name"));
    const os2 = parseOs2(container.table("OS/2"));
    const post = parsePost(container.table("post"));
    const cmap = parseCmap(container.table("cmap"));
    const fvar = parseFvar(container.table("fvar"), names);
    const features = parseOpenTypeFeatures(container.table("GSUB"), container.table("GPOS"));

    const family = names.get(16) || names.get(1) || fallbackName;
    const subfamily = names.get(17) || names.get(2) || "Regular";
    const fullName = names.get(4) || `${family} ${subfamily}`.trim();
    const postScriptName = names.get(6) || "";
    const version = (names.get(5) || "").replace(/^Version\s+/i, "");
    const designer = names.get(9) || "";
    const foundry = names.get(8) || extractXmlAttr(container.woff2MetadataXml, "vendor", "name");
    const copyright = names.get(0) || extractXmlTag(container.woff2MetadataXml, "copyright");
    const licenseText = names.get(13) || extractXmlTag(container.woff2MetadataXml, "license");
    const licenseUrl = names.get(14) || extractXmlAttr(container.woff2MetadataXml, "license", "url");
    const licenseKind = classifyLicense(licenseText, licenseUrl, copyright, container.woff2MetadataXml);

    const isItalic = os2.isItalic || (head.macStyle & 2) !== 0 || Math.abs(post.italicAngle) >= 1 || /italic|oblique/i.test(subfamily);
    const isBold = os2.isBold || (head.macStyle & 1) !== 0 || os2.weight >= 650;
    const isMonospace = post.isFixedPitch || os2.panoseProportion === 9;
    const isVariable = fvar.axes.length > 0;
    const fontClass = classifyFontClass(isMonospace, os2.panoseFamily, os2.panoseSerif, os2.panoseProportion, family, cmap);
    const scripts = analyzeScripts(cmap);

    const metrics: FontMetrics = {
        unitsPerEm: head.unitsPerEm,
        ascender: os2.typoAscender && os2.typoAscender > 0 ? os2.typoAscender : hhea.ascender,
        descender: os2.typoDescender && os2.typoDescender < 0 ? os2.typoDescender : hhea.descender,
        lineGap: os2.typoLineGap ?? hhea.lineGap,
        xHeight: os2.xHeight,
        capHeight: os2.capHeight,
        xMin: head.xMin,
        yMin: head.yMin,
        xMax: head.xMax,
        yMax: head.yMax,
    };

    const meta: FontMetadata = {
        format: container.format,
        outlines: container.outlines,
        faceIndex: container.faceIndex,
        faceCount: container.faceCount,
        fileSize: container.fileSize,
        uncompressedSize: container.uncompressedSize,
        family,
        subfamily,
        fullName,
        postScriptName,
        version,
        designer,
        foundry,
        copyright,
        licenseText,
        licenseUrl,
        licenseKind,
        weight: os2.weight,
        widthClass: os2.widthClass,
        isItalic,
        isBold,
        isMonospace,
        isVariable,
        fontClass,
        glyphCount,
        metrics,
        axes: fvar.axes,
        instances: fvar.instances,
        features,
        scripts,
        tables: [...container.tables.keys()].sort(),
    };
    return { meta, head, hhea, cmap };
}

function extractXmlTag(xml: string, tag: string): string {
    if (!xml) return "";
    const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i").exec(xml);
    return match ? match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300) : "";
}

function extractXmlAttr(xml: string, tag: string, attr: string): string {
    if (!xml) return "";
    const match = new RegExp(`<${tag}[^>]*\\b${attr}="([^"]+)"`, "i").exec(xml);
    return match ? match[1].trim().slice(0, 160) : "";
}
