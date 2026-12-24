// Unpacks Snappy, without the frames that some programs put around it.

import { broken } from "../data/broken.ts";
import { add, outputOf, repeat, whole } from "./output.ts";

export function unsnap(bytes: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
    const output = outputOf(size, bytes);
    // It begins with its length in groups of seven bits, which is known already.
    let at = bytes.findIndex((byte) => byte < 128) + 1;
    /** A number in some bytes, the lowest first. */
    const next = (width: number) => {
        let number = 0;
        for (let index = 0; index < width; index += 1) number += bytes[at + index] * 2 ** (8 * index);
        at += width;
        return number;
    };
    while (at < bytes.length) {
        const tag = next(1);
        const upper = tag >> 2;
        switch (tag & 3) {
            case 0: {
                // Long texts say their length in one to four bytes of their own.
                const length = (upper < 60 ? upper : next(upper - 59)) + 1;
                add(output, bytes, at, length);
                at += length;
                break;
            }
            case 1:
                repeat(output, (upper >> 3) * 256 + next(1), (upper & 7) + 4);
                break;
            case 2:
                repeat(output, next(2), upper + 1);
                break;
            case 3:
                repeat(output, next(4), upper + 1);
        }
        if (Number.isNaN(at)) throw broken();
    }
    return whole(output);
}
