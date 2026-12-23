// The page of a folder on a server, with all that can be done there.

import { ui, type Filled, type Page } from "glint";
import type { Entry } from "../remote.ts";
import { say } from "../words.ts";
import { deletion } from "./deletion.ts";
import type { Desk } from "./desk.ts";
import { download } from "./download.ts";
import { contentsOf, tickedIn, wayTo, type Folder } from "./folder.ts";
import { link } from "./link.ts";
import { look } from "./look.ts";
import { newFolder, newName } from "./naming.ts";

export function browse(desk: Desk, folder: Folder): () => Page {
    const { server } = folder;

    /** Does something with what is ticked then. The page with the button can be from before the last tick. */
    const withTicked =
        (work: (ticked: Entry[], signal: AbortSignal) => unknown) =>
        ({ signal }: Filled) => {
            const ticked = tickedIn(folder);
            return ticked.length > 0 && work(ticked, signal);
        };
    /** The same with what is ticked alone. */
    const withOne = (work: (one: Entry, signal: AbortSignal) => unknown) =>
        withTicked(([one, another], signal) => !another && work(one, signal));

    return () => {
        const ticked = tickedIn(folder);
        const [first] = ticked;
        const one = ticked.length === 1 ? first : undefined;
        return ui.page(
            server.name,
            folder.said,
            wayTo(desk, folder),
            contentsOf(desk, folder, (file, signal) => look(desk, folder, file, signal)),
            ui.button(
                say("Download…"),
                withTicked((ticked, signal) => download(desk, folder, ticked, signal)),
                { off: !first, icon: "download" },
            ),
            ui.button(say("New folder…"), () => desk.turnTo(newFolder(desk, folder)), {
                off: !folder.canChange,
                icon: "folder-plus",
            }),
            ui.button(
                say("Rename…"),
                withOne((one) => desk.turnTo(newName(desk, folder, one))),
                { off: !one || !folder.canChange, icon: "pencil" },
            ),
            ui.button(
                say("Delete…"),
                withTicked((ticked, signal) => deletion(desk, folder, ticked, signal)),
                { off: !first || !folder.canChange, icon: "trash-2" },
            ),
            // Nobody can open a file by SFTP with nothing but its address.
            server.access.kind !== "sftp" &&
                ui.button(
                    say("Copy a link…"),
                    withOne((one, signal) => !one.isFolder && link(desk, folder, one, signal)),
                    { off: !one || one.isFolder, icon: "link" },
                ),
            ui.button(say("All servers"), desk.goHome, { icon: "server" }),
        );
    };
}
