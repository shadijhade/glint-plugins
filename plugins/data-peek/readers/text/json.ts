// Opens JSON files: one value a line, several of them, or a single one that has the rows of tables in it.

import type { Item } from "glint";
import { replaced } from "../../data/bytes.ts";
import { cellFrom, endOfValue, type Part, partsOf, realFrom, skipSpace } from "../../data/json.ts";
import { nameAt, unique } from "../../data/names.ts";
import type { Column, Source, Table } from "../../data/table.ts";
import type { Row, Rows } from "../../data/values.ts";
import { say } from "../../words.ts";
import { beginningOf, LONGEST_ROW, own, textsOf } from "./decode.ts";
import { BELOW, elements, foundIn, lines, values, type Walk } from "./walk.ts";

/** The most names that lead to an array whose elements are rows. What is deeper belongs to something else. */
const DEEPEST = 2;

/** The kinds of values that a column has, one bit for each. */
const WHOLE = 1;
const REAL = 2;
const YES_OR_NO = 4;
const TEXT = 8;
const NESTED = 16;

/** How far a file is looked through for its columns. Any row can have one that no other has. */
export type Search = {
    /** The number of rows after which it is enough. */
    readonly most: number;
    /** Hears how many more rows have been looked at. */
    readonly watch: (rows: number) => Promise<void>;
};

/** What a table has: how many rows, and the kinds of values by the names of their columns. */
type Seen = { count: number; hasParts: boolean; readonly kinds: Map<string, number> };

/** What was found in a file: tables by their paths, and lines that aren't JSON. */
type Looked = {
    readonly tables: ReadonlyMap<string, Seen>;
    readonly badLines: readonly number[];
    readonly isAll: boolean;
};

/** How the rows of a file are found again. */
type Way = { readonly item: Item; readonly encoding: string; readonly walk: Walk };

export async function openJson(item: Item, search: Search): Promise<Source> {
    const { encoding, text } = await beginningOf(item);
    const way = { item, encoding, walk: walkOf(item.type, text) };
    const looked = await look(way, search);
    if (looked.tables.size > 0) return sourceOf(way, looked);
    if (looked.badLines.length > 0) throw new Error(say("It isn't JSON"));
    // An object without rows in it is one itself.
    const whole = { ...way, walk: values };
    const alone = way.walk === elements && item.size <= LONGEST_ROW ? await look(whole, search) : looked;
    if (!alone.tables.get("")?.kinds.size) throw new Error(say("There are no tables in it"));
    return sourceOf(whole, alone);
}

function walkOf(type: string, head: string): Walk {
    if (type !== "json") return lines;
    const start = skipSpace(head, 0);
    const isNested = head[start] === "{" || head[start] === "[";
    // Where the first value isn't the only one, each is a row.
    const isAlone = skipSpace(head, endOfValue(head, start)) === head.length;
    return isNested && isAlone ? elements : values;
}

async function look({ item, encoding, walk }: Way, { most, watch }: Search): Promise<Looked> {
    const all = new Map<string, Seen>();
    const badLines: number[] = [];
    let count = 0;
    let isAll = true;
    for await (const piece of foundIn(textsOf(item, encoding), walk)) {
        for (const { path, json, badLine } of piece) {
            if (badLine) badLines.push(badLine);
            else note(all, path, json);
        }
        count += piece.length;
        await watch(piece.length);
        isAll = count < most;
        if (!isAll) break;
    }
    // The elements of the outermost array are rows, whatever they are. Further in, a list of names is no table.
    const isTable = (path: string, { hasParts }: Seen) =>
        path === "" || (hasParts && path.split(BELOW).length <= DEEPEST);
    return { tables: new Map([...all].filter(([path, seen]) => isTable(path, seen))), badLines, isAll };
}

function note(tables: Map<string, Seen>, path: string, json: string): void {
    const seen = tables.get(path) ?? { count: 0, hasParts: false, kinds: new Map<string, number>() };
    if (seen.count === 0) tables.set(path, seen);
    seen.count += 1;
    seen.hasParts ||= json[0] === "{" || json[0] === "[";
    for (const part of partsIn(json)) seen.kinds.set(part.name, (seen.kinds.get(part.name) ?? 0) | kindOf(part.json));
}

