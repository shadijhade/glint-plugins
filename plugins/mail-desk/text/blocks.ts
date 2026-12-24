// What a text is made of here, whether it was HTML or plain: paragraphs, lists, quotes, tables and pictures.

/** How a piece of a text looks. */
export interface Look {
    readonly isBold?: boolean;
    readonly isItalic?: boolean;
    readonly isStruck?: boolean;
    readonly isCode?: boolean;
    /** The address that it leads to. */
    readonly link?: string;
}

/** A piece of a paragraph that looks the same from its start to its end. In its text, "\n" begins a new line. */
export interface Span extends Look {
    readonly text: string;
}

/** A picture in the text. */
export interface Shown {
    /** What the text names as its source, as "cid:logo". */
    readonly source: string;
    /** What there is to see, as the text says it. */
    readonly alt: string;
    /** How wide the text wants it, in pixels. */
    readonly width?: number;
}

export type Block =
    | { readonly kind: "paragraph"; readonly spans: readonly Span[] }
    | { readonly kind: "heading"; readonly level: number; readonly spans: readonly Span[] }
    /** With `first`, its items have numbers, and that is the first of them. */
    | { readonly kind: "list"; readonly first?: number; readonly items: readonly (readonly Block[])[] }
    | { readonly kind: "quote"; readonly blocks: readonly Block[] }
    | { readonly kind: "table"; readonly rows: readonly (readonly (readonly Span[])[])[] }
    /** A text whose spaces matter. */
    | { readonly kind: "code"; readonly text: string }
    | { readonly kind: "line" }
    | ({ readonly kind: "picture" } & Shown);

/** Quotes and lists can be in one another so many times. What is deeper is shown as if it were in the last of them. */
export const DEEPEST = 8;

export const wordsOf = (spans: readonly Span[]): string => spans.map(({ text }) => text).join("");

/** All that is said in the blocks, one after another. */
export function spansIn(blocks: readonly Block[]): Span[] {
    return blocks.flatMap((block): readonly Span[] => {
        if (block.kind === "paragraph" || block.kind === "heading") return block.spans;
        if (block.kind === "list") return spansIn(block.items.flat());
        if (block.kind === "quote") return spansIn(block.blocks);
        if (block.kind === "table") return block.rows.flat(2);
        return block.kind === "code" ? [{ text: block.text }] : [];
    });
}
