// "Convert…": the tables of files as CSV, JSON or TSV.

import { type Call, type Content, type Item, type Showing, ui } from "glint";
import { fileName } from "../data/names.ts";
import { allOf } from "../data/table.ts";
import type { Rows } from "../data/values.ts";
import { type Format, typeOf, written } from "../data/write.ts";
import { say } from "../words.ts";
import { type Choice, choicesOf, countRows } from "./choices.ts";
import { type Failures, notesOf, openFiles } from "./files.ts";
import { formatField, usualFormat } from "./formats.ts";
import { reasonOf } from "./reasons.ts";

/** A table that can be converted, and whether its file has no other. */
type Convertible = { readonly item: Item; readonly choice: Choice; readonly isAlone: boolean };

/** What came of the tables so far. */
type Outcome = { readonly count: number; made: number; readonly failures: Failures };

export async function convert(call: Call): Promise<void> {
    const { show, progress } = call;
    const { files, failures } = await openFiles(call);
    const watch = () => progress(say("Reading the rows"));
    const all = files.flatMap(({ item, source }) => {
        const choices = choicesOf(source, watch);
        return choices.map((choice): Convertible => ({ item, choice, isAlone: choices.length === 1 }));
    });

    let picked = all.length > 1 ? all.filter(({ choice }) => !choice.isView) : all;
    let format = await usualFormat(files[0].item.type);
    let outcome: Outcome | undefined;

    const run = async () => {
        outcome = { count: picked.length, made: 0, failures: [] };
        await convertAll(picked, format, outcome, call);
        if (outcome.failures.length > 0) return;
        call.notify(say("{n} files are made", { n: outcome.made }));
        call.close();
    };
    show(() => [
        notesOf(files, failures),
        all.length > 1 && tableOf(all, picked, (rows) => void (picked = all.filter((one) => rows.includes(one)))),
        formatField(say("Convert to"), format, (to) => void (format = to)),
        ui.text(placeOf(picked)),
        outcome && outcomeOf(outcome),
        ui.button(say("Convert"), run, { main: true, off: picked.length === 0 }),
    ]);
    if (all.length === 1) return;
    const choices = picked.map(({ choice }) => choice);
    await countRows(choices, call);
}

/** All tables, for the person to tick some of them. */
function tableOf(all: readonly Convertible[], picked: Convertible[], change: (picked: Convertible[]) => void): Content {
    const isOneFile = all.every(({ item }) => item === all[0].item);
    return ui.table(
        [
            { title: say("Table"), value: ({ choice }) => choice.name },
            ...(isOneFile ? [] : [{ title: say("File"), value: ({ item }: Convertible) => item }]),
            { title: say("Rows"), value: ({ choice }) => choice.count, kind: "number" },
        ],
        all,
        { pick: "many", picked, change },
    );
}

/** The tables by their files. */
const byFile = (picked: readonly Convertible[]) => Map.groupBy(picked, ({ item }) => item);

/** Says where the new files go. */
function placeOf(picked: readonly Convertible[]): string {
    const needsFolder = [...byFile(picked).values()].some(({ length }) => length > 1);
    if (needsFolder) return say("The tables of a file go into a new folder beside it, each as a file of its own.");
    return say("The {n} new files go beside the old ones.", { n: picked.length });
}

/** Converts the tables one after another. One that can't be read doesn't stop the others. */
async function convertAll(
    picked: readonly Convertible[],
    format: Format,
    outcome: Outcome,
    { progress }: Pick<Showing, "progress">,
): Promise<void> {
    const all = picked.reduce((sum, { choice }) => sum + (choice.count ?? NaN), 0);
    let done = 0;

    /** Says how many rows there were while they go by. */
    async function* counted(name: string, rows: Rows): Rows {
        let n = 0;
        for await (const piece of rows) {
            yield piece;
            n += piece.length;
            done += piece.length;
            await (all > 0 ? progress(done, all, name) : progress(say("{name}: {n} rows", { name, n })));
        }
    }

    for (const [item, ofFile] of byFile(picked)) {
        const folder = ofFile.length > 1 ? await item.beside(item.stem).makeFolder() : undefined;
        for (const { choice, isAlone } of ofFile) {
            const { name } = choice;
            const type = typeOf(format);
            const place = folder
                ? folder.inside(`${fileName(name)}.${type}`)
                : item.beside(isAlone ? `${item.stem}.${type}` : `${item.stem} ${fileName(name)}.${type}`);
            try {
                const { columns, rows } = choice.open();
                await place.write(written(format, columns, counted(name, rows(allOf(columns)))));
                outcome.made += 1;
            } catch (error) {
                outcome.failures.push([name, reasonOf(error)]);
            }
        }
    }
}

function outcomeOf({ count, made, failures }: Outcome): Content {
    return [
        ui.note(say("{made} of {n} files are made", { made, n: count }), "warn"),
        failures.length > 0 && ui.table([say("Table"), say("What is wrong")], failures),
    ];
}
