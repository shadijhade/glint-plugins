// The columns of an Arrow file.

import { broken } from "../../data/broken.ts";
import { type Flat, listIn, numberAt, numberIn, tableIn, tablesIn, textIn } from "./flat.ts";
import { integer, type Kind, kindOf, type Layout, UUID } from "./types.ts";

export type Field = Kind & {
    readonly name: string;
    /** The fields in it, if it is nested. */
    readonly fields: readonly Field[];
    /** Where its values are, if the rows have only their places in a dictionary. */
    readonly dictionary?: { readonly id: number; readonly places: Layout };
};

/** The number of the type for whole numbers. */
const INTEGER = 2;

/** How many fields are in a type, for those of which each has the same number of them. */
const FIELDS: Readonly<Record<number, number>> = { 12: 1, 16: 1, 17: 1, 21: 1, 22: 2, 25: 1, 26: 1 };

export function fieldOf(table: Flat): Field {
    const name = textIn(table, 0);
    const fields = tablesIn(table, 5).map(fieldOf);
    const type = tableIn(table, 3) ?? table;
    const number = numberIn(table, 2, 1);
    const extension = tablesIn(table, 6).find((pair) => textIn(pair, 0) === "ARROW:extension:name");
    const isUuid = extension && textIn(extension, 1) === "arrow.uuid";
    const kind = isUuid ? UUID : (nestedKindOf(number, type, fields) ?? kindOf(number, type));
    const encoding = tableIn(table, 4);
    if (!encoding) return { name, fields, ...kind };
    const index = tableIn(encoding, 1);
    const { layout: places } = index ? kindOf(INTEGER, index) : integer(32, true);
    return { name, fields, ...kind, dictionary: { id: numberIn(encoding, 0, 8), places } };
}

/** The types with other fields in them, by their numbers in the format. */
function nestedKindOf(number: number, type: Flat, fields: readonly Field[]): Kind | undefined {
    if (number in FIELDS && fields.length !== FIELDS[number]) throw broken();
    const types = fields.map((field) => field.type).join(", ");
    const nested = (name: string, layout: Layout): Kind => ({ type: `${name}<${types}>`, affinity: "text", layout });
    switch (number) {
        case 12:
            return nested("list", { kind: "list", width: 4 });
        case 13: {
            const parts = fields.map((field) => `${field.name}: ${field.type}`).join(", ");
            return { type: `struct<${parts}>`, affinity: "text", layout: { kind: "struct" } };
        }
        case 14: {
            const { length, start } = listIn(type, 1);
            const numbers = Array.from({ length }, (_, index) => numberAt(type.view, start + index * 4, 4));
            const isDense = numberIn(type, 0, 2) === 1;
            // Without a list, the numbers are the places.
            return nested("union", { kind: "union", isDense, numbers: length ? numbers : [...fields.keys()] });
        }
        case 16:
            return nested("list", { kind: "fixedList", length: numberIn(type, 0, 4) });
        case 17: {
            // Its items have a key and a value.
            const [{ fields: parts, dictionary }] = fields;
            if (parts.length !== 2 || dictionary) throw broken();
            const type = `map<${parts.map((part) => part.type).join(", ")}>`;
            return { type, affinity: "text", layout: { kind: "map", width: 4 } };
        }
        case 21:
            return nested("list", { kind: "list", width: 8 });
        case 22: {
            // The first field says where each value of the second one ends.
            const [, values] = fields;
            return { type: values.type, affinity: values.affinity, layout: { kind: "runs" } };
        }
        case 25:
            return nested("list", { kind: "listViews", width: 4 });
        case 26:
            return nested("list", { kind: "listViews", width: 8 });
    }
}
