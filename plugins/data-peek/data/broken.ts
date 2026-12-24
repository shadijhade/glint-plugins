// What the person reads of a file that isn't as its format wants it, or that is too large.

import { say } from "../words.ts";
import type { Rows } from "./values.ts";

export const broken = (): Error => new Error(say("The file is broken, or a part of it is missing"));

export const tooLarge = (): Error => new Error(say("A part of the file is too large to be read here"));

/**
 * What was thrown while a file was read. A broken one leads over the end of its bytes, which is a `RangeError`, and so
 * is it when there isn't enough memory.
 */
export function asBroken(error: unknown): unknown {
    if (!(error instanceof RangeError)) return error;
    return /allocation|string length/.test(error.message) ? tooLarge() : broken();
}

export async function* guarded(rows: Rows): Rows {
    try {
        yield* rows;
    } catch (error) {
        throw asBroken(error);
    }
}
