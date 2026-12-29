// W3C WOFF 2.0 transformed `glyf` stream decoder (§5.1–§5.2) — reconstructs TrueType outlines directly from WOFF2 streams.

import {
    boundsOfOps,
    type ContourPoint,
    contoursToPathOps,
    type RawOutline,
    readComposite,
} from "./glyf.ts";

const MAX_COMPOSITE_DEPTH = 8;

interface StreamCursor {
    readonly bytes: Uint8Array;
    readonly view: DataView;
    pos: number;
    readonly end: number;
}

function cursor(bytes: Uint8Array, start: number, length: number): StreamCursor {
    const end = Math.min(bytes.byteLength, start + length);
    return { bytes, view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pos: start, end };
}

/** W3C WOFF2 §5.1 — 255UInt16 variable-length unsigned 16-bit integer. */
function read255UShort(c: StreamCursor): number {
    if (c.pos >= c.end) return 0;
    const code = c.bytes[c.pos];
    c.pos += 1;
    if (code === 253) {
        if (c.pos + 2 > c.end) return 0;
        const val = c.view.getUint16(c.pos, false);
        c.pos += 2;
        return val;
    }
    if (code === 255) {
        if (c.pos >= c.end) return 0;
        const val = c.bytes[c.pos] + 253;
        c.pos += 1;
        return val;
    }
    if (code === 254) {
        if (c.pos >= c.end) return 0;
        const val = c.bytes[c.pos] + 506;
        c.pos += 1;
        return val;
    }
    return code;
}

/**
 * Decodes one WOFF2 triplet-encoded coordinate delta (W3C WOFF2 §5.2 Table 2).
 * Flag bit 7 = 0 means on-curve, 1 means off-curve. Lower 7 bits (0..127) select the encoding band.
 */
function readTriplet(flag: number, glyphStream: StreamCursor): { dx: number; dy: number; onCurve: boolean } {
    const onCurve = (flag & 0x80) === 0;
    const idx = flag & 0x7f;

    const readByte = () => {
        if (glyphStream.pos >= glyphStream.end) return 0;
        const b = glyphStream.bytes[glyphStream.pos];
        glyphStream.pos += 1;
        return b;
    };

    const withSign = (val: number, positive: boolean) => (positive ? val : -val);

    if (idx < 10) {
        // dx = 0, dy in 1 byte + band offset (0, 256, 512, 768, 1024)
        const b = readByte();
        const mag = ((idx & 14) << 7) + b;
        return { dx: 0, dy: withSign(mag, (idx & 1) !== 0), onCurve };
    }
    if (idx < 20) {
        // dy = 0, dx in 1 byte + band offset
        const b = readByte();
        const rel = idx - 10;
        const mag = ((rel & 14) << 7) + b;
        return { dx: withSign(mag, (rel & 1) !== 0), dy: 0, onCurve };
    }
    if (idx < 84) {
        // Both dx and dy packed into 1 byte (4 bits each)
        const b = readByte();
        const rel = idx - 20;
        const dxBase = 1 + ((rel >> 4) << 4);
        const dyBase = 1 + (((rel >> 2) & 3) << 4);
        const dx = withSign(dxBase + (b >> 4), (rel & 1) !== 0);
        const dy = withSign(dyBase + (b & 0x0f), (rel & 2) !== 0);
        return { dx, dy, onCurve };
    }
    if (idx < 120) {
        // 2 bytes: 1 byte for dx + 1 byte for dy, with 3×3 band offsets (1, 257, 513)
        const b0 = readByte();
        const b1 = readByte();
        const rel = idx - 84;
        const band = rel >> 2; // 0..8
        const dxBand = Math.floor(band / 3);
        const dyBand = band % 3;
        const dx = withSign(1 + dxBand * 256 + b0, (rel & 1) !== 0);
        const dy = withSign(1 + dyBand * 256 + b1, (rel & 2) !== 0);
        return { dx, dy, onCurve };
    }
    if (idx < 124) {
        // 3 bytes: 12 bits for dx, 12 bits for dy
        const b0 = readByte();
        const b1 = readByte();
        const b2 = readByte();
        const rel = idx - 120;
        const dxMag = (b0 << 4) | (b1 >> 4);
        const dyMag = ((b1 & 0x0f) << 8) | b2;
        return { dx: withSign(dxMag, (rel & 1) !== 0), dy: withSign(dyMag, (rel & 2) !== 0), onCurve };
    }
    // 124..127 -> 4 bytes: 16 bits for dx, 16 bits for dy
    const b0 = readByte();
    const b1 = readByte();
    const b2 = readByte();
    const b3 = readByte();
    const rel = idx - 124;
    const dxMag = (b0 << 8) | b1;
    const dyMag = (b2 << 8) | b3;
    return { dx: withSign(dxMag, (rel & 1) !== 0), dy: withSign(dyMag, (rel & 2) !== 0), onCurve };
}

