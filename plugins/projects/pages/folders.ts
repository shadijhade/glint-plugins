// The page of the folders that the plugin looks for projects in.

import { folders, ui, type Filled, type Item, type Page, type Showing } from "glint";
import { isIn } from "../paths.ts";
import { type List } from "../projects.ts";
import { say } from "../words.ts";

interface About {
    list: List;
    back(): void;
    /** Goes on with the folders that are picked now. */
    changed(): Promise<void>;
}

export async function showFolders(page: Showing, { list, back, changed }: About): Promise<void> {
    const all = await folders.all();
    let ticked: Item[] = [];
    const takeAway = async (some: Item[]) => {
        for (const folder of some) await folders.forget(folder);
        await changed();
    };
    const label = say("Remove from the list");
    // One that isn't ticked is meant by itself.
    const press = (one: Item, { picked }: Filled) => takeAway(picked.includes(one) ? picked : [one]);
    page.show(() =>
        ui.page(
            say("Folders with projects"),
            ui.table(
                [
                    { title: say("Folder"), value: "path" },
                    { title: say("Projects"), value: ({ path }) => countIn(list, path) },
                ],
                all,
                { pick: "many", picked: ticked, change: (now) => void (ticked = now), menu: [{ label, press }] },
            ),
            ui.button(say("Back"), back, { icon: "arrow-left", keys: "Escape" }),
            ui.button(label, ({ picked }) => takeAway(picked), { off: !ticked.length }),
            ui.button(say("Add a folder…"), () => add(changed), { main: true, icon: "folder-plus" }),
        ),
    );
}

/** What stands on the page as long as no folder was picked. */
export function firstPage(changed: About["changed"]): Page {
    return ui.page(
        say("Projects"),
        say(
            "In which folders are your projects? All that is below them is found: each Git repository, and each folder with a file such as package.json, Cargo.toml or App.csproj.",
        ),
        ui.button(say("Add a folder…"), () => add(changed), { main: true, icon: "folder-plus" }),
    );
}

async function add(changed: About["changed"]): Promise<void> {
    if (await folders.pick(say("Pick a folder with projects in it"))) await changed();
}

function countIn({ roots }: List, folder: string): number {
    const paths = roots.flatMap(({ projects }) => projects).map(({ path }) => path);
    return paths.filter((path) => path === folder || isIn(path, folder)).length;
}
