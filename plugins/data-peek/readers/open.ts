// Opens any file that has tables in it, and says of others what is wrong with them.

import type { Item } from "glint";
import { asBroken, guarded } from "../data/broken.ts";
import { NO_TEXT, utf8From, viewOf } from "../data/bytes.ts";
import { shortName } from "../data/names.ts";
import type { Source, Table } from "../data/table.ts";
import { say } from "../words.ts";
import { openArrow } from "./arrow/open.ts";
import { openParquet } from "./parquet/open.ts";
import { openSqlite } from "./sqlite/open.ts";
import { openCsv } from "./text/csv.ts";
import { openJson, type Search } from "./text/json.ts";

/** How many bytes tell what kind of file it is, and whether it can be one that is encrypted. */
const HEAD = 4096;

/** Opens a file. If it has a single table without a name, that is called as the file is. */
export async function openSource(item: Item, search: Search, name = shortName(item.stem)): Promise<Source> {
    if (item.size === 0) throw new Error(say("There is nothing in this file"));
    try {
        const source = await openerOf(item, await item.bytes(0, HEAD))(item, search);
        const tables = source.tables.filter(({ columns }) => columns.length > 0);
        // A note says why something in it isn't shown.
        if (tables.length + source.views.length === 0)
            throw new Error(source.notes.at(-1) ?? say("There are no tables in it"));
        return { ...source, tables: tables.map((table) => carefully({ ...table, name: table.name || name })) };
    } catch (error) {
        throw asBroken(error);
    }
}

/** Has the rows of a table end with a sentence where the file turns out to be broken. */
const carefully = (table: Table): Table => ({ ...table, rows: (columns) => guarded(table.rows(columns)) });

type Opener = (item: Item, search: Search) => Promise<Source>;

/** The types of files that are written as texts. */
const TEXTS = ["csv", "tsv", "json", "jsonl", "ndjson"];

/** What is in the file goes before what it is called, as people rename files. */
function openerOf({ type }: Item, head: Uint8Array): Opener {
    const mark = utf8From(head.subarray(0, 16));
    if (mark === "SQLite format 3\0") return openSqlite;
    // The first column of a text can be called PARENT. In Parquet and Arrow files, bytes that no text has follow.
    const isText = TEXTS.includes(type) && mark.search(NO_TEXT) < 0;
    if (!isText && /^PAR[1E]/.test(mark)) return openParquet;
    // A stream begins with a mark of four bytes, or with the length of its first message in older ones.
    const isStream = head.length > 8 && viewOf(head).getUint32(0, true) === 0xffffffff;
    if (isStream || (!isText && /^(?:ARROW1|FEA1)/.test(mark))) return openArrow;
    switch (type) {
        case "csv":
        case "tsv":
            return openCsv;
        case "jsonl":
        case "ndjson":
        case "json":
            return openJson;
        case "parquet":
            throw new Error(say("This is no {kind} file", { kind: "Parquet" }));
        case "arrow":
        case "feather":
        case "ipc":
            return openArrow;
        default:
            throw new Error(
                isRandom(head)
                    ? say("This SQLite database is encrypted, or it is something else")
                    : say("This is no SQLite database"),
            );
    }
}

/** Whether every byte comes about as often as the others. Such a beginning is encrypted, or packed. */
const isRandom = (bytes: Uint8Array): boolean => new Set(bytes).size > 240;
