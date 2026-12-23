// Reads XML, as far as servers write it in their answers. What isn't in order is an error, and so is a page in HTML.

import { say } from "./words.ts";

/** An element. Its name is without the prefix: what the servers are asked for has no two things of one name. */
export interface Element {
    name: string;
    children: Element[];
    /** The text right in it. */
    text: string;
}

/**
 * A comment, an instruction, a text as it is, the end of an element, its begin with its attributes, or the text between
 * those.
 */
const PART =
    /<!--[^]*?-->|<\?[^]*?\?>|<!\[CDATA\[([^]*?)\]\]>|<\/([^\s<>/]+)\s*>|<([^\s<>/!?]+)(?:\s+[^\s<>/=]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(\/?)>|[^<]+/gy;

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** The outermost element of a `text`. */
export function readXml(text: string): Element {
    const document = elementOf("");
    /** The elements that have begun and not ended yet, with their names as they are written. */
    const open = [{ written: "", element: document }];
    let end = 0;
    for (const part of text.matchAll(PART)) {
        const [all, asItIs, ends, begins, isEmpty] = part;
        end = part.index + all.length;
        const { written, element } = open[open.length - 1];
        if (begins) {
            const child = elementOf(begins.slice(begins.indexOf(":") + 1));
            element.children.push(child);
            if (!isEmpty) open.push({ written: begins, element: child });
        } else if (ends) {
            if (ends !== written) throw broken();
            open.pop();
        } else if (asItIs !== undefined) {
            element.text += asItIs;
        } else if (!all.startsWith("<")) {
            element.text += plain(all);
        }
    }
    const [root, another] = document.children;
    if (end < text.length || open.length > 1 || !root || another || document.text.trim()) throw broken();
    return root;
}

const elementOf = (name: string): Element => ({ name, children: [], text: "" });

const broken = () => new Error(say("The server's answer can't be read"));

/** A text with the letters that its entities stand for. */
function plain(text: string): string {
    return text.replace(/&([^;&]*;?)/g, (_, name: string) => {
        const [, hex, decimal] = /^#(?:x([\da-f]+)|(\d+));$/i.exec(name) ?? [];
        const code = hex ? parseInt(hex, 16) : Number(decimal);
        const letter = code <= 0x10ffff ? String.fromCodePoint(code) : ENTITIES[name.replace(/;$/, "")];
        if (!name.endsWith(";") || letter === undefined) throw broken();
        return letter;
    });
}

/** The elements of this `name` that are right in `element`. */
export const childrenOf = (element: Element, name: string) => element.children.filter((child) => child.name === name);

/** The text at the end of a way of `names` below `element`. It is empty where there is none. */
export function textAt(element: Element | undefined, ...names: string[]): string {
    const last = names.reduce((found, name) => found?.children.find((child) => child.name === name), element);
    return last?.text.trim() ?? "";
}
