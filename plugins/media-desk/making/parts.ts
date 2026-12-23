// The parts that somebody chooses of a video or a sound.

/** What is between two moments, in seconds. */
export interface Part {
    from: number;
    to: number;
}

/** No part is shorter than this. */
const LEAST = 0.05;

/** The `part` with one end moved to `second`. Where that is behind the other end, the other goes as far as it can. */
export function moved({ from, to }: Part, end: keyof Part, second: number, length: number): Part {
    const wanted = Math.round(second * 1_000) / 1_000;
    if (end === "from") {
        const at = Math.max(0, Math.min(wanted, length - LEAST));
        return { from: at, to: to < at + LEAST ? length : to };
    }
    const at = Math.max(LEAST, Math.min(wanted, length));
    return { from: from > at - LEAST ? 0 : from, to: at };
}

/** What is left of so many seconds without the `parts`. */
export function restOf(parts: readonly Part[], length: number): Part[] {
    const rest: Part[] = [];
    let at = 0;
    for (const { from, to } of parts.toSorted((one, other) => one.from - other.from)) {
        rest.push({ from: at, to: from });
        at = Math.max(at, to);
    }
    rest.push({ from: at, to: length });
    return rest.filter(({ from, to }) => to - from >= LEAST);
}

/** How many seconds the `parts` have together. */
export function lengthOf(parts: readonly Part[]): number {
    return parts.reduce((sum, { from, to }) => sum + to - from, 0);
}
