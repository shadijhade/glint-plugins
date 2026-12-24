// What the pages are called, when it isn't just 1, 2, 3: a preface can count in Roman numerals, and an appendix from A-1 on.

import { isSame, type Bytes } from "./bytes.ts";
import type { Pdf } from "./file.ts";
import { oncePer } from "./memory.ts";
import { entriesOf } from "./trees.ts";
import { dictOf, dictWith, isNumber, nameIn, nameOf, numberIn, textIn, type Dict, type Value } from "./values.ts";

/** The name of a page: a number in one of PDF's styles, with something before it. */
export interface Label {
    /** `D` counts 1, 2, 3, `r` i, ii, iii, and `a` a, b, c. Without one there is no number. */
    readonly style?: string;
    readonly prefix: Bytes;
    readonly number: number;
}

/** What a page is called whose file says nothing of it: by its place. */
export const labelAt = (index: number): Label => ({ style: "D", prefix: new Uint8Array(), number: index + 1 });

/** The label of each page. There is nothing when the file says nothing of them. */
export const labelsOf = oncePer(async (pdf: Pdf): Promise<readonly Label[] | undefined> => {
    const starts = new Map<number, Label>();
    for await (const [index, value] of entriesOf(pdf.catalog.get("PageLabels"), "Nums")) {
        const dict = await dictOf(value);
        if (!isNumber(index) || !dict) continue;
        const [style, prefix = new Uint8Array()] = [await nameIn(dict, "S"), await textIn(dict, "P")];
        starts.set(index, { style, prefix, number: (await numberIn(dict, "St")) ?? 1 });
    }
    if (!starts.size) return undefined;
    let label = labelAt(-1);
    return pdf.pages.map((_, index) => {
        label = starts.get(index) ?? { ...label, number: label.number + 1 };
        return label;
    });
});

/** The tree that gives each page its label. It says only where a page isn't called as the one before it lets expect. */
export function labelTree(labels: readonly Label[]): Dict {
    const numbers = labels.flatMap((label, index): Value[] => {
        if (index && isNextTo(labels[index - 1], label)) return [];
        const { style, prefix, number } = label;
        const look = { S: style === undefined ? null : nameOf(style), P: prefix.length ? prefix : null, St: number };
        return [index, dictWith(look)];
    });
    return dictWith({ Nums: numbers });
}

function isNextTo(before: Label, { style, prefix, number }: Label): boolean {
    const isAlike = before.style === style && isSame(before.prefix, prefix);
    return isAlike && (style === undefined || number === before.number + 1);
}
