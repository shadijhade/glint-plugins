// Files that the person takes along: each goes where they say.

import { folders, type Stay } from "glint";
import { say } from "../words.ts";

/** `name` without what Windows takes in no name of a file. */
const cleaned = (name: string): string => name.replace(/[<>:"/\\|?*\p{Cc}\s]+/gu, " ").trim();

/** Has the person say where a file goes, which is called `name` and what stands after it, and writes it there. */
export async function put(
    given: Stay,
    name: string,
    after: string,
    data: () => string | Promise<Uint8Array<ArrayBuffer>>,
): Promise<void> {
    const folder = await folders.pick(say("Where should it go?"));
    if (!folder) return;
    const file = await folder.inside(`${cleaned(name) || "Glint"}${after}`).write(await data());
    given.notify(say("“{file}” is in “{folder}” now", { file: file.name, folder: folder.name }));
}
