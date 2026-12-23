// Downloads files and folders from a server.

import { folders, ui } from "glint";
import type { Entry } from "../remote.ts";
import { downloads } from "../transfer/download.ts";
import { filesIn } from "../transfer/work.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import type { Folder } from "./folder.ts";
import { transfer } from "./transfer.ts";

/** Brings files and folders into a folder on this PC that the person picks. */
export async function download(desk: Desk, folder: Folder, chosen: readonly Entry[], signal: AbortSignal) {
    const to = await folders.pick(say("Download to"));
    if (!to) return;
    const { server } = folder;
    const jobs = await downloads(await desk.connections.to(server, signal), chosen, to, desk.progress);
    const after = () => {
        folder.said = [
            ui.note(say("{n} files are in “{folder}”", { n: filesIn(jobs).length, folder: to.name }), "good"),
            ui.button(say("Open the folder"), () => desk.open(to), { icon: "folder-open" }),
        ];
    };
    await transfer(desk, { server, jobs, after }, signal);
}
