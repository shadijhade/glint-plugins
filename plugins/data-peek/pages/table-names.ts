// The names that the tables of the chosen files have in a question.

import type { Asked } from "../sql/ask.ts";
import { asWritten } from "../sql/cursor.ts";
import { type Choice, choicesOf } from "./choices.ts";
import { reasonOf } from "./reasons.ts";

/** A table as it is written in a question. */
export type Named = { readonly name: string; readonly choice: Choice };

/** The tables of all files. Where two files have one of the same name, the name of the file stands before it. */
export function namesIn(files: readonly Asked[]): Named[] {
    const all = files.flatMap((file) => choicesOf(file, async () => {}).map((choice) => ({ file, choice })));
    const alike = Map.groupBy(all, ({ choice }) => choice.name.toLowerCase());
    return all.map(({ file, choice }) => {
        const name = asWritten(choice.name);
        const isAlone = alike.get(choice.name.toLowerCase())?.length === 1;
        return { name: isAlone ? name : `${asWritten(file.name)}.${name}`, choice };
    });
}

/** The names of a table's columns, or what is wrong with a view. */
export function columnsOf({ choice }: Named): string {
    try {
        const { columns } = choice.open();
        return columns.map(({ name }) => asWritten(name)).join(", ");
    } catch (error) {
        return reasonOf(error);
    }
}
