// "Name by date and sender…": gives messages names that say when they are from, who wrote them and what about.

import { type Call, type Item, plan, ui, type View } from "glint";
import { type Entry, entryOf } from "../boxes/entries.ts";
import { nameBy, PARTS, USUAL } from "../mail/name.ts";
import { say } from "../words.ts";
import { type Failures, failuresOn, resultsOf, tried } from "./batch.ts";
import { filesIn, MESSAGES } from "./find.ts";
import { MOST_ROWS } from "./rows.ts";

/** A file, and what it will be called. */
interface Renamed {
    readonly rename: Item;
    readonly to: string;
}

/** The most steps of a plan. */
const MOST_STEPS = 10_000;

export async function names({ items, progress, notify, close }: Call): Promise<View> {
    const entries: Entry[] = [];
    const failures: Failures = [];
    const read = (file: Item) => tried(failures, file, () => entryOf(file));
    for await (const entry of resultsOf(filesIn(items, { types: MESSAGES }, failures), read)) {
        if (entry) entries.push(entry);
        await progress(say("{n} messages", { n: entries.length }));
    }
    if (entries.length === 0 && failures.length === 0) throw new Error(say("There is no mail in it"));
    let pattern = USUAL;
    let files = renamed(entries, pattern);

    async function rename() {
        let n = 0;
        for (let at = 0; at < files.length; at += MOST_STEPS) {
            const steps = files.slice(at, at + MOST_STEPS);
            const done = await plan(say("Rename {n} messages", { n: steps.length }), steps);
            if (done.length === 0) break;
            n += done.length;
        }
        if (n === 0) return;
        notify(say("{n} messages are renamed", { n }));
        close();
    }

    return () => {
        const n = files.length;
        const parts = PARTS.map((part) => `{${part}}`).join(" ");
        const isSame = !PARTS.some((part) => pattern.includes(`{${part}}`));
        return ui.page(
            say("Name by date and sender"),
            ui.input(say("Names"), pattern, {
                id: "pattern",
                hint: parts,
                wrong: isSame ? say("Without one of {parts}, all of them get the same name", { parts }) : undefined,
                change: (typed) => {
                    pattern = typed;
                    files = renamed(entries, pattern);
                },
            }),
            failuresOn(failures),
            ui.table<Renamed>(
                [
                    { title: say("Now"), value: "rename" },
                    { title: say("Then"), value: "to" },
                ],
                files.slice(0, MOST_ROWS),
                { total: n },
            ),
            n === 0 && entries.length > 0 && ui.note(say("All of them have these names already"), "good"),
            ui.button(say("Rename {n} messages", { n }), rename, { main: true, off: n === 0 || isSame }),
        );
    };
}

/** The files that get another name. A number follows a name that another file in the folder has. */
function renamed(entries: readonly Entry[], pattern: string): Renamed[] {
    // All are there until the last of them is renamed, so what they are called now is taken, too.
    const taken = new Set(entries.map(({ item }) => item.path.toLowerCase()));
    /** The last number behind each name. */
    const numbers = new Map<string, number>();
    return entries.flatMap((entry) => {
        const { item } = entry;
        const ending = `.${item.type}`;
        const wanted = nameBy(pattern, entry, ending).slice(0, -ending.length);
        // One that got its number the last time keeps it.
        if ([item.stem, item.stem.replace(/ \(\d+\)$/, "")].includes(wanted)) return [];
        const pathOf = (name: string) => item.beside(name).path.toLowerCase();
        const isTaken = (path: string) => path !== item.path.toLowerCase() && taken.has(path);
        let number = numbers.get(pathOf(wanted)) ?? 1;
        const named = () => (number > 1 ? `${wanted} (${number})` : wanted) + ending;
        while (isTaken(pathOf(named()))) number += 1;
        numbers.set(pathOf(wanted), number);
        taken.add(pathOf(named()));
        return [{ rename: item, to: named() }];
    });
}
