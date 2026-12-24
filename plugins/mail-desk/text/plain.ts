// Plain texts: what one of them is made of, and the other way round.

import { type Block, DEEPEST, type Span } from "./blocks.ts";
import { indented, SIGNATURE, unwrapped, widthOf } from "./lines.ts";
import { withLinks } from "./links.ts";

/** What a plain text is made of. Its quotes begin with ">". */
export const readPlain = (text: string): Block[] => read(text.split(/\r\n?|\n/), 0);

function read(lines: readonly string[], depth: number): Block[] {
    if (depth === DEEPEST) return paragraphsIn(lines);
    const parts: string[][] = [];
    let isQuote: boolean | undefined;
    for (const line of lines) {
        if (line.startsWith(">") !== isQuote) parts.push([]);
        isQuote = line.startsWith(">");
        parts[parts.length - 1].push(line);
    }
    return parts.flatMap((part) =>
        part[0].startsWith(">")
            ? [{ kind: "quote", blocks: read(part.map(withoutMark), depth + 1) }]
            : paragraphsIn(part),
    );
}

const withoutMark = (line: string): string => line.replace(/^> ?/, "");

function paragraphsIn(lines: readonly string[]): Block[] {
    const width = widthOf(lines);
    const blocks: Block[] = [];
    let paragraph: string[] = [];
    for (const line of [...lines, ""]) {
        if (line.trim() && line !== SIGNATURE) {
            paragraph.push(line);
            continue;
        }
        if (paragraph.length > 0) blocks.push(paragraphOf(paragraph, width));
        if (line === SIGNATURE) blocks.push({ kind: "line" });
        paragraph = [];
    }
    return blocks;
}

function paragraphOf(lines: readonly string[], width: number): Block {
    // Two lines with gaps in them are a table that somebody made of spaces.
    if (lines.filter((line) => /\S {3,}\S/.test(line)).length > 1) return { kind: "code", text: lines.join("\n") };
    return { kind: "paragraph", spans: withLinks(unwrapped(lines, width).join("\n")) };
}

/** The blocks as a plain text, with the addresses behind what leads to them. */
export const writePlain = (blocks: readonly Block[]): string => blocks.map(plainOf).filter(Boolean).join("\n\n");

function plainOf(block: Block): string {
    if (block.kind === "paragraph" || block.kind === "heading") return block.spans.map(withAddress).join("");
    if (block.kind === "quote") return indented(writePlain(block.blocks), "> ");
    if (block.kind === "table") {
        return block.rows.map((cells) => cells.map((spans) => spans.map(withAddress).join("")).join("\t")).join("\n");
    }
    if (block.kind === "list") {
        const marks = block.items.map((_, at) => (block.first === undefined ? "- " : `${block.first + at}. `));
        return block.items.map((item, at) => indented(writePlain(item), "  ", marks[at])).join("\n");
    }
    if (block.kind === "code") return block.text;
    if (block.kind === "line") return "-".repeat(40);
    return block.alt && `[${block.alt}]`;
}

/** "Our offer <https://example.com/offer>", but an address that leads to itself stands there once. */
const withAddress = ({ text, link }: Span): string =>
    !link || !text.trim() || bare(text.trim()) === bare(link) ? text : `${text} <${link}>`;

const bare = (address: string): string => address.replace(/^(https?:\/\/|mailto:)/i, "").replace(/\/$/, "");
