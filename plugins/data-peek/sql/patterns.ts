// The patterns of LIKE and GLOB.

import { say } from "../words.ts";

/**
 * Something in a pattern: the end of what fits it at a place in the text, or -1. A `text` is all that fits, if there is
 * one.
 */
type Element = { readonly text?: string; readonly endAt: (text: string, at: number) => number };

/** Any number of any characters. */
const MANY = "many";

type Pattern = (Element | typeof MANY)[];

/**
 * A text in small letters, each of which depends only on its own capital. JavaScript makes another one of Σ at the end
 * of a word, and two of İ.
 */
const inSmall = (text: string): string => text.replaceAll("İ", "i").toLowerCase().replaceAll("ς", "σ");

/** Says of texts whether they are LIKE the pattern. Capitals and small letters are the same. */
export function likeness(pattern: string, escape?: string): (text: string) => boolean {
    if (escape !== undefined && [...escape].length !== 1) throw new Error(say("ESCAPE takes one character"));
    const elements: Pattern = [];
    const characters = [...pattern];
    for (let at = 0; at < characters.length; at += 1) {
        const character = characters[at];
        if (character === escape && at + 1 < characters.length) {
            at += 1;
            addText(elements, inSmall(characters[at]));
        } else if (character === "%") elements.push(MANY);
        else if (character === "_") elements.push(ONE);
        else addText(elements, inSmall(character));
    }
    const fits = fitting(elements);
    return (text) => fits(inSmall(text));
}

/** Says of texts whether they fit a pattern as for files: `*`, `?` and `[a-z]`. */
export function globbing(pattern: string): (text: string) => boolean {
    const elements: Pattern = [];
    const characters = [...pattern];
    for (let at = 0; at < characters.length; at += 1) {
        const character = characters[at];
        // A ] at the beginning of a set is one of its characters.
        const end = character === "[" ? characters.indexOf("]", at + (characters[at + 1] === "^" ? 3 : 2)) : -1;
        if (end > 0) {
            elements.push(oneOf(characters.slice(at + 1, end)));
            at = end;
        } else if (character === "*") elements.push(MANY);
        else if (character === "?") elements.push(ONE);
        else addText(elements, character);
    }
    return fitting(elements);
}

function addText(elements: Pattern, character: string): void {
    const last = elements.at(-1);
    const before = last === MANY ? undefined : last?.text;
    const text = (before ?? "") + character;
    if (before !== undefined) elements.pop();
    elements.push({ text, endAt: (other, at) => (other.startsWith(text, at) ? at + text.length : -1) });
}

const ONE: Element = { endAt: (text, at) => (at < text.length ? at + widthAt(text, at) : -1) };

/** How many halves the character at this place has. */
const widthAt = (text: string, at: number) => ((text.codePointAt(at) ?? 0) > 0xffff ? 2 : 1);

/** One character of a set such as `a-z_`, or any other one if it begins with `^`. */
function oneOf(set: string[]): Element {
    const isOther = set[0] === "^";
    const characters = isOther ? set.slice(1) : set;
    const ranges: [from: string, to: string][] = [];
    for (let at = 0; at < characters.length; at += 1) {
        const isRange = characters[at + 1] === "-" && at + 2 < characters.length;
        ranges.push([characters[at], characters[isRange ? at + 2 : at]]);
        if (isRange) at += 2;
    }
    const codes = ranges.map(([from, to]) => [from.codePointAt(0) ?? 0, to.codePointAt(0) ?? 0]);
    return {
        endAt(text, at) {
            const code = text.codePointAt(at);
            if (code === undefined) return -1;
            const isIn = codes.some(([from, to]) => code >= from && code <= to);
            return isIn === isOther ? -1 : at + widthAt(text, at);
        },
    };
}

/** Goes through a text and a pattern side by side. Where they part, the last `many` takes one character more. */
function fitting(elements: Pattern): (text: string) => boolean {
    return (text) => {
        let at = 0;
        let index = 0;
        let behindMany = -1;
        let from = 0;
        for (;;) {
            const element = elements[index];
            if (element === MANY) {
                index += 1;
                if (index === elements.length) return true;
                behindMany = index;
                from = at;
                continue;
            }
            const end = element ? element.endAt(text, at) : -1;
            if (end >= 0) {
                at = end;
                index += 1;
                continue;
            }
            if (!element && at === text.length) return true;
            if (behindMany < 0 || from >= text.length) return false;
            from = nextPlace(text, from + widthAt(text, from), elements[behindMany]);
            if (from < 0) return false;
            at = from;
            index = behindMany;
        }
    };
}

/** Where a text can go on that has to have this element somewhere behind `from`. */
function nextPlace(text: string, from: number, element: Element | typeof MANY): number {
    return element !== MANY && element.text !== undefined ? text.indexOf(element.text, from) : from;
}
