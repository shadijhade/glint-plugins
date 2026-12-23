// The little of EXIF that stays when all else goes: what turns the picture upright, and which colors it has.

import { integerBytes, joined, toBytes, type Bytes } from "./bytes.ts";
import { MAIN, SHOT } from "./exif.ts";
import type { Look } from "./found.ts";

/** Types of values. */
const [ASCII, SHORT, LONG, UNDEFINED] = [2, 3, 4, 7];

/** What stands for the colors when they aren't the usual ones. */
const OTHER_COLORS = 0xffff;

/** Whether a photo looks as it should without any EXIF. */
export const isPlain = ({ orientation, isAdobeRgb }: Look): boolean => orientation === 1 && !isAdobeRgb;

export function smallExif({ orientation, isAdobeRgb }: Look): Bytes {
    const start = joined([toBytes("MM"), integerBytes(42, 2), integerBytes(8, 4)]);
    const turned = entry(MAIN.orientation, SHORT, 1, joined([integerBytes(orientation, 2), new Uint8Array(2)]));
    if (!isAdobeRgb) return joined([start, directoryOf(turned)]);
    // Each directory has two entries here, and so 30 bytes. One comes behind the other. The last says by "R03" that the
    // colors are those of Adobe RGB.
    return joined([
        start,
        directoryOf(turned, entry(MAIN.shot, LONG, 1, integerBytes(38, 4))),
        directoryOf(
            entry(SHOT.colorSpace, SHORT, 1, joined([integerBytes(OTHER_COLORS, 2), new Uint8Array(2)])),
            entry(SHOT.interoperability, LONG, 1, integerBytes(68, 4)),
        ),
        directoryOf(entry(1, ASCII, 4, toBytes("R03\0")), entry(2, UNDEFINED, 4, toBytes("0100"))),
    ]);
}

const entry = (tag: number, type: number, count: number, value: Bytes): Bytes =>
    joined([integerBytes(tag, 2), integerBytes(type, 2), integerBytes(count, 4), value]);

/** The entries, how many there are, and that no other directory follows. */
const directoryOf = (...entries: Bytes[]): Bytes =>
    joined([integerBytes(entries.length, 2), ...entries, new Uint8Array(4)]);
