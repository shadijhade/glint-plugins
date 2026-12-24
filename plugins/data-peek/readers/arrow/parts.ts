// The parts in which the values of an Arrow file stand. Packed ones are unpacked as far as somebody reads in them.

import type { Reading } from "../../data/blocks.ts";
import { broken } from "../../data/broken.ts";
import { viewOf } from "../../data/bytes.ts";
import type { Memory } from "../../data/memory.ts";
import type { Coming, Output, Unpacking } from "../../unpack/output.ts";

/** Reads so many bytes from a place in a part. They are there until somebody reads in this part again. */
export type Part = (at: number, length: number) => Promise<Uint8Array>;

/** A part of a file that has so many bytes from a place on. */
export function partAt(read: Reading, start: number, size: number): Part {
    return async (at, length) => {
        if (!(at >= 0 && at + length <= size)) throw broken();
        return read(start + at, length);
    };
}

/** A part that is packed. Before the packed bytes stands how many they become. */
export function packedPart(packed: Part, size: number, unpack: Unpacking, memory: Memory): Part {
    let part: Promise<Part> | undefined;
    const open = async () => {
        const unpacked = Number(viewOf(await packed(0, 8)).getBigInt64(0, true));
        const behind: Part = (at, length) => packed(8 + at, length);
        // What would not become shorter stays as it is.
        return unpacked === -1 ? behind : unpackedPart((output) => unpack(behind, output, size - 8), unpacked, memory);
    };
    return async (at, length) => (await (part ??= open()))(at, length);
}

/**
 * Unpacks block after block. In memory is only what was wanted last, and what the next block can repeat. Whoever goes
 * back further lets it begin again, and then all of it stays, as places in other parts can lead anywhere.
 */
function unpackedPart(unpack: (output: Output) => AsyncGenerator<Coming, void>, size: number, memory: Memory): Part {
    let output: Output = { bytes: new Uint8Array(0), at: 0 };
    let blocks = unpack(output);
    let coming: Coming | undefined;
    /** The place in the part where the first byte stands that is in memory. */
    let start = 0;
    let staysAll = false;

    /** Makes room for the next block. What stands before the `wanted` place can go. */
    function makeRoom(wanted: number, { reach, most }: Coming): void {
        const { bytes, at } = output;
        const end = start + at;
        if (Math.min(end + most, size) - start <= bytes.length) return;
        const first = staysAll ? start : Math.min(wanted, Math.max(start, end - reach));
        const kept = bytes.subarray(first - start, at);
        // It is some more than needed, so that not each block moves what is kept.
        const length = Math.min(end + Math.ceil(kept.length / 4) + most, size) - first;
        if (length > bytes.length) {
            memory.grow(length - bytes.length);
            output.bytes = new Uint8Array(length);
        }
        output.bytes.set(kept);
        output.at = kept.length;
        start = first;
        memory.hold(output.bytes);
    }

    return async (from, length) => {
        const until = from + length;
        if (!(from >= 0 && until <= size)) throw broken();
        if (from < start) {
            output = { bytes: output.bytes, at: 0 };
            blocks = unpack(output);
            coming = undefined;
            start = 0;
            staysAll = true;
        }
        while (start + output.at < until) {
            if (coming) makeRoom(from, coming);
            const { value, done } = await blocks.next();
            coming = value ?? undefined;
            if (done && start + output.at < until) throw broken();
        }
        return output.bytes.subarray(from - start, until - start);
    };
}
