// "Save attachments…": all that is attached to the chosen messages as one list, and what is ticked in it as files.

import { type Call, type Column, ui, type View } from "glint";
import { finder } from "../text/search.ts";
import { say } from "../words.ts";
import { type Attached, findAttached, saveAttached } from "./attached.ts";
import { type Failures, failuresOn, folderAt, placeOf, showWhile, tick } from "./batch.ts";
import { FEW, MOST_ROWS } from "./rows.ts";

export async function save(call: Call): Promise<View> {
    const { items, progress, notify, reveal, close } = call;
    const files: Attached[] = [];
    const picked = new Set<Attached>();
    const unread: Failures = [];
    const unsaved: Failures = [];
    let words = "";
    let hasFolders = false;
    let shown: { rows: readonly Attached[]; total: number } = { rows: [], total: 0 };

    const refresh = () => {
        const isFound = finder(words);
        const found = files.filter(({ name, entry }) => isFound(name, entry.subject, entry.from, entry.address));
        shown = { rows: found.slice(0, MOST_ROWS), total: found.length };
    };

    async function saveFiles() {
        unsaved.length = 0;
        const folder = folderAt(() => placeOf(items, say("Attachments")));
        const { saved, twice } = await saveAttached(picked, folder, hasFolders, unsaved, progress);
        if (saved.length > 0) {
            notify(say("{n} files are saved in “{folder}”", { n: saved.length, folder: await folder() }));
            await reveal(await folder());
        }
        if (twice.length > 0) notify(say("{n} copies of the same files are left out", { n: twice.length }));
        // Where something is wrong with others, those stay ticked.
        for (const file of [...saved, ...twice]) picked.delete(file);
        if (unsaved.length === 0) close();
    }

    const search = () =>
        ui.input(say("Search"), words, {
            id: "words",
            placeholder: say("Name of a file, subject or sender"),
            change: (typed) => {
                words = typed;
                refresh();
            },
        });

    const view = () =>
        ui.page(
            say("Attachments"),
            files.length > FEW && search(),
            ui.table<Attached>(columnsOf(files), shown.rows, {
                id: "files",
                pick: "many",
                picked,
                change: (now) => tick(picked, shown.rows, now),
                total: shown.total,
            }),
            files.some(({ entry }) => entry !== files[0].entry) &&
                ui.switch(say("A folder for each message"), hasFolders, {
                    id: "folders",
                    change: (is) => void (hasFolders = is),
                }),
            failuresOn([...unread, ...unsaved]),
            ui.button(say("Save {n} files", { n: picked.size }), saveFiles, { main: true, off: picked.size === 0 }),
        );

    await showWhile(call, view, refresh, (found) => {
        const add = (more: readonly Attached[]) => {
            for (const file of more) {
                files.push(file);
                // Most pictures in the text are logos and signatures, which hardly anybody wants to have as files.
                if (!file.isInText && !file.isProgram) picked.add(file);
            }
            found();
        };
        return findAttached(items, add, unread, progress);
    });
    if (files.length === 0 && unread.length === 0) throw new Error(say("There is nothing attached to it"));
    return view;
}

function columnsOf(files: readonly Attached[]): Column<Attached>[] {
    const hasPictures = files.some(({ isInText }) => isInText);
    const kind = {
        title: say("Kind"),
        value: ({ isInText }: Attached) => (isInText ? say("In the text") : say("Attached")),
    };
    return [
        { title: say("File"), value: ({ name }) => ({ file: name }) },
        { title: say("Size"), value: ({ size }) => size || undefined, kind: "size" },
        ...(hasPictures ? [kind] : []),
        { title: say("Subject"), value: ({ entry }) => entry.subject },
        { title: say("From"), value: ({ entry }) => entry.from },
        { title: say("Sent"), value: ({ entry }) => entry.sent, kind: "date" },
    ];
}
