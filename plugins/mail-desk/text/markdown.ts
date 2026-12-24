// Writes a text as Markdown for a page. What a stranger wrote is escaped, so that it means only itself.

import { bytesOf } from "../bytes/bytes.ts";
import { revealed } from "../bytes/names.ts";
import type { Block, Look, Shown, Span } from "./blocks.ts";
import { indented } from "./lines.ts";

/** Markdown has no pictures on a page, so they stand between the texts. */
export type Piece = string | Shown;

/** The most bytes that are put into one text. Glint lets one of more than 16 KB scroll by itself, apart from the page. */
const MOST = 14_000;

export function piecesOf(blocks: readonly Block[]): Piece[] {
    const pieces: Piece[] = [];
    let texts: string[] = [];
    let size = 0;
    const finish = () => {
        if (texts.length > 0) pieces.push(texts.join("\n\n"));
        texts = [];
        size = 0;
    };
    for (const piece of blocks.flatMap(piecesIn)) {
        const isText = typeof piece === "string";
        const added = isText ? bytesOf(piece).length + 2 : 0;
        if (!isText || size + added > MOST) finish();
        if (isText) texts.push(piece);
        else pieces.push(piece);
        size += added;
    }
    finish();
    return pieces;
}

function piecesIn(block: Block): Piece[] {
    switch (block.kind) {
        case "picture":
            return [block];
        case "paragraph":
            return [inline(block.spans)];
        case "heading":
            // The page has a title already, and what is in the text stands below it.
            return [`${"#".repeat(Math.min(block.level + 2, 6))} ${inOneLine(block.spans)}`];
        case "quote":
            return piecesOf(block.blocks).map((piece) => (typeof piece === "string" ? indented(piece, "> ") : piece));
        case "list":
            return listOf(block.items, block.first);
        case "table":
            return [tableOf(block.rows)];
        case "code":
            return [fenced(revealed(block.text))];
        case "line":
            return ["---"];
    }
}

function listOf(items: readonly (readonly Block[])[], first: number | undefined): Piece[] {
    const pieces = items.map(piecesOf);
    const points = pieces.map((pieces, at) => {
        const mark = first === undefined ? "- " : `${first + at}. `;
        const text = pieces.filter((piece) => typeof piece === "string").join("\n\n");
        return indented(text, " ".repeat(mark.length), mark);
    });
    return [points.join("\n"), ...pieces.flat().filter((piece) => typeof piece !== "string")];
}

function tableOf(rows: readonly (readonly (readonly Span[])[])[]): string {
    const lines = rows.map((cells) => `| ${cells.map(inOneLine).join(" | ")} |`);
    return [lines[0], `|${" --- |".repeat(rows[0].length)}`, ...lines.slice(1)].join("\n");
}

const inOneLine = (spans: readonly Span[]): string =>
    inline(spans.map((span) => ({ ...span, text: span.text.replaceAll("\n", " ") })));

function inline(spans: readonly Span[]): string {
    const parts: string[] = [];
    let last = "";
    for (const [at, span] of spans.entries()) {
        const { text, link, isCode } = span;
        const words = text.trim();
        const begin = text.indexOf(words);
        const before = text.slice(0, begin);
        const after = text.slice(begin + words.length);
        const next = after || (spans[at + 1]?.text ?? "");
        const marks = link || canMark(before.slice(-1) || last, words, next) ? marksOf(span) : "";
        const inside = marks + (isCode ? inTicks(revealed(words)) : escaped(words)) + mirrored(marks);
        const part = !words || !link ? inside : `[${inside}](<${link}>)`;
        parts.push(escaped(before), words && part, escaped(after));
        last = after.slice(-1) || (words && part.slice(-1)) || before.slice(-1) || last;
    }
    return parts.join("").replaceAll("\n", "\\\n");
}

const marksOf = ({ isBold, isItalic, isStruck }: Look): string =>
    (isStruck ? "~~" : "") + (isBold ? "**" : "") + (isItalic ? "*" : "");

const mirrored = (marks: string): string => Array.from(marks).reverse().join("");

/** Whether Markdown takes stars around the `words` for marks and not for stars, with this before and behind them. */
function canMark(before: string, words: string, after: string): boolean {
    const opens = /^(|\s)$/.test(before) || (!/[*~]/.test(before) && (isSign(before) || !isSign(words.slice(0, 2))));
    return opens && (/^(\s|$)/.test(after) || isSign(after.slice(0, 2)) || !isSign(words.slice(-1)));
}

const isSign = (text: string): boolean => /^[\p{P}\p{S}]/u.test(text);

/** All signs are escaped, whether Markdown has a meaning for them or not. */
const escaped = (text: string): string => revealed(text).replace(/[!-/:-@[-`{-~]/g, "\\$&");

function inTicks(text: string): string {
    const ticks = "`".repeat(longestRun(text) + 1);
    return `${ticks} ${text.replaceAll("\n", " ")} ${ticks}`;
}

/** A text as it is, between fences that are longer than any in it. */
function fenced(text: string): string {
    const fence = "`".repeat(Math.max(3, longestRun(text) + 1));
    return `${fence}\n${text}\n${fence}`;
}

const longestRun = (text: string): number =>
    (text.match(/`+/g) ?? []).reduce((longest, { length }) => Math.max(longest, length), 0);
