// The page on which something on a server gets a name.

import { ui, type Page } from "glint";
import { taken } from "../reasons.ts";
import type { Entry } from "../remote.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import { refresh, type Folder } from "./folder.ts";

export function newFolder(desk: Desk, folder: Folder): () => Page {
    return naming(desk, folder, {
        title: say("New folder in “{folder}”", { folder: nameOf(folder) }),
        button: say("Make it"),
        name: "",
        async does(name, signal) {
            const remote = await desk.connections.to(folder.server, signal);
            await remote.makeFolder(remote.childOf(pathOf(folder), name, true));
        },
    });
}

export function newName(desk: Desk, folder: Folder, entry: Entry): () => Page {
    return naming(desk, folder, {
        title: say("Rename “{name}”", { name: entry.name }),
        button: say("Rename"),
        name: entry.name,
        async does(name, signal) {
            const remote = await desk.connections.to(folder.server, signal);
            let done = 0;
            await remote.rename(entry, name, async (count) => {
                done += count;
                await desk.progress(say("{n} files so far", { n: done }));
            });
        },
    });
}

/** Asks for a name, and does something with it in the folder. */
function naming(
    desk: Desk,
    folder: Folder,
    {
        title,
        button,
        name,
        does,
    }: { title: string; button: string; name: string; does(name: string, signal: AbortSignal): Promise<void> },
): () => Page {
    let typed = name;
    return () =>
        ui.page(
            title,
            ui.input(say("Name"), typed, { change: (text) => void (typed = text) }),
            ui.button(
                button,
                async ({ signal }) => {
                    // With the name that it has already, nothing is to be done. A server would refuse that.
                    if (name && (typed === name || typed.trim() === name)) return desk.goBack();
                    const others = folder.entries.filter((entry) => entry.name !== name);
                    await does(checked(typed.trim(), others), signal);
                    desk.goBack();
                    await refresh(desk, folder, signal);
                },
                { main: true },
            ),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        );
}

/** The name, if it can be one beside the `others`. */
function checked(name: string, others: readonly Entry[]): string {
    if (!name) throw new Error(say("Fill in a name"));
    if (name.includes("/")) throw new Error(say("A name can't have a “/” in it"));
    if (name === "." || name === "..") throw new Error(say("A name can't be only dots"));
    if (others.some((other) => other.name === name)) throw new Error(taken());
    return name;
}

const pathOf = ({ way }: Folder) => way[way.length - 1].path;
const nameOf = ({ way, server }: Folder) => way[way.length - 1].name || server.name;
