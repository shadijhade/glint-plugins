// OpenType CFF v1 + Type 2 Charstring outline extractor (cubic Béziers for .otf, .otc, and CFF .woff/.woff2 fonts).

import { boundsOfOps, type RawOutline } from "./glyf.ts";
import type { PathOp } from "./types.ts";

interface CffIndex {
    readonly items: readonly Uint8Array[];
    readonly next: number;
}

/** Reads a CFF INDEX structure (count, offSize, offsets[], data[]). */
function readIndex(bytes: Uint8Array, start: number): CffIndex {
    if (start + 2 > bytes.byteLength) return { items: [], next: bytes.byteLength };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint16(start, false);
    if (count === 0) return { items: [], next: start + 2 };
    if (start + 3 > bytes.byteLength) return { items: [], next: bytes.byteLength };
    const offSize = bytes[start + 2];
    if (offSize < 1 || offSize > 4) return { items: [], next: bytes.byteLength };

    const offsetsStart = start + 3;
    const dataStart = offsetsStart + (count + 1) * offSize - 1;
    if (dataStart > bytes.byteLength) return { items: [], next: bytes.byteLength };

    const readOff = (i: number) => {
        let val = 0;
        const at = offsetsStart + i * offSize;
        for (let k = 0; k < offSize; k += 1) val = val * 256 + bytes[at + k];
        return val;
    };

    const items: Uint8Array[] = [];
    for (let i = 0; i < count; i += 1) {
        const from = dataStart + readOff(i);
        const to = dataStart + readOff(i + 1);
        if (from <= to && to <= bytes.byteLength) {
            items.push(bytes.subarray(from, to));
        } else {
            items.push(new Uint8Array(0));
        }
    }
    const end = Math.min(bytes.byteLength, dataStart + readOff(count));
    return { items, next: end };
}

/** Parses a CFF DICT key -> operand[] map. */
function parseDict(bytes: Uint8Array): Map<number, number[]> {
    const dict = new Map<number, number[]>();
    const stack: number[] = [];
    let pos = 0;

    while (pos < bytes.byteLength) {
        const b0 = bytes[pos];
        pos += 1;

        if (b0 <= 21) {
            let op = b0;
            if (b0 === 12 && pos < bytes.byteLength) {
                op = 0x0c00 | bytes[pos];
                pos += 1;
            }
            dict.set(op, stack.splice(0));
        } else if (b0 === 28 && pos + 2 <= bytes.byteLength) {
            const val = (bytes[pos] << 8) | bytes[pos + 1];
            stack.push(val >= 0x8000 ? val - 0x10000 : val);
            pos += 2;
        } else if (b0 === 29 && pos + 4 <= bytes.byteLength) {
            const v = new DataView(bytes.buffer, bytes.byteOffset + pos, 4);
            stack.push(v.getInt32(0, false));
            pos += 4;
        } else if (b0 === 30) {
            const parsed = readReal(bytes, pos);
            stack.push(parsed.value);
            pos = parsed.next;
        } else if (b0 >= 32 && b0 <= 246) {
            stack.push(b0 - 139);
        } else if (b0 >= 247 && b0 <= 250 && pos < bytes.byteLength) {
            stack.push((b0 - 247) * 256 + bytes[pos] + 108);
            pos += 1;
        } else if (b0 >= 251 && b0 <= 254 && pos < bytes.byteLength) {
            stack.push(-(b0 - 251) * 256 - bytes[pos] - 108);
            pos += 1;
        }
    }
    return dict;
}

const NIBBLE_CHARS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "E", "E-", "", "-", ""];

function readReal(bytes: Uint8Array, start: number): { value: number; next: number } {
    let pos = start;
    let text = "";
    while (pos < bytes.byteLength) {
        const b = bytes[pos];
        pos += 1;
        const hi = b >> 4;
        const lo = b & 0x0f;
        if (hi === 0x0f) break;
        text += NIBBLE_CHARS[hi];
        if (lo === 0x0f) break;
        text += NIBBLE_CHARS[lo];
    }
    return { value: Number(text) || 0, next: pos };
}

