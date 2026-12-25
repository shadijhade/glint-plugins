// "Compare two folders…": what only one of them has, what differs, and what is only elsewhere. What is missing is copied.

import { folders, format, plan, ui, type Block, type Call, type Column, type Content } from "glint";
import type { Item, Page, View } from "glint";
import type { Far } from "../finding/copies.ts";
import { differencesOf, type Differences, type Missing, type Pair } from "../finding/differences.ts";
import { areApart, namesOf, placeIn, shortened, sidestep, touching } from "../finding/files.ts";
import { say } from "../words.ts";
import { MOST_ROWS } from "./room.ts";
import { shownUnread } from "./search.ts";

/** How many of the folders that were picked before can be chosen again. */
const EARLIER = 5;

/** The most steps of a plan. */
const MOST_STEPS = 10_000;

/** What the table can have. */
const LISTS = ["first", "second", "different", "moved"] as const;
type List = (typeof LISTS)[number];

interface State {
    pair: Pair;
    /** What the folders are called on the page. */
    names: string[];
    found: Differences;
    /** Whether all bytes were compared, and not only sizes and dates. */
    isSure: boolean;
    /** What the table has. */
    list: List;
    /** What of the missing things is to be copied. */
    ticked: Set<Missing>;
}

export async function compare(call: Call): Promise<View> {
    const [one, other] = call.items;
    let state: State | undefined;
    const begin = async (other: Item) => void (state = await stateOf([one, other], call));
    if (other) await begin(other);
    const earlier = (await folders.all()).filter(({ path }) => path !== one.path).slice(-EARLIER);
    return () => (state ? view(state, call) : pickPage(one, earlier, begin));
}

/** Asks for the second folder. */
function pickPage(one: Item, earlier: readonly Item[], begin: (other: Item) => Promise<void>): Page {
    const pick = async () => {
        const other = await folders.pick(say("The folder to compare with “{name}”", { name: one }));
        if (other) await begin(other);
    };
    return ui.page(
        say("Compare “{name}”", { name: one }),
        say("With which folder? It can be on another drive, such as a backup."),
        earlier.map((folder) => ui.button(folder.path, () => begin(folder), { icon: "folder" })),
        ui.button(say("Pick the other folder…"), pick, { main: true, icon: "folder-search" }),
    );
}

async function stateOf(pair: Pair, call: Call): Promise<State> {
    const [one, other] = pair;
    if (!areApart(one, other)) throw new Error(say("One of these folders is in the other. Choose two that are apart"));
    const [first, second] = await Promise.all([one.identity(), other.identity()]);
    // Whoever hears that both have the same files may take one of them away.
    if (first.id === second.id) throw new Error(say("Both are the same folder, reached in two ways"));
    const found = await followed(differencesOf(pair, false), call);
    const ticked = new Set(found.missing.flat());
    return { pair, names: namesOf(pair), found, isSure: false, list: listFor(found, "first"), ticked };
}

/** The list to show: the one that is `open`, unless only others have something in them. */
function listFor({ missing: [first, second], different, moved }: Differences, open: List): List {
    const lists = { first, second, different, moved };
    return [open, ...LISTS].find((list) => lists[list].length > 0) ?? open;
}

/** Takes a comparison to its end, and says how far it is. */
async function followed(steps: AsyncGenerator<Far, Differences>, { progress }: Call): Promise<Differences> {
    let toRead = 0;
    let read = 0;
    let step = await steps.next();
    while (!step.done) {
        const far = step.value;
        if ("files" in far) {
            toRead = far.toRead ?? 0;
            await progress(say("{n} files so far", { n: far.files }));
        } else {
            read += far.read;
            await progress(read, toRead, far.name);
        }
        step = await steps.next();
    }
    return step.value;
}

function view(state: State, call: Call): Page {
    const { names, found, isSure, list } = state;
    const { missing, different, moved, same, unread } = found;
    const [one, other] = names;
    const lists = [
        { value: "first", label: say("Only in “{name}”: {n}", { name: one, n: missing[0].length }) },
        { value: "second", label: say("Only in “{name}”: {n}", { name: other, n: missing[1].length }) },
        { value: "different", label: say("Different: {n}", { n: different.length }) },
        { value: "moved", label: say("Elsewhere: {n}", { n: moved.length }) },
    ] as const;
    const differs = [...missing, different, moved].some(({ length }) => length > 0);
    return ui.page(
        say("“{one}” and “{other}”", { one, other }),
        shownUnread(unread),
        !differs && unread.size === 0 && ui.note(say("Both have the same files"), "good"),
        ui.facts([[say("Files that are the same"), same]]),
        differs && ui.choice(say("Show"), list, lists, { change: (list) => void (state.list = list) }),
        differs && listed(state, call),
        !isSure && [
            say("Files with the same name, size and date count as the same."),
            ui.button(say("Compare every byte"), () => makeSure(state, call), { icon: "scan-search" }),
        ],
        copyButton(state),
    );
}

