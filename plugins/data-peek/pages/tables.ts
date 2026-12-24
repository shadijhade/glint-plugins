// The preview "Tables": which tables there are in a file, their first rows and their columns.

import { type Content, type Look, ui } from "glint";
import type { Column, Source } from "../data/table.ts";
import { openSource } from "../readers/open.ts";
import { say } from "../words.ts";
import { keeperOf, type Kept, MOST_COLUMNS } from "./cells.ts";
import { type Choice, choiceField, choicesOf, countRows, firstOf } from "./choices.ts";
import { inGroups } from "./groups.ts";
import { reasonOf } from "./reasons.ts";
import { rowsOf, type Shown } from "./rows.ts";

/** How many rows are shown of a table. */
const MOST_ROWS = 100;

/** The table that the person looks at. A `fault` is why there are no more rows of it. */
type Seen = Shown & { readonly choice: Choice; readonly fault?: string };

export async function tables({ item, show, progress }: Look): Promise<void> {
    const watch = () => progress(say("Reading the rows"));
    const source = await openSource(item, { most: MOST_ROWS, watch });
    const choices = choicesOf(source, watch);
    let seen = await lookInto(await firstOf(choices));

    const change = async (choice: Choice) => {
        seen = await lookInto(choice);
        show();
        // Views are only counted here, as that can take a while and few of them are looked at.
        if (choice.isView && !seen.fault) await countRows([choice], { show, progress });
    };
    show(() => [
        source.notes.map((note) => ui.note(note)),
        choiceField(choices, seen.choice, change),
        pageOf(seen, source),
    ]);
    await countRows(
        choices.filter(({ isView }) => !isView),
        { show, progress },
    );
}

async function lookInto(choice: Choice): Promise<Seen> {
    let columns: readonly Column[] = [];
    let rows: Kept[][] = [];
    let fault: string | undefined;
    try {
        const table = choice.open();
        ({ columns } = table);
        await inGroups(table, Math.min(columns.length, MOST_COLUMNS), async (group) => {
            const keeper = keeperOf(MOST_ROWS, group[0] > 0 ? rows : undefined);
            for await (const piece of table.rows(group)) if (!keeper.add(piece)) break;
            ({ rows } = keeper);
        });
    } catch (error) {
        fault = reasonOf(error);
    }
    return { choice, columns, rows, fault };
}

function pageOf(seen: Seen, { kind, facts }: Source): Content {
    const { choice, columns, rows, fault } = seen;
    const { name, count } = choice;
    const types = columns.map((column) => [column.name, column.type]);
    return [
        ui.facts([
            [say("Rows"), count],
            [say("Columns"), columns.length || undefined],
        ]),
        fault && ui.note(fault, "bad"),
        rows.length > 0 && rowsOf(seen, { id: `rows of ${name}`, total: count }),
        rows.length === 0 && !fault && ui.text(say("There are no rows in it.")),
        columns.length > 0 && [
            ui.text(`#### ${say("Columns")}`),
            ui.table([say("Name"), say("Type")], types, { id: `columns of ${name}` }),
        ],
        ui.text(`#### ${say("About the file")}`),
        ui.facts([[say("Kind"), kind], ...facts]),
    ];
}