/** Parses FDSelect table for CID-keyed CFF fonts (maps glyph ID -> FDArray index). */
function parseFdSelect(bytes: Uint8Array, offset: number, numGlyphs: number): (gid: number) => number {
    if (offset <= 0 || offset >= bytes.byteLength) return () => 0;
    const format = bytes[offset];
    if (format === 0) {
        return (gid) => (offset + 1 + gid < bytes.byteLength ? bytes[offset + 1 + gid] : 0);
    }
    if (format === 3 && offset + 3 <= bytes.byteLength) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const nRanges = view.getUint16(offset + 1, false);
        const ranges: { first: number; fd: number }[] = [];
        for (let i = 0; i < nRanges; i += 1) {
            const at = offset + 3 + i * 3;
            if (at + 3 > bytes.byteLength) break;
            ranges.push({ first: view.getUint16(at, false), fd: bytes[at + 2] });
        }
        return (gid) => {
            if (gid < 0 || gid >= numGlyphs || ranges.length === 0) return 0;
            let lo = 0;
            let hi = ranges.length - 1;
            while (lo <= hi) {
                const mid = (lo + hi) >>> 1;
                const nextFirst = mid + 1 < ranges.length ? ranges[mid + 1].first : numGlyphs;
                if (gid < ranges[mid].first) hi = mid - 1;
                else if (gid >= nextFirst) lo = mid + 1;
                else return ranges[mid].fd;
            }
            return 0;
        };
    }
    return () => 0;
}

function subrBias(count: number): number {
    if (count < 1240) return 107;
    if (count < 33_900) return 1131;
    return 32_768;
}

/** Creates an on-demand OpenType `CFF ` v1 outline reader. */
export function createCffReader(cff: Uint8Array | null): (gid: number) => RawOutline | null {
    if (!cff || cff.byteLength < 4 || cff[0] !== 1) return () => null;
    const hdrSize = cff[2];
    if (hdrSize < 4 || hdrSize >= cff.byteLength) return () => null;

    const nameIdx = readIndex(cff, hdrSize);
    const topDictIdx = readIndex(cff, nameIdx.next);
    const stringIdx = readIndex(cff, topDictIdx.next);
    const globalSubrs = readIndex(cff, stringIdx.next).items;
    if (topDictIdx.items.length === 0) return () => null;

    const topDict = parseDict(topDictIdx.items[0]);
    const charStringsOff = topDict.get(17)?.[0];
    if (!charStringsOff || charStringsOff >= cff.byteLength) return () => null;

    const charStrings = readIndex(cff, charStringsOff).items;
    const numGlyphs = charStrings.length;

    const loadLocalSubrs = (privateOp: number[] | undefined): readonly Uint8Array[] => {
        if (!privateOp || privateOp.length < 2) return [];
        const [size, off] = privateOp;
        if (size <= 0 || off <= 0 || off + size > cff.byteLength) return [];
        const priv = parseDict(cff.subarray(off, off + size));
        const subrRel = priv.get(19)?.[0];
        if (!subrRel || off + subrRel >= cff.byteLength) return [];
        return readIndex(cff, off + subrRel).items;
    };

    // Standard single-FD Private DICT or CID-keyed FDArray + FDSelect.
    let fdLocalSubrs: (readonly Uint8Array[])[] = [loadLocalSubrs(topDict.get(18))];
    let selectFd: (gid: number) => number = () => 0;

    const fdArrayOff = topDict.get(0x0c24)?.[0];
    const fdSelectOff = topDict.get(0x0c25)?.[0];
    if (fdArrayOff && fdSelectOff && fdArrayOff < cff.byteLength) {
        const fdIdx = readIndex(cff, fdArrayOff);
        fdLocalSubrs = fdIdx.items.map((item) => loadLocalSubrs(parseDict(item).get(18)));
        selectFd = parseFdSelect(cff, fdSelectOff, numGlyphs);
    }

    return (gid: number): RawOutline | null => {
        if (gid < 0 || gid >= numGlyphs) return null;
        const localSubrs = fdLocalSubrs[selectFd(gid)] ?? [];
        const ops = runType2Charstring(charStrings[gid], globalSubrs, localSubrs);
        if (ops.length === 0) return null;
        const box = boundsOfOps(ops);
        return { ...box, ops };
    };
}

