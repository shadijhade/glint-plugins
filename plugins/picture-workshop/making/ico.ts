// Writes icons for Windows (.ico): one thing in several sizes. The small ones are bitmaps, which every program reads, and
// the large one is a PNG, as Windows itself has it.

import type { Pixels } from "glint";

type Bytes = Uint8Array<ArrayBuffer>;

/** The icon in one size, with its bytes as the file has them: those of a PNG, or a {@link bitmap}. */
export interface IconPicture {
    side: number;
    bytes: Bytes;
}

const FILE_HEAD = 6;
const ENTRY = 16;
const BITMAP_HEAD = 40;

export function ico(pictures: readonly IconPicture[]): Bytes {
    let at = FILE_HEAD + pictures.length * ENTRY;
    const file = new Uint8Array(pictures.reduce((sum, { bytes }) => sum + bytes.length, at));
    const view = new DataView(file.buffer);
    view.setUint16(2, 1, true); // It holds icons. 2 would be cursors.
    view.setUint16(4, pictures.length, true);
    for (const [number, { side, bytes }] of pictures.entries()) {
        const entry = FILE_HEAD + number * ENTRY;
        // A byte has no 256, so that is a 0.
        file.set([side % 256, side % 256], entry);
        view.setUint16(entry + 4, 1, true); // planes
        view.setUint16(entry + 6, 32, true); // bits a pixel
        view.setUint32(entry + 8, bytes.length, true);
        view.setUint32(entry + 12, at, true);
        file.set(bytes, at);
        at += bytes.length;
    }
    return file;
}

/** A picture as a bitmap in an icon: from the bottom row up, with blue first, and after it a mask of its gaps. */
export function bitmap({ data, width, height }: Pixels): Bytes {
    // Each row of the mask has whole groups of four bytes.
    const maskRow = Math.ceil(width / 32) * 4;
    const mask = BITMAP_HEAD + width * height * 4;
    const file = new Uint8Array(mask + maskRow * height);
    const view = new DataView(file.buffer);
    view.setUint32(0, BITMAP_HEAD, true);
    view.setInt32(4, width, true);
    view.setInt32(8, height * 2, true); // with the mask
    view.setUint16(12, 1, true); // planes
    view.setUint16(14, 32, true); // bits a pixel
    view.setUint32(20, file.length - BITMAP_HEAD, true);
    for (let row = 0; row < height; row += 1) {
        const y = height - 1 - row;
        for (let x = 0; x < width; x += 1) {
            const from = (y * width + x) * 4;
            const [red, green, blue, solid] = data.subarray(from, from + 4);
            file.set([blue, green, red, solid], BITMAP_HEAD + (row * width + x) * 4);
            if (solid === 0) file[mask + row * maskRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
    }
    return file;
}
