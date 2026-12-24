// Reads HTML as a text: its paragraphs, lists, quotes and tables. How they are laid out, and all that would be fetched
// or run, stays behind.

import { type Block, DEEPEST, type Look, type Span, wordsOf } from "../text/blocks.ts";
import { linkTo } from "../text/links.ts";
import { readPlain } from "../text/plain.ts";
import { isUnseen, partsOf, styleOf } from "./seen.ts";
import { tableIn } from "./tables.ts";
import type { Attributes } from "./tokens.ts";
import type { Element, Node } from "./tree.ts";

/** What is around the tag that is read. */
interface Around {
    readonly look: Look;
    /** How many lists and quotes it is in. */
    readonly depth: number;
    /** Whether a picture with this source is in the message itself. */
    readonly isInside: (source: string) => boolean;
}

/** What was read so far: the blocks, and the paragraph that isn't at its end yet. */
interface Flow {
    readonly blocks: Block[];
    spans: Span[];
    /** The last sign of the paragraph. */
    end: string;
}

/** What HTML says. Of the pictures there are those that are in the message, as `isInside` knows by their sources. */
export const readHtml = (nodes: readonly Node[], isInside: Around["isInside"]): Block[] =>
    blocksIn(nodes, { look: {}, depth: 0, isInside });

function blocksIn(nodes: readonly Node[], around: Around): Block[] {
    const flow: Flow = { blocks: [], spans: [], end: "" };
    read(nodes, around, flow);
    endParagraph(flow);
    return flow.blocks;
}

function read(nodes: readonly Node[], around: Around, flow: Flow): void {
    for (const node of nodes) {
        if (typeof node === "string") addText(flow, node.replace(/[ \t\r\n\f]+/g, " "), around.look);
        else if (!isUnseen(node)) readElement(node, around, flow);
    }
}

/** What stands on lines of its own. */
const LINES = new Set(
    `address article aside caption center dd details dialog div dl dt fieldset figcaption figure footer form header
    legend li main nav p section summary td th tr`.split(/\s+/),
);

function readElement(element: Element, around: Around, flow: Flow): void {
    const { name, attributes, children } = element;
    const inside = { ...around, look: lookOf(element, around.look) };
    if (name === "br") addText(flow, "\n", {});
    else if (name === "img" && !isShown(attributes, around)) addText(flow, attributes.get("alt") ?? "", around.look);
    else if (LINES.has(name)) {
        const end = isParagraph(element) ? endParagraph : endLine;
        end(flow);
        read(children, inside, flow);
        end(flow);
    } else {
        const blocks = blocksOf(element, inside);
        if (!blocks) return read(children, inside, flow);
        endParagraph(flow);
        for (const block of blocks) flow.blocks.push(block);
    }
}

/** What a tag stands for that is more than a part of a paragraph. */
function blocksOf(element: Element, around: Around): Block[] | undefined {
    const { name, children } = element;
    const deeper = { ...around, depth: around.depth + 1 };
    if (name === "hr") return [{ kind: "line" }];
    if (name === "img") return [pictureIn(element.attributes)];
    if (name === "table") return tableIn(element, (cell) => blocksIn([cell], around));
    if (name === "pre") return readPlain(textIn(children));
    if (/^h[1-6]$/.test(name)) return blocksIn(children, around).map((block) => asHeading(block, Number(name[1])));
    if (around.depth === DEEPEST) return undefined;
    if (name === "ul" || name === "ol") return listIn(element, deeper);
    if (name !== "blockquote") return undefined;
    const blocks = blocksIn(children, deeper);
    return blocks.length > 0 ? [{ kind: "quote", blocks }] : [];
}

/** Outlook writes each line as a paragraph without room around it, and an empty one where there is a gap. */
const isParagraph = ({ name, attributes }: Element): boolean =>
    name === "p" && !/\b(Mso|PlainText)/.test(attributes.get("class") ?? "") && !/;margin:0/.test(styleOf(attributes));

const textIn = (nodes: readonly Node[]): string =>
    nodes.map((node) => (typeof node === "string" ? node : node.name === "br" ? "\n" : textIn(node.children))).join("");

const asHeading = (block: Block, level: number): Block =>
    block.kind === "paragraph" ? { kind: "heading", level, spans: block.spans } : block;

