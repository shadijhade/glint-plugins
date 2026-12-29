// Standard TrueType `loca` + `glyf` outline extractor (simple contours with implicit midpoints + composite glyphs).

import type { PathOp } from "./types.ts";

/** Maximum recursive nesting depth for composite glyphs (prevents cycles in malformed fonts). */
const MAX_COMPOSITE_DEPTH = 8;

/** A single TrueType contour point before conversion to SVG quadratic Bézier commands. */
export interface ContourPoint {
    readonly x: number;
    readonly y: number;
    readonly onCurve: boolean;
}

export interface RawOutline {
    readonly xMin: number;
    readonly yMin: number;
    readonly xMax: number;
    readonly yMax: number;
    readonly ops: readonly PathOp[];
}

/** Converts TrueType contours (quadratic curves with implicit on-curve midpoints) into SVG PathOps. */
export function contoursToPathOps(contours: readonly (readonly ContourPoint[])[]): PathOp[] {
    const ops: PathOp[] = [];
    for (const contour of contours) {
        const len = contour.length;
        if (len === 0) continue;

        // Find the starting on-curve point (or synthesize the midpoint between the last and first off-curve points).
        let startX: number;
        let startY: number;
        let startIdx: number;

        if (contour[0].onCurve) {
            startX = contour[0].x;
            startY = contour[0].y;
            startIdx = 1;
        } else if (contour[len - 1].onCurve) {
            startX = contour[len - 1].x;
            startY = contour[len - 1].y;
            startIdx = 0;
        } else {
            startX = (contour[len - 1].x + contour[0].x) / 2;
            startY = (contour[len - 1].y + contour[0].y) / 2;
            startIdx = 0;
        }

        ops.push({ op: "M", x: startX, y: startY });

        let i = 0;
        const count = contour[0].onCurve ? len - 1 : contour[len - 1].onCurve ? len - 1 : len;
        while (i < count) {
            const curr = contour[(startIdx + i) % len];
            if (curr.onCurve) {
                ops.push({ op: "L", x: curr.x, y: curr.y });
                i += 1;
            } else {
                const next = i + 1 < count ? contour[(startIdx + i + 1) % len] : null;
                if (next && next.onCurve) {
                    ops.push({ op: "Q", cx: curr.x, cy: curr.y, x: next.x, y: next.y });
                    i += 2;
                } else if (next && !next.onCurve) {
                    const mx = (curr.x + next.x) / 2;
                    const my = (curr.y + next.y) / 2;
                    ops.push({ op: "Q", cx: curr.x, cy: curr.y, x: mx, y: my });
                    i += 1;
                } else {
                    ops.push({ op: "Q", cx: curr.x, cy: curr.y, x: startX, y: startY });
                    i += 1;
                }
            }
        }
        ops.push({ op: "Z" });
    }
    return ops;
}

/** Transforms a list of PathOps by a 2D affine matrix `[a, b, c, d, dx, dy]`. */
export function transformPathOps(
    ops: readonly PathOp[],
    a: number,
    b: number,
    c: number,
    d: number,
    dx: number,
    dy: number,
): PathOp[] {
    const tx = (x: number, y: number) => a * x + c * y + dx;
    const ty = (x: number, y: number) => b * x + d * y + dy;
    return ops.map((cmd): PathOp => {
        switch (cmd.op) {
            case "M":
                return { op: "M", x: tx(cmd.x, cmd.y), y: ty(cmd.x, cmd.y) };
            case "L":
                return { op: "L", x: tx(cmd.x, cmd.y), y: ty(cmd.x, cmd.y) };
            case "Q":
                return {
                    op: "Q",
                    cx: tx(cmd.cx, cmd.cy),
                    cy: ty(cmd.cx, cmd.cy),
                    x: tx(cmd.x, cmd.y),
                    y: ty(cmd.x, cmd.y),
                };
            case "C":
                return {
                    op: "C",
                    c1x: tx(cmd.c1x, cmd.c1y),
                    c1y: ty(cmd.c1x, cmd.c1y),
                    c2x: tx(cmd.c2x, cmd.c2y),
                    c2y: ty(cmd.c2x, cmd.c2y),
                    x: tx(cmd.x, cmd.y),
                    y: ty(cmd.x, cmd.y),
                };
            case "Z":
                return cmd;
        }
    });
}