/** Executes a Type 2 Charstring program to emit cubic Bézier SVG PathOps. */
function runType2Charstring(
    program: Uint8Array,
    globalSubrs: readonly Uint8Array[],
    localSubrs: readonly Uint8Array[],
): PathOp[] {
    const ops: PathOp[] = [];
    const stack: number[] = [];
    const globalBias = subrBias(globalSubrs.length);
    const localBias = subrBias(localSubrs.length);

    let x = 0;
    let y = 0;
    let isOpen = false;
    let hasWidth = false;
    let nStems = 0;
    let steps = 0;

    const closePath = () => {
        if (isOpen) {
            ops.push({ op: "Z" });
            isOpen = false;
        }
    };

    const moveTo = (nx: number, ny: number) => {
        closePath();
        x = nx;
        y = ny;
        ops.push({ op: "M", x, y });
        isOpen = true;
    };

    const lineTo = (nx: number, ny: number) => {
        x = nx;
        y = ny;
        ops.push({ op: "L", x, y });
    };

    const curveTo = (dx1: number, dy1: number, dx2: number, dy2: number, dx3: number, dy3: number) => {
        const c1x = x + dx1;
        const c1y = y + dy1;
        const c2x = c1x + dx2;
        const c2y = c1y + dy2;
        x = c2x + dx3;
        y = c2y + dy3;
        ops.push({ op: "C", c1x, c1y, c2x, c2y, x, y });
    };

    const checkWidth = (evenArg: boolean) => {
        if (!hasWidth) {
            const hasExtra = evenArg ? stack.length % 2 === 1 : stack.length % 2 === 0;
            if (hasExtra && stack.length > 0) stack.shift();
            hasWidth = true;
        }
    };

    function exec(code: Uint8Array, depth: number): boolean {
        if (depth > 16) return false;
        let pos = 0;

        while (pos < code.byteLength && steps < 20_000) {
            steps += 1;
            const b0 = code[pos];
            pos += 1;

            if (b0 >= 32 && b0 <= 246) {
                stack.push(b0 - 139);
            } else if (b0 >= 247 && b0 <= 250 && pos < code.byteLength) {
                stack.push((b0 - 247) * 256 + code[pos] + 108);
                pos += 1;
            } else if (b0 >= 251 && b0 <= 254 && pos < code.byteLength) {
                stack.push(-(b0 - 251) * 256 - code[pos] - 108);
                pos += 1;
            } else if (b0 === 28 && pos + 2 <= code.byteLength) {
                const v = (code[pos] << 8) | code[pos + 1];
                stack.push(v >= 0x8000 ? v - 0x10000 : v);
                pos += 2;
            } else if (b0 === 255 && pos + 4 <= code.byteLength) {
                const v = new DataView(code.buffer, code.byteOffset + pos, 4);
                stack.push(v.getInt32(0, false) / 65536);
                pos += 4;
            } else if (b0 === 1 || b0 === 3 || b0 === 18 || b0 === 23) {
                // hstem, vstem, hstemhm, vstemhm
                checkWidth(true);
                nStems += stack.length >> 1;
                stack.length = 0;
            } else if (b0 === 19 || b0 === 20) {
                // hintmask, cntrmask
                checkWidth(true);
                nStems += stack.length >> 1;
                stack.length = 0;
                pos += (nStems + 7) >> 3;
            } else if (b0 === 4) {
                // vmoveto
                if (!hasWidth && stack.length > 1) stack.shift();
                hasWidth = true;
                moveTo(x, y + (stack.shift() ?? 0));
                stack.length = 0;
            } else if (b0 === 22) {
                // hmoveto
                if (!hasWidth && stack.length > 1) stack.shift();
                hasWidth = true;
                moveTo(x + (stack.shift() ?? 0), y);
                stack.length = 0;
            } else if (b0 === 21) {
                // rmoveto
                if (!hasWidth && stack.length > 2) stack.shift();
                hasWidth = true;
                const dx = stack.shift() ?? 0;
                const dy = stack.shift() ?? 0;
                moveTo(x + dx, y + dy);
                stack.length = 0;
            } else if (b0 === 5) {
                // rlineto
                while (stack.length >= 2) lineTo(x + stack.shift()!, y + stack.shift()!);
                stack.length = 0;
            } else if (b0 === 6 || b0 === 7) {
                // hlineto (6) / vlineto (7)
                let horiz = b0 === 6;
                while (stack.length > 0) {
                    const d = stack.shift()!;
                    if (horiz) lineTo(x + d, y);
                    else lineTo(x, y + d);
                    horiz = !horiz;
                }
            } else if (b0 === 8) {
                // rrcurveto
                while (stack.length >= 6) {
                    curveTo(stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!);
                }
                stack.length = 0;
            } else if (b0 === 24) {
                // rcurveline
                while (stack.length >= 8) {
                    curveTo(stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!);
                }
                if (stack.length >= 2) lineTo(x + stack.shift()!, y + stack.shift()!);
                stack.length = 0;
            } else if (b0 === 25) {
                // rlinecurve
                while (stack.length >= 8) lineTo(x + stack.shift()!, y + stack.shift()!);
                if (stack.length >= 6) {
                    curveTo(stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!, stack.shift()!);
                }
                stack.length = 0;
            } else if (b0 === 26) {
                // vvcurveto
                let dx1 = stack.length % 4 === 1 ? stack.shift()! : 0;
                while (stack.length >= 4) {
                    curveTo(dx1, stack.shift()!, stack.shift()!, stack.shift()!, 0, stack.shift()!);
                    dx1 = 0;
                }
                stack.length = 0;
            } else if (b0 === 27) {
                // hhcurveto
                let dy1 = stack.length % 4 === 1 ? stack.shift()! : 0;
                while (stack.length >= 4) {
                    curveTo(stack.shift()!, dy1, stack.shift()!, stack.shift()!, stack.shift()!, 0);
                    dy1 = 0;
                }
                stack.length = 0;
            } else if (b0 === 30 || b0 === 31) {
                // vhcurveto (30) / hvcurveto (31)
                let vertical = b0 === 30;
                while (stack.length >= 4) {
                    if (vertical) {
                        const dy1 = stack.shift()!;
                        const dx2 = stack.shift()!;
                        const dy2 = stack.shift()!;
                        const dx3 = stack.shift()!;
                        const dy3 = stack.length === 1 ? stack.shift()! : 0;
                        curveTo(0, dy1, dx2, dy2, dx3, dy3);
                    } else {
                        const dx1 = stack.shift()!;
                        const dx2 = stack.shift()!;
                        const dy2 = stack.shift()!;
                        const dy3 = stack.shift()!;
                        const dx3 = stack.length === 1 ? stack.shift()! : 0;
                        curveTo(dx1, 0, dx2, dy2, dx3, dy3);
                    }
                    vertical = !vertical;
                }
                stack.length = 0;
            } else if (b0 === 10) {
                // callsubr
                const idx = Math.trunc(stack.pop() ?? 0) + localBias;
                if (idx >= 0 && idx < localSubrs.length) {
                    if (exec(localSubrs[idx], depth + 1)) return true;
                }
            } else if (b0 === 29) {
                // callgsubr
                const idx = Math.trunc(stack.pop() ?? 0) + globalBias;
                if (idx >= 0 && idx < globalSubrs.length) {
                    if (exec(globalSubrs[idx], depth + 1)) return true;
                }
            } else if (b0 === 11) {
                // return
                return false;
            } else if (b0 === 14) {
                // endchar
                closePath();
                return true;
            } else if (b0 === 12 && pos < code.byteLength) {
                const b1 = code[pos];
                pos += 1;
                handleEscapeOp(b1, stack, curveTo);
            }
        }
        return false;
    }

    exec(program, 0);
    closePath();
    return ops;
}

