// Chance that can be had again: the same seed gives the same numbers, and so the same theme.

/** Throws dice, one after another. */
export interface Dice {
    /** A number from 0 up to 1. */
    next(): number;
    /** A number between these two. */
    between(least: number, most: number): number;
    /** A whole number from `least` to `most`, with both of them. */
    whole(least: number, most: number): number;
    /** One of `all`. */
    one<Of>(all: readonly Of[]): Of;
    /** Whether something happens that does so often: 0.25 is once in four times. */
    does(often: number): boolean;
    /** `all` in another order. */
    mixed<Of>(all: readonly Of[]): Of[];
    /** Around 0 and seldom far from it: two of three times nearer than 1. */
    bell(): number;
}

/** The dice that `seed` begins. */
export function dice(seed: number | string): Dice {
    let state = typeof seed === "string" ? hashOf(seed) : (Math.trunc(seed) ^ 0x9e3779b9) >>> 0;
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), state | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
    const whole = (least: number, most: number) => least + Math.floor(next() * (most - least + 1));
    return {
        next,
        whole,
        between: (least, most) => least + next() * (most - least),
        one: (all) => all[whole(0, all.length - 1)],
        does: (often) => next() < often,
        mixed(all) {
            const left = [...all];
            for (let at = left.length - 1; at > 0; at -= 1) {
                const other = whole(0, at);
                [left[at], left[other]] = [left[other], left[at]];
            }
            return left;
        },
        bell: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    };
}

/** A number that stands for `text`. */
export function hashOf(text: string): number {
    let hash = 0x811c9dc5;
    for (const letter of text) hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 0x01000193);
    return hash >>> 0;
}

/** A seed that nobody has had yet. */
export const newSeed = (): number => Math.floor(Math.random() * 2 ** 32);