async function makeSure(state: State, call: Call): Promise<void> {
    const found = await followed(differencesOf(state.pair, true), call);
    // What the person doesn't want to have copied stays unticked. It can be in more rows or fewer now, as a folder has
    // one row if the other folder lacks all of it.
    const unwanted = state.found.missing.flat().filter((row) => !state.ticked.has(row));
    const isUnwanted = touching(unwanted.map(({ item }) => item.path));
    state.ticked = new Set(found.missing.flat().filter(({ item }) => !isUnwanted(item.path)));
    state.found = found;
    state.isSure = true;
    state.list = listFor(found, state.list);
}

/** The table that is chosen. */
function listed(state: State, call: Call): Block {
    switch (state.list) {
        case "first":
            return missingTable(state, 0, call);
        case "second":
            return missingTable(state, 1, call);
        case "different":
            return differentTable(state, call);
        case "moved":
            return movedTable(state, call);
    }
}

function missingTable(state: State, side: 0 | 1, { open }: Call): Block {
    const { pair, found, ticked } = state;
    const missing = found.missing[side];
    const elsewhere: Column<Missing> = {
        title: say("Of these elsewhere"),
        value: ({ elsewhere }) => elsewhere || null,
    };
    return ui.table(
        [
            { title: say("Name"), value: "item" },
            { title: say("Folder"), value: ({ item }) => shortened(item.parent, [pair[side]]) },
            { title: say("Files"), value: ({ item, files }) => (item.isFolder ? files : null) },
            ...(missing.some(({ elsewhere }) => elsewhere > 0) ? [elsewhere] : []),
            { title: say("Size"), value: "size", kind: "size" },
            { title: say("Changed"), value: ({ item }) => item.modified, kind: "date" },
        ],
        missing,
        {
            id: `missing ${side}`,
            pick: "many",
            picked: missing.filter((row) => ticked.has(row)),
            change: (picked) => {
                // Those for which the table has no room stay as they are.
                for (const row of missing.slice(0, MOST_ROWS)) ticked.delete(row);
                for (const row of picked) ticked.add(row);
            },
            open: ({ item }) => open(item),
        },
    );
}

/** Both files of each pair, one above the other. */
function differentTable({ pair, names, found }: State, { open }: Call): Block {
    const rows = found.different.flatMap((files) =>
        files.map((file, side) => ({ file, side, isNewer: file.modified > files[1 - side].modified })),
    );
    return ui.table(
        [
            { title: say("In"), value: ({ side }) => names[side] },
            { title: say("Size"), value: ({ file }) => file.size, kind: "size" },
            { title: say("Changed"), value: ({ file }) => file.modified, kind: "date" },
            { title: say("Age"), value: ({ isNewer }) => (isNewer ? { chip: say("Newer") } : null) },
        ],
        rows,
        {
            id: "different",
            group: ({ file, side }) => placeIn(pair[side], file.path),
            open: ({ file }) => open(file),
        },
    );
}

function movedTable({ pair, names, found }: State, { open }: Call): Block {
    return ui.table(
        [
            { title: names[0], value: ([file]) => placeIn(pair[0], file.path) },
            { title: names[1], value: ([, file]) => placeIn(pair[1], file.path) },
            { title: say("Size"), value: ([file]) => file.size, kind: "size" },
        ],
        found.moved,
        { id: "moved", open: ([file]) => open(file) },
    );
}

/** The button that copies what is ticked into the other folder. */
function copyButton(state: State): Content {
    const { pair, names, found, list, ticked } = state;
    if (list !== "first" && list !== "second") return undefined;
    const side = list === "first" ? 0 : 1;
    const chosen = () => found.missing[side].filter((row) => ticked.has(row));
    const seen = chosen();
    if (seen.length === 0) return undefined;
    const titleOf = (rows: readonly Missing[]) => {
        const files = rows.reduce((sum, { files }) => sum + files, 0);
        const size = format.size(rows.reduce((sum, { size }) => sum + size, 0));
        return say("Copy {n} files ({size}) to “{name}”", { n: files, size, name: names[1 - side] });
    };
    const copy = async () => {
        // Something can have been unticked since this was drawn.
        const rows = chosen();
        for (let at = 0; at < rows.length; at += MOST_STEPS) {
            const some = rows.slice(at, at + MOST_STEPS);
            const steps = some.map(({ item }) => ({
                copy: item,
                to: sidestep(item.parent, pair[side], pair[1 - side]),
            }));
            const done = new Set((await plan(titleOf(some), steps)).map(({ copy }) => copy));
            if (done.size === 0) break;
            found.missing[side] = found.missing[side].filter(({ item }) => !done.has(item));
            found.same += some.reduce((sum, { item, files }) => sum + (done.has(item) ? files : 0), 0);
        }
    };
    return ui.button(titleOf(seen), copy, { main: true, icon: "copy" });
}