/** Computes bounding box across a list of PathOps. */
export function boundsOfOps(ops: readonly PathOp[]): { xMin: number; yMin: number; xMax: number; yMax: number } {
    let xMin = Infinity;
    let yMin = Infinity;
    let xMax = -Infinity;
    let yMax = -Infinity;
    const include = (x: number, y: number) => {
        if (x < xMin) xMin = x;
        if (y < yMin) yMin = y;
        if (x > xMax) xMax = x;
        if (y > yMax) yMax = y;
    };
    for (const cmd of ops) {
        if (cmd.op === "M" || cmd.op === "L") include(cmd.x, cmd.y);
        else if (cmd.op === "Q") {
            include(cmd.cx, cmd.cy);
            include(cmd.x, cmd.y);
        } else if (cmd.op === "C") {
            include(cmd.c1x, cmd.c1y);
            include(cmd.c2x, cmd.c2y);
            include(cmd.x, cmd.y);
        }
    }
    if (!Number.isFinite(xMin)) return { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
    return { xMin, yMin, xMax, yMax };
}

/** Creates an on-demand TrueType glyph reader from `glyf` and `loca` table bytes. */
export function createTrueTypeReader(
    glyf: Uint8Array | null,
    loca: Uint8Array | null,
    indexToLocFormat: number,
    numGlyphs: number,
): (gid: number) => RawOutline | null {
    if (!glyf || !loca || numGlyphs === 0) return () => null;
    const glyfBytes = glyf;
    const locaBytes = loca;
    const locaView = new DataView(locaBytes.buffer, locaBytes.byteOffset, locaBytes.byteLength);
    const glyfView = new DataView(glyfBytes.buffer, glyfBytes.byteOffset, glyfBytes.byteLength);
    const isLong = indexToLocFormat === 1;

    function glyphRange(gid: number): [number, number] | null {
        if (gid < 0 || gid >= numGlyphs) return null;
        if (isLong) {
            if ((gid + 2) * 4 > locaBytes.byteLength) return null;
            return [locaView.getUint32(gid * 4, false), locaView.getUint32((gid + 1) * 4, false)];
        }
        if ((gid + 2) * 2 > locaBytes.byteLength) return null;
        return [locaView.getUint16(gid * 2, false) * 2, locaView.getUint16((gid + 1) * 2, false) * 2];
    }

    function readGlyph(gid: number, depth: number): RawOutline | null {
        if (depth > MAX_COMPOSITE_DEPTH) return null;
        const range = glyphRange(gid);
        if (!range) return null;
        const [start, end] = range;
        if (end <= start || start + 10 > glyfBytes.byteLength || end > glyfBytes.byteLength) return null;

        const numberOfContours = glyfView.getInt16(start, false);
        const xMin = glyfView.getInt16(start + 2, false);
        const yMin = glyfView.getInt16(start + 4, false);
        const xMax = glyfView.getInt16(start + 6, false);
        const yMax = glyfView.getInt16(start + 8, false);

        if (numberOfContours >= 0) {
            const ops = readSimple(glyfBytes, glyfView, start + 10, end, numberOfContours);
            return ops ? { xMin, yMin, xMax, yMax, ops } : null;
        }
        const ops = readComposite(glyfBytes, glyfView, start + 10, end, (childGid) => readGlyph(childGid, depth + 1));
        return ops.length > 0 ? { xMin, yMin, xMax, yMax, ops } : null;
    }

    return (gid) => readGlyph(gid, 0);
}

function readSimple(
    glyf: Uint8Array,
    view: DataView,
    offset: number,
    end: number,
    numberOfContours: number,
): PathOp[] | null {
    if (numberOfContours === 0) return [];
    let pos = offset;
    if (pos + numberOfContours * 2 + 2 > end) return null;

    const endPts: number[] = [];
    for (let i = 0; i < numberOfContours; i += 1) {
        endPts.push(view.getUint16(pos, false));
        pos += 2;
    }
    const totalPoints = endPts[numberOfContours - 1] + 1;
    if (totalPoints <= 0 || totalPoints > 20_000) return null;

    const instructionLength = view.getUint16(pos, false);
    pos += 2 + instructionLength;
    if (pos > end) return null;

    const flags = new Uint8Array(totalPoints);
    let fIdx = 0;
    while (fIdx < totalPoints && pos < end) {
        const flag = glyf[pos];
        pos += 1;
        flags[fIdx] = flag;
        fIdx += 1;
        if ((flag & 0x08) !== 0 && pos < end) {
            const repeat = glyf[pos];
            pos += 1;
            for (let r = 0; r < repeat && fIdx < totalPoints; r += 1) {
                flags[fIdx] = flag;
                fIdx += 1;
            }
        }
    }
    if (fIdx < totalPoints) return null;

    const xs = new Int32Array(totalPoints);
    let x = 0;
    for (let i = 0; i < totalPoints; i += 1) {
        const flag = flags[i];
        if ((flag & 0x02) !== 0) {
            if (pos >= end) return null;
            const dx = glyf[pos];
            pos += 1;
            x += (flag & 0x10) !== 0 ? dx : -dx;
        } else if ((flag & 0x10) === 0) {
            if (pos + 2 > end) return null;
            x += view.getInt16(pos, false);
            pos += 2;
        }
        xs[i] = x;
    }

    const ys = new Int32Array(totalPoints);
    let y = 0;
    for (let i = 0; i < totalPoints; i += 1) {
        const flag = flags[i];
        if ((flag & 0x04) !== 0) {
            if (pos >= end) return null;
            const dy = glyf[pos];
            pos += 1;
            y += (flag & 0x20) !== 0 ? dy : -dy;
        } else if ((flag & 0x20) === 0) {
            if (pos + 2 > end) return null;
            y += view.getInt16(pos, false);
            pos += 2;
        }
        ys[i] = y;
    }

    const contours: ContourPoint[][] = [];
    let ptStart = 0;
    for (const ptEnd of endPts) {
        const contour: ContourPoint[] = [];
        for (let i = ptStart; i <= ptEnd && i < totalPoints; i += 1) {
            contour.push({ x: xs[i], y: ys[i], onCurve: (flags[i] & 0x01) !== 0 });
        }
        contours.push(contour);
        ptStart = ptEnd + 1;
    }
    return contoursToPathOps(contours);
}

/** Reads TrueType composite glyph component references (shared by raw `glyf` and WOFF2 composite stream). */
export function readComposite(
    bytes: Uint8Array,
    view: DataView,
    start: number,
    end: number,
    loadChild: (gid: number) => RawOutline | null,
): PathOp[] {
    const out: PathOp[] = [];
    let pos = start;
    let more = true;
    let guard = 0;

    while (more && pos + 4 <= end && guard < 128) {
        guard += 1;
        const flags = view.getUint16(pos, false);
        const childGid = view.getUint16(pos + 2, false);
        pos += 4;

        const argsAreWords = (flags & 0x0001) !== 0;
        const argsAreXy = (flags & 0x0002) !== 0;
        const hasScale = (flags & 0x0008) !== 0;
        more = (flags & 0x0020) !== 0;
        const hasXyScale = (flags & 0x0040) !== 0;
        const hasTwoByTwo = (flags & 0x0080) !== 0;

        let dx = 0;
        let dy = 0;
        if (argsAreWords) {
            if (pos + 4 > end) break;
            if (argsAreXy) {
                dx = view.getInt16(pos, false);
                dy = view.getInt16(pos + 2, false);
            }
            pos += 4;
        } else {
            if (pos + 2 > end) break;
            if (argsAreXy) {
                dx = view.getInt8(pos);
                dy = view.getInt8(pos + 1);
            }
            pos += 2;
        }

        let a = 1;
        let b = 0;
        let c = 0;
        let d = 1;
        if (hasScale) {
            if (pos + 2 > end) break;
            a = d = view.getInt16(pos, false) / 16384;
            pos += 2;
        } else if (hasXyScale) {
            if (pos + 4 > end) break;
            a = view.getInt16(pos, false) / 16384;
            d = view.getInt16(pos + 2, false) / 16384;
            pos += 4;
        } else if (hasTwoByTwo) {
            if (pos + 8 > end) break;
            a = view.getInt16(pos, false) / 16384;
            b = view.getInt16(pos + 2, false) / 16384;
            c = view.getInt16(pos + 4, false) / 16384;
            d = view.getInt16(pos + 6, false) / 16384;
            pos += 8;
        }

        const child = loadChild(childGid);
        if (child && child.ops.length > 0) {
            out.push(...transformPathOps(child.ops, a, b, c, d, dx, dy));
        }
    }
    return out;
}
