// Counts what is kept in memory, so that work that needs too much ends with a sentence while there is still some.

import { say } from "../words.ts";

/**
 * About how many bytes can be kept at once. Glint gives a plugin 512 MB, and much of that is taken by what isn't needed
 * any more, but not cleared away yet.
 */
const MOST_BYTES = 150 * 2 ** 20;

/** Marks the error that says so. */
const SHORTAGE = Symbol("There isn't enough memory");

/** Whether something ended because it needed too much memory, so that less of it may still work. */
export const isShortage = (error: unknown): boolean => error instanceof Error && error.cause === SHORTAGE;

/** Counts what one part of the work keeps. */
export type Memory = {
    /** About how many bytes that is. */
    readonly size: () => number;
    /** Says that it is so many bytes more. It throws an error once all that is kept is too much. */
    readonly grow: (bytes: number) => void;
    /** Takes bytes whose buffer belongs to nobody else. Their memory is given back once others take their place. */
    readonly hold: (bytes: Uint8Array<ArrayBuffer>) => void;
    /** Says that nothing of it is kept any more. */
    readonly clear: () => void;
};

/** Counts what the parts of some work keep. At its end, `clear` says that none of them keeps anything any more. */
export type Keeping = { readonly part: () => Memory; readonly clear: () => void };

/** What all work keeps together, as there is only one memory. */
let all = 0;

/** About how many bytes more could be kept. */
export const left = (): number => MOST_BYTES - all;

/** Gives the memory of a buffer back at once. Else it lies around until much more has come together. */
export function free(buffer: ArrayBuffer): void {
    if (!buffer.detached) buffer.transfer(0);
}

export function counting(): Keeping {
    let ofWork = 0;
    const add = (bytes: number) => {
        ofWork += bytes;
        all += bytes;
    };
    const held = new Set<ArrayBuffer>();
    return {
        part() {
            let size = 0;
            let own: ArrayBuffer | undefined;
            const change = (to?: ArrayBuffer) => {
                if (own === to) return;
                if (own) free(own);
                if (own) held.delete(own);
                if (to) held.add(to);
                own = to;
            };
            return {
                size: () => size,
                grow(bytes) {
                    size += bytes;
                    add(bytes);
                    if (left() >= 0) return;
                    const sentence =
                        "There isn't enough memory for so much at once. Ask with SQL for fewer rows or columns";
                    throw new Error(say(sentence), { cause: SHORTAGE });
                },
                hold: ({ buffer }) => change(buffer),
                clear() {
                    add(-size);
                    size = 0;
                    change();
                },
            };
        },
        clear() {
            add(-ofWork);
            for (const buffer of held) free(buffer);
            held.clear();
        },
    };
}
