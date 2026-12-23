// RAF, the raw files of Fujifilm: a JPEG that says all there is to say, and the raw picture behind it.

import { integerAt, latin } from "./bytes.ts";
import type { Found, Size } from "./found.ts";
import { readJpeg } from "./jpeg.ts";
import { partOf, type Source } from "./source.ts";

/** Where it says where the JPEG is, and the list of what there is to know of the raw picture. */
const [JPEG_AT, LIST_AT] = [84, 92];

/** The number that the size of the picture has in this list. */
const SIZE = 0x0111;

export async function readRaf(source: Source, isQuick: boolean): Promise<Found | undefined> {
    const head = await source.read(0, 100);
    if (!latin(head).startsWith("FUJIFILMCCD-RAW ")) return undefined;
    const [at, length] = [integerAt(head, JPEG_AT, 4), integerAt(head, JPEG_AT + 4, 4)];
    const jpeg = await readJpeg(partOf(source, at, length), isQuick);
    const size = await sizeIn(partOf(source, integerAt(head, LIST_AT, 4)));
    return jpeg && { ...jpeg, format: "Raw", size, bare: undefined };
}

async function sizeIn(list: Source): Promise<Size | undefined> {
    const count = integerAt(await list.read(0, 4), 0, 4);
    for (let entry = 0, at = 4; entry < count; entry += 1) {
        const head = await list.read(at, 8);
        if (head.length < 8) return undefined;
        if (integerAt(head, 0, 2) === SIZE) return { width: integerAt(head, 6, 2), height: integerAt(head, 4, 2) };
        at += 4 + integerAt(head, 2, 2);
    }
    return undefined;
}
