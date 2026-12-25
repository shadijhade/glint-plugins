// The page of a folder on a server, with all that can be done there.

import { ui, type Filled, type MenuEntry, type Page } from "glint";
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
    // Nobody can open a file by SFTP with nothing but its address.
    const hasLinks = server.access.kind !== "sftp";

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
    /** The same from the menu of one: with all that are ticked when that is one of them, or else with it alone. */
    const withThese =
        (work: (these: Entry[], signal: AbortSignal) => unknown) =>
        (one: Entry, { signal }: Filled) => {
            const ticked = tickedIn(folder);
            return work(ticked.includes(one) ? ticked : [one], signal);
        };

    const loads = (some: Entry[], signal: AbortSignal) => download(desk, folder, some, signal);
    const deletes = (some: Entry[], signal: AbortSignal) => deletion(desk, folder, some, signal);
    const renames = (one: Entry) => desk.turnTo(newName(desk, folder, one));
    const links = (one: Entry, signal: AbortSignal) => link(desk, folder, one, signal);
    const canChange = () => folder.canChange;
    const menu = (): MenuEntry<Entry>[] => [
        { label: say("Download…"), press: withThese(loads), icon: "download" },
        { label: say("Rename…"), press: renames, icon: "pencil", when: canChange },
        {
            label: say("Copy a link…"),
            press: (one, { signal }) => links(one, signal),
            icon: "link",
            when: ({ isFolder }) => hasLinks && !isFolder,
        },
        { label: say("Delete…"), press: withThese(deletes), icon: "trash", danger: true, when: canChange },
    ];

    return () => {
        const ticked = tickedIn(folder);
        const [first] = ticked;
        const one = ticked.length === 1 ? first : undefined;
        return ui.page(
            server.name,
            folder.said,
            wayTo(desk, folder),
            contentsOf(desk, folder, { openFile: (file, signal) => look(desk, folder, file, signal), menu: menu() }),
            ui.button(say("Download…"), withTicked(loads), { off: !first, icon: "download" }),
            ui.button(say("New folder…"), () => desk.turnTo(newFolder(desk, folder)), {
                off: !folder.canChange,
                icon: "folder-plus",
            }),
            ui.button(say("Rename…"), withOne(renames), { off: !one || !folder.canChange, icon: "pencil" }),
            ui.button(say("Delete…"), withTicked(deletes), { off: !first || !folder.canChange, icon: "trash" }),
            hasLinks &&
                ui.button(
                    say("Copy a link…"),
                    withOne((one, signal) => !one.isFolder && links(one, signal)),
                    { off: !one || one.isFolder, icon: "link" },
                ),
            ui.button(say("All servers"), desk.goHome, { icon: "server" }),
        );
    };
}
