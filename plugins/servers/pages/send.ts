// The command that sends files and folders to a server: to which one, and into which folder there.

import { ui, type Call, type Page, type View } from "glint";
import { uploads, type WhenTaken } from "../transfer/upload.ts";
import { filesIn } from "../transfer/work.ts";
import { say } from "../words.ts";
import { deskFor, type Desk } from "./desk.ts";
import { contentsOf, wayTo, type Folder } from "./folder.ts";
import { serverList } from "./list.ts";
import { newFolder } from "./naming.ts";
import { transfer } from "./transfer.ts";

export async function send(call: Call): Promise<View> {
    const desk = deskFor(call);
    desk.turnTo(await serverList(desk, say("Send to a server"), (folder) => target(desk, folder, call)));
    return desk.view;
}

/** The page of a folder on the server that the files could go into. */
function target(desk: Desk, folder: Folder, { items, close }: Call): () => Page {
    const { server } = folder;
    let whenTaken: WhenTaken = "both";

    async function sends(signal: AbortSignal) {
        const { path } = folder.way[folder.way.length - 1];
        const remote = await desk.connections.to(server, signal);
        const { jobs, skipped } = await uploads(remote, items, path, whenTaken, desk.progress);
        const after = () => {
            desk.notify(say("{n} files sent to “{server}”", { n: filesIn(jobs).length, server: server.name }));
            if (skipped) desk.notify(say("{n} files were there already", { n: skipped }));
            close();
        };
        await transfer(desk, { server, jobs, after }, signal);
    }

    const what =
        items.length === 1
            ? say("“{name}” goes into the folder that is open here.", { name: items[0] })
            : say("{n} items go into the folder that is open here.", { n: items.length });
    const choices = [
        { value: "both", label: say("Keep both") },
        { value: "replace", label: say("Replace") },
        { value: "skip", label: say("Skip") },
    ] as const;
    return () =>
        ui.page(
            say("Send to “{name}”", { name: server.name }),
            ui.text`${what}`,
            wayTo(desk, folder),
            contentsOf(desk, folder),
            ui.choice(say("When a name is taken"), whenTaken, choices, { change: (to) => void (whenTaken = to) }),
            ui.button(say("Send here"), ({ signal }) => sends(signal), {
                main: true,
                off: !folder.canChange,
                icon: "cloud-upload",
            }),
            ui.button(say("New folder…"), () => desk.turnTo(newFolder(desk, folder)), {
                off: !folder.canChange,
                icon: "folder-plus",
            }),
            ui.button(say("All servers"), desk.goHome, { icon: "server" }),
        );
}
