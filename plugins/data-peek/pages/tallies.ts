// How the facts about the columns of a table look on a page.

import { type Content, format, ui, type Value } from "glint";
import { hexOf } from "../data/bytes.ts";
import type { Tally } from "../data/tally.ts";
import type { Cell } from "../data/values.ts";
import { say } from "../words.ts";
import { keptOf, shortened, type Style, styleOf } from "./cells.ts";
import { inLine } from "./rows.ts";

/** The most letters of a value beside its bar. */
const MOST_BESIDE = 60;

/** The number of the column whose frequent values say the most: the fewest different ones, but more than one. */
export function tellingOf(tallies: readonly Tally[]): number {
    const all = tallies.map(({ different, isMore }) => (different > 1 && !isMore ? different : Infinity));
    return all.indexOf(Math.min(...all));
}

/** A table with the facts about each column. A double click on one calls `choose`. */
export function talliesOf(tallies: readonly Tally[], name: string, choose: (column: number) => void): Content {
    return ui.table(
        [
            { title: say("Column"), value: ({ column }) => column.name },
            { title: say("Type"), value: ({ column }) => column.type },
            { title: say("Empty"), value: "empty", kind: "number" },
            { title: say("Different"), value: differentIn, kind: "number" },
            { title: say("Least"), value: (tally) => inLine(styleIn(tally).valueOf(keptOf(tally.least))) },
            { title: say("Greatest"), value: (tally) => inLine(styleIn(tally).valueOf(keptOf(tally.greatest))) },
            { title: say("Mean"), value: meanOf, kind: "number" },
        ],
        tallies,
        { id: `facts about ${name}`, open: (tally) => choose(tallies.indexOf(tally)) },
    );
}

const differentIn = ({ different, isMore }: Tally): Value => (isMore ? say("over {n}", { n: different }) : different);

/** All values of a column lie between the least and the greatest one, so these tell how the others are shown. */
const styleIn = ({ column, least, greatest }: Tally): Style => styleOf(column.name, [least, greatest].map(keptOf));

/** The mean of a column with six digits or more. That of numbers that only name something says nothing. */
function meanOf(tally: Tally): Value {
    const { mean } = tally;
    if (mean === undefined || styleIn(tally).areNames) return null;
    const digits = Math.ceil(Math.log10(Math.abs(mean) || 1)) + 2;
    return Number(mean.toPrecision(Math.min(Math.max(digits, 6), 17)));
}

/** The most frequent values of a column, which can be chosen here. */
export function barsOf(tallies: readonly Tally[], chosen: number, choose: (column: number) => void): Content {
    const tally = tallies[chosen];
    const { frequent } = tally;
    const names = tallies.map(({ column }, value) => ({ value, label: column.name }));
    const none = tally.isMore
        ? say("It has too many different values to count each of them")
        : say("No value is in it more than once");
    return [
        ui.choice(say("Most frequent values of"), chosen, names, { change: choose }),
        frequent.length > 0
            ? ui.bars(frequent.map(({ value, count }): [string, number] => [nameOf(value, styleIn(tally)), count]))
            : ui.note(none),
    ];
}

function nameOf(cell: Cell, { valueOf }: Style): string {
    if (cell instanceof Uint8Array) return hexOf(cell.subarray(0, MOST_BESIDE / 2));
    const value = valueOf(keptOf(cell));
    return typeof value === "number" ? format.number(value, 10) : shortened(String(value), MOST_BESIDE);
}