/** Skips one composite glyph entry in the WOFF2 composite stream, returning its byte slice `[start, end]`. */
function advanceComposite(c: StreamCursor): [number, number] {
    const start = c.pos;
    let more = true;
    let guard = 0;
    while (more && c.pos + 4 <= c.end && guard < 128) {
        guard += 1;
        const flags = c.view.getUint16(c.pos, false);
        c.pos += 4; // flags + glyphIndex
        c.pos += (flags & 0x0001) !== 0 ? 4 : 2; // args
        if ((flags & 0x0008) !== 0) c.pos += 2;
        else if ((flags & 0x0040) !== 0) c.pos += 4;
        else if ((flags & 0x0080) !== 0) c.pos += 8;
        more = (flags & 0x0020) !== 0;
    }
    return [start, Math.min(c.pos, c.end)];
}

/**
 * Decodes all glyph outlines from a WOFF 2.0 transformed `glyf` table into an indexed lookup function.
 */
export function createWoff2GlyfReader(glyf: Uint8Array | null): (gid: number) => RawOutline | null {
    if (!glyf || glyf.byteLength < 36) return () => null;
    const view = new DataView(glyf.buffer, glyf.byteOffset, glyf.byteLength);

    // WOFF2 Transformed glyf Header (36 bytes):
    // 0: reserved (u16), 2: optionFlags (u16), 4: numGlyphs (u16), 6: indexFormat (u16),
    // 8..35: seven u32 stream lengths: nContour, nPoints, flag, glyph, composite, bbox, instruction
    const optionFlags = view.getUint16(2, false);
    const numGlyphs = view.getUint16(4, false);
    if (numGlyphs === 0 || numGlyphs > 65_535) return () => null;

    const nContourSize = view.getUint32(8, false);
    const nPointsSize = view.getUint32(12, false);
    const flagSize = view.getUint32(16, false);
    const glyphSize = view.getUint32(20, false);
    const compositeSize = view.getUint32(24, false);
    const bboxSize = view.getUint32(28, false);
    const instructionSize = view.getUint32(32, false);

    let at = 36;
    const nContourStream = cursor(glyf, at, nContourSize);
    at += nContourSize;
    const nPointsStream = cursor(glyf, at, nPointsSize);
    at += nPointsSize;
    const flagStream = cursor(glyf, at, flagSize);
    at += flagSize;
    const glyphStream = cursor(glyf, at, glyphSize);
    at += glyphSize;
    const compositeStream = cursor(glyf, at, compositeSize);
    at += compositeSize;
    const bboxStream = cursor(glyf, at, bboxSize);
    at += bboxSize;
    // Skip instructions + optional overlap bitmap (if optionFlags & 1).
    at += instructionSize;
    void optionFlags;
    if (at > glyf.byteLength + 16) return () => null;

    // Pre-decode all simple glyph outlines and composite slices sequentially (required by WOFF2 stream layout).
    const simpleOutlines: (RawOutline | null)[] = new Array(numGlyphs).fill(null);
    const compositeRanges: ([number, number] | null)[] = new Array(numGlyphs).fill(null);

    const bboxBitmapBytes = ((numGlyphs + 31) >> 5) * 4;
    let bboxAt = bboxStream.pos + bboxBitmapBytes;

    for (let gid = 0; gid < numGlyphs; gid += 1) {
        if (nContourStream.pos + 2 > nContourStream.end) break;
        const nContours = nContourStream.view.getInt16(nContourStream.pos, false);
        nContourStream.pos += 2;

        const hasExplicitBbox =
            bboxStream.pos + (gid >> 3) < bboxStream.end &&
            (bboxStream.bytes[bboxStream.pos + (gid >> 3)] & (0x80 >> (gid & 7))) !== 0;

        let explicitBox: { xMin: number; yMin: number; xMax: number; yMax: number } | null = null;
        if (hasExplicitBbox && bboxAt + 8 <= bboxStream.end) {
            explicitBox = {
                xMin: bboxStream.view.getInt16(bboxAt, false),
                yMin: bboxStream.view.getInt16(bboxAt + 2, false),
                xMax: bboxStream.view.getInt16(bboxAt + 4, false),
                yMax: bboxStream.view.getInt16(bboxAt + 6, false),
            };
            bboxAt += 8;
        }

        if (nContours === 0) {
            continue;
        }

        if (nContours === -1) {
            // Composite glyph: record slice in compositeStream; resolve lazily on demand.
            compositeRanges[gid] = advanceComposite(compositeStream);
            // If composite has instructions (bit 8 in any component flags), WOFF2 puts 255UInt16 length in glyphStream.
            const [cStart, cEnd] = compositeRanges[gid]!;
            if (compositeHasInstructions(compositeStream.bytes, compositeStream.view, cStart, cEnd)) {
                read255UShort(glyphStream);
            }
            if (explicitBox) {
                simpleOutlines[gid] = { ...explicitBox, ops: [] };
            }
            continue;
        }

        if (nContours < 0) continue;

        // Simple glyph: read contour point counts from nPointsStream, flags + triplets from flag/glyph streams.
        const counts: number[] = [];
        let totalPoints = 0;
        for (let c = 0; c < nContours; c += 1) {
            const count = read255UShort(nPointsStream);
            counts.push(count);
            totalPoints += count;
        }
        if (totalPoints <= 0 || totalPoints > 20_000) continue;

        const contours: ContourPoint[][] = [];
        let x = 0;
        let y = 0;
        for (const count of counts) {
            const contour: ContourPoint[] = [];
            for (let p = 0; p < count; p += 1) {
                const flag = flagStream.pos < flagStream.end ? flagStream.bytes[flagStream.pos++] : 0;
                const { dx, dy, onCurve } = readTriplet(flag, glyphStream);
                x += dx;
                y += dy;
                contour.push({ x, y, onCurve });
            }
            contours.push(contour);
        }
        // Advance past instruction length (stored in glyphStream as 255UInt16).
        read255UShort(glyphStream);

        const ops = contoursToPathOps(contours);
        const box = explicitBox ?? boundsOfOps(ops);
        simpleOutlines[gid] = { ...box, ops };
    }

    const resolved = new Map<number, RawOutline | null>();
    function getGlyph(gid: number, depth: number): RawOutline | null {
        if (gid < 0 || gid >= numGlyphs || depth > MAX_COMPOSITE_DEPTH) return null;
        if (resolved.has(gid)) return resolved.get(gid) ?? null;

        const compRange = compositeRanges[gid];
        if (!compRange) {
            const simple = simpleOutlines[gid];
            resolved.set(gid, simple);
            return simple;
        }

        const [cStart, cEnd] = compRange;
        const ops = readComposite(compositeStream.bytes, compositeStream.view, cStart, cEnd, (child) =>
            getGlyph(child, depth + 1),
        );
        if (ops.length === 0) {
            resolved.set(gid, null);
            return null;
        }
        const existingBox = simpleOutlines[gid];
        const box = existingBox ?? boundsOfOps(ops);
        const result: RawOutline = { xMin: box.xMin, yMin: box.yMin, xMax: box.xMax, yMax: box.yMax, ops };
        resolved.set(gid, result);
        return result;
    }

    return (gid) => getGlyph(gid, 0);
}

function compositeHasInstructions(bytes: Uint8Array, view: DataView, start: number, end: number): boolean {
    let pos = start;
    let more = true;
    let guard = 0;
    while (more && pos + 4 <= end && guard < 128) {
        guard += 1;
        const flags = view.getUint16(pos, false);
        if ((flags & 0x0100) !== 0) return true;
        pos += 4;
        pos += (flags & 0x0001) !== 0 ? 4 : 2;
        if ((flags & 0x0008) !== 0) pos += 2;
        else if ((flags & 0x0040) !== 0) pos += 4;
        else if ((flags & 0x0080) !== 0) pos += 8;
        more = (flags & 0x0020) !== 0;
    }
    return false;
}
