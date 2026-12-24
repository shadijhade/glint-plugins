// People in a mail: the senders and receivers that stand in its head (RFC 5322).

import { visible } from "../bytes/names.ts";
import { decoded } from "./encoded.ts";

/** Somebody with a name, an address or both. What is missing is empty. */
export interface Person {
    readonly name: string;
    readonly address: string;
}

/** What stands in a field up to a comma, a semicolon or a colon. */
interface Entry {
    /** What stands outside of the brackets. */
    words: string;
    /** Whether a part of that was in quotes. */
    isQuoted: boolean;
    /** What stands in "<" and ">". */
    address?: string;
    /** What stands in "(" and ")". */
    comment: string;
    end: string;
}

/**
 * The people in a field: `Anna Berg <anna@example.com>, "Lind, Per" <per@example.com>, ben@example.com (Ben)`. A group
 * with nobody in it, as `undisclosed-recipients:;`, is there by its name.
 */
export function peopleIn(field: string): Person[] {
    const people: Person[] = [];
    let group = "";
    // Without quotes, "Berg, Anna <anna@example.com>" falls apart at the comma. The first half waits for the second one.
    let half = "";
    for (const { words, isQuoted, address, comment, end } of entriesIn(field)) {
        let name = words.replace(/\s+/g, " ").trim();
        if (half && address !== undefined && name && !isQuoted) name = `${half}, ${name}`;
        else if (half) people.push(personOf(half));
        half = "";
        if (address !== undefined) people.push(personOf(name || comment, address));
        else if (name.includes("@")) people.push(personOf(comment, name));
        else if (end === "," && !isQuoted) half = name;
        else if (end === ":") {
            group = name;
            continue;
        } else if (name || (group && end === ";")) people.push(personOf(name || group));
        group = "";
    }
    return half ? [...people, personOf(half)] : people;
}

function entriesIn(field: string): Entry[] {
    const nothing = (): Entry => ({ words: "", isQuoted: false, comment: "", end: "" });
    const entries = [nothing()];
    for (let at = 0; at < field.length; at += 1) {
        const sign = field[at];
        const entry = entries[entries.length - 1];
        if (sign === '"') {
            const end = endOf(field, at + 1, '"');
            entry.words += field.slice(at + 1, end).replace(/\\(.)/g, "$1");
            entry.isQuoted = true;
            at = end;
        } else if (sign === "(") {
            const end = endOf(field, at + 1, ")");
            entry.comment = field.slice(at + 1, end);
            at = end;
        } else if (sign === "<") {
            const end = endOf(field, at + 1, ">");
            entry.address = field.slice(at + 1, end);
            at = end;
        } else if (/[,;:]/.test(sign)) {
            entry.end = sign;
            entries.push(nothing());
        } else entry.words += sign;
    }
    return entries;
}

/** Where the `sign` stands that closes what began before `from`. In quotes and comments, what is behind "\" is plain. */
function endOf(field: string, from: number, sign: string): number {
    /** Only comments can stand in one another. */
    let depth = 0;
    for (let at = from; at < field.length; at += 1) {
        if (field[at] === "\\" && sign !== ">") at += 1;
        else if (field[at] === sign && depth === 0) return at;
        else if (field[at] === sign) depth -= 1;
        else if (field[at] === "(" && sign === ")") depth += 1;
    }
    return field.length;
}

/** Somebody by what is written of them. Outlook has some names in quotes of its own: `"'Anna Berg'"`. */
export function personOf(name: string, address = ""): Person {
    const plain = visible(decoded(name)).replace(/^'(.*)'$/, "$1");
    const at = visible(address).replace(/^mailto:/i, "");
    return { name: plain === at ? "" : plain, address: at };
}

/** "Anna Berg <anna@example.com>", or what there is of it. */
export const inFull = ({ name, address }: Person): string =>
    name && address ? `${name} <${address}>` : name || address;

/** The name, or the address where there is none. */
export const inShort = ({ name, address }: Person): string => name || address;
