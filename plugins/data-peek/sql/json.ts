// What SQL can take out of JSON: `data -> 'name'`, `json_extract(data, '$.list[0]')` and the like.

import { cellFrom, partsOf, textFrom, withoutSpaces } from "../data/json.ts";
import type { Cell } from "../data/values.ts";
import { say } from "../words.ts";
import { numberOf, textOf } from "./numbers.ts";

/** A step into JSON: what a name can mean, the likeliest first, or an element's number. One below 0 is from the end. */
type Step = readonly string[] | number;

/** What stands at a path in JSON, as JSON or as the value that it is. It is `null` when nothing is there. */
export function extract(json: Cell, path: Cell, as: "json" | "value"): Cell {
    const found = find(checked(json), stepsOf(path));
    if (found === undefined) return null;
    const compact = withoutSpaces(found);
    return as === "json" ? { json: compact } : cellFrom(compact);
}

/** The values at several paths: one alone, or else all of them as a list. */
export function extractAll([json, ...paths]: Cell[]): Cell {
    if (paths.length === 1) return extract(json, paths[0], "value");
    const text = checked(json);
    return { json: withoutSpaces(`[${paths.map((path) => find(text, stepsOf(path)) ?? "null").join(",")}]`) };
}

/** How many elements the list has that stands there. Anything else has none. */
export function lengthOfList([json, path = "$"]: Cell[]): Cell {
    const found = find(checked(json), stepsOf(path));
    if (found === undefined) return null;
    return found[0] === "[" ? BigInt(partsOf(found).length) : 0n;
}

export function typeOfJson([json, path = "$"]: Cell[]): Cell {
    const found = find(checked(json), stepsOf(path));
    if (found === undefined) return null;
    const value = cellFrom(found);
    if (value === null || typeof value === "boolean") return String(value);
    if (typeof value === "string") return "text";
    if (typeof value === "bigint") return "integer";
    if (found[0] === "[") return "array";
    return found[0] === "{" ? "object" : "real";
}

export function isJson(text: string): boolean {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}

/** The last JSON that was checked. A question often takes several things out of the same. */
let known: { readonly from: Cell; readonly json: string } | undefined;

function checked(from: Cell): string {
    if (known && known.from === from) return known.json;
    const json = textOf(from).trim();
    if (!isJson(json)) throw new Error(say("“{text}” is no JSON", { text: json.slice(0, 40) }));
    known = { from, json };
    return json;
}

function find(json: string, steps: readonly Step[]): string | undefined {
    let found: string | undefined = json;
    for (const step of steps) {
        const isList = found[0] === "[";
        if (isList !== (typeof step === "number") || (!isList && found[0] !== "{")) return undefined;
        const parts = partsOf(found);
        const named = (wanted: string) => parts.find(({ name }) => name === wanted);
        const part = typeof step === "number" ? parts.at(step) : step.map(named).find(Boolean);
        if (!part) return undefined;
        found = part.json;
    }
    return found;
}

const STEP = /\.(?:"((?:[^"\\]|\\.)*)"|([^.["]+))|\[(\d+)\]|\[#(-\d+)?\]/y;

/** The steps of a path such as `$.orders[0].total`. After `->` it can also be only a name, a number or `[0]`. */
function stepsOf(path: Cell): Step[] {
    if (typeof path !== "string") return [Number(numberOf(path))];
    if (path.startsWith("[") && path.endsWith("]")) return stepsOf(`$${path}`);
    if (!path.startsWith("$")) return [[path]];
    const steps: Step[] = [];
    STEP.lastIndex = 1;
    while (STEP.lastIndex < path.length) {
        const step = STEP.exec(path);
        if (!step) {
            const example = "$.orders[0].total";
            throw new Error(say("“{path}” is no path in JSON. One looks like {example}", { path, example }));
        }
        const [, quoted, name, index, fromEnd = "0"] = step;
        if (name !== undefined) steps.push([name]);
        else if (quoted !== undefined) steps.push(namesIn(quoted));
        else if (index !== undefined) steps.push(Number(index));
        // #-1 is the last element, and # the place behind it, where there is none.
        else steps.push(Number(fromEnd) || Infinity);
    }
    return steps;
}

/** What a name between quotes can be. It is written as in JSON, but somebody can mean a \ that stands there alone. */
function namesIn(quoted: string): string[] {
    const json = `"${quoted}"`;
    return isJson(json) ? [textFrom(json), quoted] : [quoted];
}
