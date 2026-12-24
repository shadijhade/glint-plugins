// The files that are attached to a message, on its page: to open them, and to save them beside it.

import { type Content, temporaryFolder, ui } from "glint";
import { isProgram, nameOf, write } from "../mail/files.ts";
import type { Attachment } from "../mail/message.ts";
import { say } from "../words.ts";
import { type Failures, failuresOn, tried } from "./batch.ts";
import type { Around, Sheet } from "./reader.ts";

interface Files {
    readonly table: () => Content;
    readonly button: () => Content;
}

/**
 * The `files` of a message from that moment. What `sheetOf` has a page for is shown in place of the message, and all others
 * are opened in the programs that Windows has for them.
 */
export function filesOn(
    files: readonly Attachment[],
    sent: number | undefined,
    around: Around,
    sheetOf: (file: Attachment) => Promise<Sheet | undefined>,
): Files {
    const { item, put, open, progress, notify } = around;
    const failures: Failures = [];
    let picked = files.filter((file) => !isProgram(file));

    async function openFile(file: Attachment) {
        const sheet = await sheetOf(file);
        if (sheet) return put(sheet);
        const folder = await temporaryFolder();
        const name = nameOf(file);
        await open(await write(await file.bytes(), name, () => folder.inside(name), sent));
    }

    async function save() {
        failures.length = 0;
        let n = 0;
        for (const [done, file] of picked.entries()) {
            const name = nameOf(file);
            await progress(done, picked.length, name);
            const work = async () => write(await file.bytes(), name, () => item.beside(name), sent);
            if (await tried(failures, name, work)) n += 1;
        }
        if (n > 0) notify(say("{n} files are saved beside “{name}”", { n, name: item }));
    }

    const table = () => [
        ui.table<Attachment>(
            [
                { title: say("Attached"), value: (file) => ({ file: nameOf(file) }) },
                { title: say("Size"), value: ({ size }) => size || undefined, kind: "size" },
            ],
            files,
            { id: "files", pick: "many", picked, change: (now) => void (picked = now), open: openFile },
        ),
        failuresOn(failures),
    ];
    const button = () => {
        const n = picked.length;
        return ui.button(say("Save {n} files", { n }), save, { main: true, off: n === 0 });
    };
    return { table, button };
}
