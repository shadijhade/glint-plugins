// Unpacks GZIP.

import { inflate } from "glint";
import { broken } from "../data/broken.ts";
import { add, outputOf, whole } from "./output.ts";

/** Unpacks a page. It can consist of several members, each of which is packed by itself. */
export function gunzip(packed: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
    const output = outputOf(size, packed);
    for (let at = 0; at < packed.length;) {
        const { bytes, length, isWhole } = inflate(packed.subarray(at), { format: "gzip", most: size - output.at });
        if (!isWhole) throw broken();
        add(output, bytes, 0, bytes.length);
        at += length;
    }
    return whole(output);
}
