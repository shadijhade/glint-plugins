// The tables and views of a file, for the person to choose from.

import { type Block, type Showing, ui } from "glint";
import type { Source, Table } from "../data/table.ts";
import { tableFrom, type Watch } from "../sql/ask.ts";
import { say } from "../words.ts";
import { reasonOf } from "./reasons.ts";

/** The most choices that a field can have. */
const MOST = 1000;

/** For how many milliseconds a page stays as it is while rows are counted. */
const PAUSE = 200;

export type Choice = {
    readonly name: string;
    /** Whether its rows are worked out from those of other tables, which can take a while. */
    readonly isView: boolean;
    /** How many rows it has, once somebody knows. */
    count?: number;
    /** Gets it ready to be read. Only then a view can turn out to be faulty. */
    readonly open: () => Table;
};

/** The tables of a file and then its views. `watch` hears of the rows that are read for a view. */
export function choicesOf({ tables, views }: Pick<Source, "tables" | "views">, watch: Watch): Choice[] {
    const file = { name: "main", tables, views };
    return [
        ...tables.map((table) => ({ name: table.name, isView: false, count: table.count, open: () => table })),
        ...views.map((view) => ({
            name: view.name,
            isView: !("held" in view),
            open: () => tableFrom(view, file, watch),
        })),
    ];
}

/** The one to begin with: the first table with something in it, as an empty one shows little. */
export async function firstOf(choices: readonly Choice[]): Promise<Choice> {
    const tables = choices.filter(({ isView }) => !isView);
    if (tables.length > 1) for (const table of tables) if (await hasRows(table)) return table;
    return choices[0];
}

async function hasRows({ count, open }: Choice): Promise<boolean> {
    if (count !== undefined) return count > 0;
    try {
        for await (const piece of open().rows([])) if (piece.length > 0) return true;
    } catch (error) {
        reasonOf(error);
    }
    return false;
}

/** The field to choose a table in, if there are several. */
export function choiceField(
    choices: readonly Choice[],
    chosen: Choice,
    change: (to: Choice) => unknown,
): Block | false {
    const of = choices.slice(0, MOST).map((choice, value) => ({ value, label: labelOf(choice) }));
    const about = { change: (at: number) => change(choices[at]) };
    return choices.length > 1 && ui.choice(say("Table"), choices.indexOf(chosen), of, about);
}

function labelOf({ name, isView, count }: Choice): string {
    if (count !== undefined) return say("{name} ({n} rows)", { name, n: count });
    return isView ? say("{name} (view)", { name }) : name;
}

/** Counts the rows of tables whose file doesn't say how many there are. The page is drawn anew as more are known. */
export async function countRows(
    choices: readonly Choice[],
    { show, progress }: Pick<Showing, "show" | "progress">,
): Promise<void> {
    let drawn = performance.now();
    for (const choice of choices.filter(({ count }) => count === undefined)) {
        const { name } = choice;
        try {
            let rows = 0;
            for await (const piece of choice.open().rows([])) {
                rows += piece.length;
                await progress(say("Counting the rows of “{name}”", { name }));
            }
            choice.count = rows;
        } catch (error) {
            // What is wrong with it is said once the person looks at it.
            reasonOf(error);
        }
        if (performance.now() - drawn < PAUSE) continue;
        show();
        drawn = performance.now();
    }
    show();
}