/** What a row has, by the names of the columns. */
function partsIn(json: string): readonly Part[] {
    if (json[0] === "{") return partsOf(json);
    if (json[0] === "[") return partsOf(json).map((part, place) => ({ name: nameAt(place), json: part.json }));
    return [{ name: "value", json }];
}

function kindOf(json: string): number {
    switch (json[0]) {
        case "n":
            return 0;
        case "t":
        case "f":
            return YES_OR_NO;
        case '"':
            return TEXT;
        case "{":
        case "[":
            return NESTED;
        default:
            return /[.eE]/.test(json) ? REAL : WHOLE;
    }
}

function typeOf(kinds: number): Pick<Column, "type" | "affinity"> {
    switch (kinds) {
        case WHOLE:
            return { type: "integer", affinity: "integer" };
        case REAL:
        case WHOLE | REAL:
            return { type: "real", affinity: "real" };
        case YES_OR_NO:
            return { type: "boolean", affinity: "boolean" };
        case TEXT:
            return { type: "text", affinity: "text" };
        case NESTED:
            return { type: "json", affinity: "text" };
        case 0:
            return { type: "null", affinity: "none" };
        default:
            return { type: "mixed", affinity: "none" };
    }
}

function sourceOf(way: Way, { tables, badLines, isAll }: Looked): Source {
    const names = unique([...tables.keys()].map((path) => path.slice(path.lastIndexOf(BELOW) + 1)));
    const n = badLines.length;
    return {
        kind: way.walk === lines ? say("JSON lines") : "JSON",
        tables: [...tables].map(([path, seen], index) => tableOf(way, names[index], path, seen, isAll)),
        views: [],
        facts: [[say("Encoding"), way.encoding.toUpperCase()]],
        notes: [
            n > 0 &&
                say("{n} lines aren't JSON and are left out. The first one is line {line}", { n, line: badLines[0] }),
            !isAll && say("Columns that no row at the beginning of the file has are missing here"),
        ].filter((text) => text !== false),
    };
}

function tableOf(way: Way, name: string, path: string, { count, kinds }: Seen, isAll: boolean): Table {
    const keys = [...kinds.keys()];
    const columns = [...kinds].map(([key, seen], place) => ({
        name: key.trim() ? key : nameAt(place),
        ...typeOf(seen),
    }));
    const rows = (wanted: readonly number[]) => {
        const places = wanted.map((column, place) => {
            return [keys[column], { place, isReal: columns[column].affinity === "real" }] as const;
        });
        return readRows(way, path, new Map(places));
    };
    return { name, columns, count: isAll ? count : undefined, rows };
}

/**
 * What is nested, without line breaks. They only stand between the parts of JSON, as those in a text are written \\n.
 */
const onOneLine = (json: string): string => (json.includes("\n") ? replaced(json, /\s*\n\s*/, "") : json);

/** Where a value goes in a row, and whether all numbers of its column are to be read as ones with decimals. */
type Place = { readonly place: number; readonly isReal: boolean };

async function* readRows({ item, encoding, walk }: Way, path: string, places: ReadonlyMap<string, Place>): Rows {
    for await (const piece of foundIn(textsOf(item, encoding), walk)) {
        const rows: Row[] = [];
        for (const found of piece) {
            if (found.path !== path || found.badLine) continue;
            const row: Row = Array(places.size).fill(null);
            for (const part of partsIn(found.json)) {
                const to = places.get(part.name);
                if (!to) continue;
                const json = onOneLine(own(part.json));
                // Only the beginning of the file has been looked at, so that there can be anything further down.
                row[to.place] = to.isReal && /^[-\d]/.test(json) ? realFrom(json) : cellFrom(json);
            }
            rows.push(row);
        }
        // There are none while it goes past other tables, and somebody can stop it then, too.
        yield rows;
    }
}
