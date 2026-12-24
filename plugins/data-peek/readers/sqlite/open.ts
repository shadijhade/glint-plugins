// Opens a SQLite database: its tables, its views, and what the person should know of it.

import type { Item } from "glint";
import type { Formulated, Source, Table, View } from "../../data/table.ts";
import { Mistake } from "../../sql/mistake.ts";
import { isSame } from "../../sql/names.ts";
import { say } from "../../words.ts";
import { type Database, openDatabase } from "./pages.ts";
import { readRows, type Stored } from "./records.ts";
import { type Declared, type DeclaredColumn, readTable, readView } from "./schema.ts";

/** The columns of the table that has all others: their kind, name, first page and SQL. The third field is of no use. */
const SCHEMA = [0, 1, 3, 4].map((field): Stored => ({ ...unnamed(), field }));

export async function openSqlite(item: Item): Promise<Source> {
    const database = await openDatabase(item);
    const [tables, views, notes]: [Table[], (View | Formulated)[], string[]] = [[], [], []];
    const virtual: string[] = [];
    if (database.hasLog) {
        const sentence =
            "While a program has this file open, its newest changes can stand in “{name}” and be missing here";
        notes.push(say(sentence, { name: `${item.name}-wal` }));
    }
    for await (const piece of readRows(database, 1, SCHEMA, false)) {
        for (const [kind, name, root, sql] of piece) {
            // Indexes and triggers aren't shown, and neither are the tables that SQLite makes for itself.
            if (typeof name !== "string" || typeof sql !== "string" || /^sqlite_/i.test(name)) continue;
            try {
                if (kind === "view") views.push({ name, ...readView(sql) });
                if (kind !== "table") continue;
                const extension = /^create\s+virtual\s.*?\susing\s+(\w+)/is.exec(sql)?.[1];
                if (extension) {
                    virtual.push(name);
                    notes.push(
                        say("“{name}” isn't shown. SQLite needs its extension {extension} for it", { name, extension }),
                    );
                    continue;
                }
                const declared = readTable(sql);
                const held = tableOf(database, name, Number(root), declared);
                if (declared.columns.some(isWorkedOut)) views.push({ name, columns: declared.columns, held });
                else tables.push(held);
            } catch (error) {
                if (!(error instanceof Mistake)) throw error;
                notes.push(say("“{name}” can't be read. {reason}", { name, reason: error.message }));
            }
        }
    }
    // What an extension keeps for its own use is the last that anybody looks for.
    const isKept = (table: Table) => virtual.some((name) => table.name.startsWith(`${name}_`));
    const inOrder = [...tables.filter((table) => !isKept(table)), ...tables.filter(isKept)];
    return { kind: "SQLite", tables: inOrder, views, facts: [], notes };
}

const isWorkedOut = ({ formula }: DeclaredColumn): boolean => formula !== undefined;

/** The columns of a table that stand in the file, and where. */
function tableOf(database: Database, name: string, root: number, { columns, key, hasRowid }: Declared): Table {
    const held = columns.filter((column) => !isWorkedOut(column));
    // Without a rowid, those of PRIMARY KEY come first in the file.
    const first = hasRowid ? [] : key.flatMap((one) => held.find((column) => isSame(column.name, one)) ?? []);
    const inFile = [...new Set([...first, ...held])];
    // The only column of a key that is an INTEGER is the number of the row by another name.
    const [only] = hasRowid && key.length === 1 ? held.filter((column) => isSame(column.name, key[0])) : [];
    const isNumber = only && /^integer$/i.test(only.type) && !only.isFalling;

    const stored = held.map((column): Stored => {
        const field = isNumber && column === only ? undefined : inFile.indexOf(column);
        return { column, field, preset: column.preset };
    });
    return {
        name,
        columns: held,
        hasRowid,
        hasSqlNumbers: true,
        rows: (wanted) =>
            readRows(
                database,
                root,
                wanted.map((column) => stored[column] ?? unnamed()),
                !hasRowid,
            ),
    };
}

/** Something in a row that is no column of the table. */
function unnamed(): Stored {
    return { column: { name: "", type: "", affinity: "none" }, preset: null };
}
