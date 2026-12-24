// Typed arrays that grow while a file is read, as many files don't say how much is in them.

import type { Floats, Numbers } from "./model.ts";

/** The `floats` with room for `needed` of them: as they are, or moved to where there is twice the room. */
export function moreFloats(floats: Floats, needed: number): Floats {
    return needed <= floats.length ? floats : floatsOf(floats, Math.max(needed, floats.length * 2));
}

/** The same for whole `numbers`. */
export function moreNumbers(numbers: Numbers, needed: number): Numbers {
    return needed <= numbers.length ? numbers : numbersOf(numbers, Math.max(needed, numbers.length * 2));
}

/** The first `count` of the `floats`, with no room for more. The array that they were in is gone then. */
export const floatsOf = (floats: Floats, count: number): Floats => new Float32Array(floats.buffer.transfer(count * 4));

/** The same for whole `numbers`. */
export const numbersOf = (numbers: Numbers, count: number): Numbers =>
    new Uint32Array(numbers.buffer.transfer(count * 4));
