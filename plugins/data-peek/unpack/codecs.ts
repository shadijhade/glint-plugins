// The ways in which Parquet packs its pages, by their numbers in the format.

import { broken } from "../data/broken.ts";
import { say } from "../words.ts";
import { gunzip } from "./gzip.ts";
import { unpackLz4, unpackOldLz4 } from "./lz4.ts";
import { unpackAll } from "./output.ts";
import { unsnap } from "./snappy.ts";
import { unpackZstd } from "./zstd/unpack.ts";

/** Unpacks a page into so many bytes. Those of codec 0 aren't packed. */
export async function unpackPage(bytes: Uint8Array, codec: number, size: number): Promise<Uint8Array<ArrayBuffer>> {
    // Some programs write nothing for nothing, not even what their way to pack begins with.
    if (size === 0) return new Uint8Array(0);
    switch (codec) {
        case 1:
            return unsnap(bytes, size);
        case 2:
            return gunzip(bytes, size);
        case 3:
            throw new Error(say("Its values are packed with {name}, which can't be read here", { name: "LZO" }));
        case 4:
            throw new Error(say("Its values are packed with {name}, which can't be read here", { name: "Brotli" }));
        case 5:
            return unpackOldLz4(bytes, size);
        case 6:
            return unpackAll(unpackZstd, bytes, size);
        case 7:
            return unpackLz4(bytes, size);
        default:
            throw broken();
    }
}
