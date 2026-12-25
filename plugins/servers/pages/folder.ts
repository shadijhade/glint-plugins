// A folder on a server as the person sees it: the way to it, and what is in it.

import { app, tidy, ui, type Content, type Filled, type MenuEntry } from "glint";
import type { Entry, Step } from "../remote.ts";
import type { Server } from "../server.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";

export interface Folder {
    server: Server;
    /** The folders from the server's first one to this one, which is the last of them. */
    way: Step[];
    entries: Entry[];
    /** Whether something can be made and changed in it. */
    canChange: boolean;
    /** What the person looks for in it, and what they have ticked. */
    filter: string;
    ticked: Entry[];
    /** What came of the last thing that was done here. */
    said?: Content;
}

/** What can be done with the files and folders in one, where they aren't only looked at. */
interface Uses {
    openFile(file: Entry, signal: AbortSignal): Promise<void>;
    menu: MenuEntry<Entry>[];
}

/** How many folders of a way have a button. Of a longer one, those after the first are left out. */
const MOST_STEPS = 5;

/** Opens a server at the folder in which the person begins there. */
export async function folderOn(desk: Desk, server: Server, signal: AbortSignal): Promise<Folder> {
    const folder: Folder = { server, way: [], entries: [], canChange: false, filter: "", ticked: [] };
    const remote = await desk.connections.to(server, signal);
    await go(desk, folder, await remote.start(), signal);
    return folder;
}

/** Goes to the folder at the end of a `way`. The one before stays in sight until all of the new one is known. */
export async function go(desk: Desk, folder: Folder, way: Step[], signal: AbortSignal): Promise<void> {
    const remote = await desk.connections.to(folder.server, signal);
    const { path } = way[way.length - 1];
    const entries: Entry[] = [];
    for await (const some of remote.list(path)) {
        for (const entry of some) entries.push(entry);
        await desk.progress(say("{n} files and folders so far", { n: entries.length }));
    }
    const { compare } = new Intl.Collator(app.language, { numeric: true });
    entries.sort((one, other) => Number(other.isFolder) - Number(one.isFolder) || compare(one.name, other.name));
    const canChange = remote.canChange(path);
    Object.assign(folder, { way, entries, canChange, filter: "", ticked: [], said: undefined });
}

/** Looks anew at what is in the folder after a change. What is gone doesn't stay in sight when the person stops it. */
export async function refresh(desk: Desk, folder: Folder, signal: AbortSignal): Promise<void> {
    try {
        await go(desk, folder, folder.way, signal);
    } catch (error) {
        if (!signal.aborted) throw error;
        // Glint lets that go on for ten seconds.
        await tidy(() => go(desk, folder, folder.way, AbortSignal.timeout(10_000)));
    }
}

/** What is ticked of what is in sight. */
export function tickedIn(folder: Folder): Entry[] {
    const shown = new Set(shownIn(folder));
    return folder.ticked.filter((entry) => shown.has(entry));
}

function shownIn({ entries, filter }: Folder): Entry[] {
    const words = filter.toLowerCase().split(/\s+/);
    return entries.filter(({ name }) => words.every((word) => name.toLowerCase().includes(word)));
}

/** The keys that Windows has for these: to look anew at a folder, and to go to the one above. */
const [AGAIN, UP] = ["F5", "Alt+Up"];

/** A button for each folder on the way. That of the folder itself looks anew at what is in it. */
export function wayTo(desk: Desk, folder: Folder): Content {
    const { server, way } = folder;
    const last = way.length - 1;
    // Those that are left out have one button, which leads to the last of them.
    const lastHidden = way.length > MOST_STEPS ? way.length - MOST_STEPS + 1 : 0;
    return way.map(({ name }, at) => {
        if (at > 0 && at < lastHidden) return null;
        const label = at > 0 && at === lastHidden ? "…" : name || server.name;
        const opens = ({ signal }: Filled) => go(desk, folder, way.slice(0, at + 1), signal);
        if (at === last) return ui.button(label, opens, { icon: "refresh-cw", keys: AGAIN });
        return ui.button(label, opens, { keys: at === last - 1 ? UP : undefined });
    });
}

/** What is in the folder. A double click opens a folder in it. Files are there to be ticked where they have `uses`. */
export function contentsOf(desk: Desk, folder: Folder, uses?: Uses): Content {
    const { entries, filter, way } = folder;
    if (!entries.length) return ui.text(say("There is nothing in it."));
    const shown = shownIn(folder);
    const open = (entry: Entry, { signal }: Filled) =>
        entry.isFolder ? go(desk, folder, [...way, entry], signal) : uses?.openFile(entry, signal);
    return [
        ui.input(say("Find"), filter, {
            placeholder: say("A part of the name"),
            change: (text) => void (folder.filter = text),
        }),
        ui.table<Entry>(
            [
                { title: say("Name"), value: "name" },
                { title: say("Size"), value: "size", kind: "size" },
                { title: say("Changed"), value: "modified", kind: "date" },
            ],
            shown,
            {
                pick: uses && "many",
                picked: tickedIn(folder),
                change: (picked) => void (folder.ticked = picked),
                group: ({ isFolder }) => (isFolder ? say("Folders") : say("Files")),
                open,
                menu: uses && [{ label: say("Open"), press: open, icon: "folder-open" }, ...uses.menu],
            },
        ),
        filter !== "" && ui.text(say("Shown: {n} of {all}", { n: shown.length, all: entries.length })),
    ];
}
