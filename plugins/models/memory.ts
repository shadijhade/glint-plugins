// What is said when a model is too large for the memory that Glint gives a plugin.

import { say } from "./words.ts";

/** The most objects that are kept while a file is read. Each takes some hundred bytes of memory. */
export const MOST_OBJECTS = 1_000_000;

/** Gives what `work` gives, or tells the person that there isn't enough memory for it. */
export async function inMemory<Of>(work: () => Promise<Of>): Promise<Of> {
    try {
        return await work();
    } catch (error) {
        if (!isOutOfMemory(error)) throw error;
        throw tooLarge();
    }
}

/** Why something can't be read, though it isn't broken. */
export const tooLarge = (): Error => new Error(say("It is too large for the memory that a plugin has"));

/** Whether an `error` came as there was no room for an array. All that is large here is in arrays. */
export const isOutOfMemory = (error: unknown): boolean =>
    error instanceof RangeError && error.message.includes("allocation");