function handleEscapeOp(
    b1: number,
    stack: number[],
    curveTo: (dx1: number, dy1: number, dx2: number, dy2: number, dx3: number, dy3: number) => void,
) {
    if (b1 === 34 && stack.length >= 7) {
        // hflex
        const [dx1, dx2, dy2, dx3, dx4, dx5, dx6] = stack.splice(0, 7);
        curveTo(dx1, 0, dx2, dy2, dx3, 0);
        curveTo(dx4, 0, dx5, -dy2, dx6, 0);
    } else if (b1 === 35 && stack.length >= 13) {
        // flex
        const [dx1, dy1, dx2, dy2, dx3, dy3, dx4, dy4, dx5, dy5, dx6, dy6] = stack.splice(0, 13);
        curveTo(dx1, dy1, dx2, dy2, dx3, dy3);
        curveTo(dx4, dy4, dx5, dy5, dx6, dy6);
    } else if (b1 === 36 && stack.length >= 9) {
        // hflex1
        const [dx1, dy1, dx2, dy2, dx3, dx4, dx5, dy5, dx6] = stack.splice(0, 9);
        curveTo(dx1, dy1, dx2, dy2, dx3, 0);
        curveTo(dx4, 0, dx5, dy5, dx6, -(dy1 + dy2 + dy5));
    } else if (b1 === 37 && stack.length >= 11) {
        // flex1
        const [dx1, dy1, dx2, dy2, dx3, dy3, dx4, dy4, dx5, dy5, d6] = stack.splice(0, 11);
        const sumX = dx1 + dx2 + dx3 + dx4 + dx5;
        const sumY = dy1 + dy2 + dy3 + dy4 + dy5;
        const dx6 = Math.abs(sumX) > Math.abs(sumY) ? d6 : -sumX;
        const dy6 = Math.abs(sumX) > Math.abs(sumY) ? -sumY : d6;
        curveTo(dx1, dy1, dx2, dy2, dx3, dy3);
        curveTo(dx4, dy4, dx5, dy5, dx6, dy6);
    } else {
        stack.length = 0;
    }
}
