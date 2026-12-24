// Puts the tags of HTML into one another. Mail is full of tags that nobody closed, or that were closed in a wrong order.

import { type Attributes, tokensIn } from "./tokens.ts";

export interface Element {
    readonly name: string;
    readonly attributes: Attributes;
    readonly children: Node[];
}

/** A tag with what is in it, or a text. */
export type Node = Element | string;

/** They have nothing in them, and nobody closes them. */
export const EMPTY = ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "wbr"];

const CELLS = ["td", "th"];
const GROUPS = ["thead", "tbody", "tfoot"];

/** The tags that end what is open of `ends`, as few people close those. What is outside of `within` stays open. */
const ENDING: readonly { names: readonly string[]; ends: readonly string[]; within: readonly string[] }[] = [
    { names: ["li"], ends: ["li"], within: ["ul", "ol", ...CELLS] },
    { names: ["dt", "dd"], ends: ["dt", "dd"], within: ["dl", ...CELLS] },
    { names: CELLS, ends: CELLS, within: ["table"] },
    { names: ["tr"], ends: ["tr", ...CELLS], within: ["table"] },
    { names: GROUPS, ends: ["tr", ...CELLS, ...GROUPS], within: ["table"] },
];

/** A paragraph ends where one of these begins. */
const ENDS_PARAGRAPH = new Set(
    `address article aside blockquote center div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre
    section table td th tr ul`.split(/\s+/),
);

/** How deep the tags can be in one another, so that who goes through them never runs out of room. */
const DEEPEST = 100;

/** The most tags of a message. A page couldn't show nearly as many. */
const MOST = 300_000;

export function treeOf(html: string): Node[] {
    const root: Element = { name: "", attributes: new Map(), children: [] };
    const open = [root];
    let count = 0;
    for (const token of tokensIn(html)) {
        if (token.kind === "close") {
            close(open, token.name);
            continue;
        }
        if (token.kind === "text") {
            if (token.text.trim()) endHead(open);
            open[open.length - 1].children.push(token.text);
            continue;
        }
        count += 1;
        if (count > MOST) break;
        endOthers(open, token.name);
        const { name, attributes } = token;
        const element = { name, attributes, children: [] };
        open[open.length - 1].children.push(element);
        if (!token.isClosed && !EMPTY.includes(name) && open.length < DEEPEST) open.push(element);
    }
    return root.children;
}

const OF_HEAD = ["base", "link", "meta", "noscript", "object", "script", "style", "title", "xml"];

/** What is above a page isn't shown. Where nobody closed that, it ends with the first thing that there is to see. */
function endHead(open: Element[]): void {
    if (open[open.length - 1].name === "head") open.pop();
}

/** Closes what ends where a tag with this `name` begins. */
function endOthers(open: Element[], name: string): void {
    if (!OF_HEAD.includes(name)) endHead(open);
    if (open[open.length - 1].name === "p" && ENDS_PARAGRAPH.has(name)) open.pop();
    const ending = ENDING.find(({ names }) => names.includes(name));
    if (!ending) return;
    for (let at = open.length - 1; at > 0 && !ending.within.includes(open[at].name); at -= 1) {
        if (ending.ends.includes(open[at].name)) open.length = at;
    }
}

/** What stands in a cell doesn't close what is outside of it. */
const KEEPS = ["table", ...CELLS];

function close(open: Element[], name: string): void {
    const isOfTable = name === "table" || name === "tr" || CELLS.includes(name) || GROUPS.includes(name);
    for (let at = open.length - 1; at > 0; at -= 1) {
        if (open[at].name === name) {
            open.length = at;
            return;
        }
        if (isOfTable ? open[at].name === "table" : KEEPS.includes(open[at].name)) return;
    }
}