function listIn({ name, attributes, children }: Element, around: Around): Block[] {
    const items = partsOf(children, "li")
        .map((item) => blocksIn([item], around))
        .filter((blocks) => blocks.length > 0);
    const start = Number(attributes.get("start") ?? 1);
    const first = start >= 0 && start < 1e6 ? Math.trunc(start) : 1;
    return items.length > 0 ? [{ kind: "list", first: name === "ol" ? first : undefined, items }] : [];
}

function lookOf({ name, attributes }: Element, around: Look): Look {
    const style = styleOf(attributes);
    const [, weight] = /;font-weight:(\w+)/.exec(style) ?? [];
    return {
        isBold: weight ? /^(bold|[6-9]00)$/.test(weight) : around.isBold || /^(b|strong|th)$/.test(name),
        isItalic: around.isItalic || /^(i|em|cite|dfn|var)$/.test(name) || style.includes(";font-style:italic"),
        isStruck: around.isStruck || /^(s|strike|del)$/.test(name) || style.includes("line-through"),
        isCode: around.isCode || /^(code|tt|kbd|samp)$/.test(name),
        link: name === "a" ? linkTo(attributes.get("href") ?? "") : around.link,
    };
}

/** Pictures that are smaller than this, in pixels, are signs in a text or beside an address. */
const SMALLEST = 50;

const sourceOf = (attributes: Attributes): string => (attributes.get("src") ?? "").trim();

/** Whether there is something to see. For all others stands what they are called, as in a mail program. */
function isShown(attributes: Attributes, { isInside }: Around): boolean {
    const source = sourceOf(attributes);
    return (/^data:image\//i.test(source) || isInside(source)) && (widthOf(attributes) ?? SMALLEST) >= SMALLEST;
}

const pictureIn = (attributes: Attributes): Block => ({
    kind: "picture",
    source: sourceOf(attributes),
    alt: attributes.get("alt")?.trim() ?? "",
    width: widthOf(attributes),
});

function widthOf(attributes: Attributes): number | undefined {
    const [, width] =
        /;width:(\d{1,5})px/.exec(styleOf(attributes)) ?? /^(\d{1,5})(px)?$/.exec(attributes.get("width") ?? "") ?? [];
    return width ? Number(width) : undefined;
}

/** Adds to the paragraph. Two spaces are as good as one, and one at the start of a line is none. */
function addText(flow: Flow, text: string, look: Look): void {
    const isAfterSpace = " \n".includes(flow.end);
    const added = isAfterSpace && text.startsWith(" ") ? text.slice(1) : text;
    if (!added) return;
    const last = flow.spans.at(-1);
    if (last && isSameLook(last, look)) flow.spans[flow.spans.length - 1] = { ...last, text: last.text + added };
    else flow.spans.push({ ...look, text: added });
    flow.end = added.slice(-1);
}

const isSameLook = (one: Look, other: Look): boolean =>
    one.link === other.link &&
    Boolean(one.isBold) === Boolean(other.isBold) &&
    Boolean(one.isItalic) === Boolean(other.isItalic) &&
    Boolean(one.isStruck) === Boolean(other.isStruck) &&
    Boolean(one.isCode) === Boolean(other.isCode);

function endLine(flow: Flow): void {
    if (flow.end && flow.end !== "\n") addText(flow, "\n", {});
}

/** What nobody sees in a line, so that it is an empty one. */
const BLANK = /^[\s\xad\u034f\u200b-\u200f\u2060]*$/;

/** Ends the paragraph. Where a line in it is empty, there are two of them. */
function endParagraph(flow: Flow): void {
    let lines: Span[][] = [];
    const finish = () => {
        if (lines.length > 0) flow.blocks.push({ kind: "paragraph", spans: lines.flat() });
        lines = [];
    };
    for (const line of linesOf(flow.spans)) {
        if (BLANK.test(wordsOf(line))) finish();
        else lines.push(lines.length > 0 ? [{ text: "\n" }, ...line] : line);
    }
    finish();
    flow.spans = [];
    flow.end = "";
}

function linesOf(spans: readonly Span[]): Span[][] {
    const lines: Span[][] = [[]];
    for (const span of spans) {
        for (const [at, text] of span.text.split("\n").entries()) {
            if (at > 0) lines.push([]);
            if (text) lines[lines.length - 1].push({ ...span, text });
        }
    }
    return lines.map(withoutSpace);
}

/** At the end of a line, a space is as good as none. */
function withoutSpace(line: Span[]): Span[] {
    const last = line.at(-1);
    if (!last?.text.endsWith(" ")) return line;
    const text = last.text.slice(0, -1);
    return [...line.slice(0, -1), ...(text ? [{ ...last, text }] : [])];
}
