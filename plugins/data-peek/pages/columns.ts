// The preview "Columns": what is in each column of a table, by its first rows or by all of them.

import { type Look, type Showing, ui } from "glint";
import type { Table } from "../data/table.ts";
import { counterOf, type Tally } from "../data/tally.ts";
import { openSource } from "../readers/open.ts";
import { say } from "../words.ts";
import { MOST_COLUMNS } from "./cells.ts";
import { type Choice, choiceField, choicesOf, firstOf } from "./choices.ts";
import { inGroups } from "./groups.ts";
import { reasonOf } from "./reasons.ts";
import { barsOf, talliesOf, tellingOf } from "./tallies.ts";

/** How many rows are counted unless the person asks for all. */
const FIRST_ROWS = 100_000;

/** For how many milliseconds the page stays as it is while it goes on. */
const PAUSE = 1000;

/** A table whose values are being counted, or were. */
type Counting = {
    readonly choice: Choice;
    /** What is known of its columns by now, and by how many rows. */
    tallies: readonly Tally[];
    rows: number;
    /** How many columns it has. */
    width: number;
    isDone?: boolean;
    /** Whether all of its rows were counted. */
    isAll?: boolean;
    fault?: string;
    /** The number of the column whose most frequent values are shown. */
    column?: number;
};

const NOTHING = { tallies: [], rows: 0, width: 0 };

export async function columns({ item, show, progress }: Look): Promise<void> {
    const watch = () => progress(say("Reading the rows"));
    const open = async (most: number) => {
        const source = await openSource(item, { most, watch });
        return { source, choices: choicesOf(source, watch) };
    };
    let { source, choices } = await open(FIRST_ROWS);
    let counting: Counting = { ...NOTHING, choice: await firstOf(choices) };

    const count = async (most: number) => {
        const now = counting;
        await countInto(now, most, { show, progress, isLeft: () => now !== counting });
    };
    const change = async (choice: Choice) => {
        counting = { ...NOTHING, choice };
        await count(FIRST_ROWS);
    };
    const countAll = async () => {
        const { choice, column } = counting;
        // In JSON, columns and tables can come that aren't in the first rows.
        ({ source, choices } = await open(Infinity));
        const same = choices.find(({ name }) => name === choice.name) ?? choice;
        counting = { ...NOTHING, choice: same, column };
        await count(Infinity);
    };

    show(() => [
        source.notes.map((note) => ui.note(note)),
        choiceField(choices, counting.choice, change),
        pageOf(counting),
        counting.isDone && !counting.isAll && !counting.fault && ui.button(say("Count all rows"), countAll),
    ]);
    await count(FIRST_ROWS);
    show();
}

type Watching = Pick<Showing, "show" | "progress"> & {
    /** Whether the person has gone on to another table. */
    readonly isLeft: () => boolean;
};

/** Counts a table until there are so many rows. */
async function countInto(now: Counting, most: number, watching: Watching): Promise<void> {
    try {
        const table = now.choice.open();
        now.width = table.columns.length;
        await inGroups(table, Math.min(now.width, MOST_COLUMNS), (group) =>
            countGroup(now, table, group, most, watching),
        );
        now.isAll = now.rows < most;
    } catch (error) {
        now.fault = reasonOf(error);
    } finally {
        now.isDone = true;
        now.column ??= tellingOf(now.tallies);
    }
}

/** Counts some of the columns, and adds what they have to what is known of those before them. */
async function countGroup(
    now: Counting,
    table: Table,
    group: readonly number[],
    most: number,
    { show, progress, isLeft }: Watching,
): Promise<void> {
    if (isLeft()) return;
    const before = now.tallies.slice(0, group[0]);
    if (before.length > 0) show();
    const counter = counterOf(group.map((column) => table.columns[column]));
    const keep = () => {
        now.tallies = [...before, ...counter.tallies()];
        now.rows = counter.rows();
    };
    const isFirst = before.length === 0;
    const width = Math.min(now.width, MOST_COLUMNS);
    /** How many rows there are to count. Some files only tell once they were read. */
    const all = isFirst ? Math.min(most, now.choice.count ?? Infinity) : now.rows;
    let drawn = -Infinity;
    try {
        for await (const piece of table.rows(group)) {
            if (isLeft()) return;
            counter.add(piece.slice(0, most - counter.rows()));
            const n = counter.rows();
            await (all < Infinity
                ? progress(before.length * all + group.length * n, width * all)
                : progress(say("{n} rows read", { n })));
            if (n === most) break;
            // The next columns are only shown once they have as many rows as those before them.
            if (!isFirst || performance.now() - drawn < PAUSE) continue;
            keep();
            // The first rows alone don't tell which column is worth a look.
            if (drawn > 0) now.column ??= tellingOf(now.tallies);
            show();
            drawn = performance.now();
        }
    } catch (error) {
        if (isFirst) keep();
        throw error;
    }
    keep();
}

function pageOf(now: Counting) {
    const { choice, tallies, rows: n, width, column, isAll, fault } = now;
    if (n === 0) return [isAll && ui.text(say("There are no rows in it.")), fault && ui.note(fault, "bad")];
    const choose = (at: number) => void (now.column = at);
    return [
        ui.text(isAll ? say("All {n} rows are counted.", { n }) : say("The first {n} rows are counted.", { n })),
        fault && ui.note(fault, "bad"),
        tallies.length < width &&
            ui.note(say("These are the first {n} of {all} columns", { n: tallies.length, all: width })),
        talliesOf(tallies, choice.name, choose),
        column !== undefined && column in tallies && barsOf(tallies, column, choose),
    ];
}
