// Pages as people write them: "1-3, 5, 8-".

import { say } from "../words.ts";

/** Pages that follow one another, from the `first` to the `last`. */
export interface Range {
    readonly first: number;
    readonly last: number;
}

/** The ranges in what the person typed, for a file with `count` pages, and what is wrong with the first that is. */
export function rangesIn(text: string, count: number): { ranges: Range[]; problem?: string } {
    const ranges: Range[] = [];
    for (const part of text.split(/[,;]/).map((typed) => typed.trim())) {
        if (!part) continue;
        const [whole, from, dash, to] = /^(\d*)\s*([-–]?)\s*(\d*)$/.exec(part) ?? [];
        const first = Number(from || 1);
        const last = dash ? Number(to || count) : first;
        if (!whole || !(from || to) || (from && to && !dash) || first < 1 || first > last) {
            const example = "1-3, 5, 8-";
            return {
                ranges,
                problem: say("“{text}” isn't a list of pages. Write it as {example}", { text: part, example }),
            };
        }
        if (last > count) {
            return {
                ranges,
                problem: say("There are only {n} pages, and no page {page}", { n: count, page: `${last}` }),
            };
        }
        ranges.push({ first, last });
    }
    return { ranges };
}

/** Page numbers as a person writes them: 1, 2, 3 and 5 are "1-3, 5". */
export function rangesOf(numbers: readonly number[]): string {
    const ranges: { first: number; last: number }[] = [];
    for (const number of numbers) {
        const before = ranges.at(-1);
        if (before?.last === number - 1) before.last = number;
        else ranges.push({ first: number, last: number });
    }
    return ranges.map(textOf).join(", ");
}

export const textOf = ({ first, last }: Range): string => (first === last ? `${first}` : `${first}-${last}`);
