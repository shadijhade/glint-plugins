// "Find twins…": the files with the same content below some folders.

import { format, store, ui, type Block, type Call, type Content, type Item, type View } from "glint";
import type { Unread } from "../finding/batch.ts";
import { copiesAmong, MOST_FILES, waste, type Far } from "../finding/copies.ts";
import { apart, filesBelow, shortened } from "../finding/files.ts";
import { say } from "../words.ts";
import { filterOf, FIRST, kindFields, placeFields, type Wanted } from "./filters.ts";
import {
    decide,
    keepOnly,
    noChoices,
    onlyStaying,
    outOf,
    remove,
    removeButton,
    shownRemoved,
    ticked,
    warning,
} from "./removing.ts";
import type { Choices, Group, Removed } from "./removing.ts";
import { MOST_ROWS } from "./room.ts";
import { inOrder, ruleFields, type Rule } from "./rules.ts";
import { follow, shownSearch, shownUnread, stop, type Search } from "./search.ts";

/** What is kept for the next time. */
const WANTED = "twins";
const KEEPS = "keeps";

/** A search for copies, and what it has found so far. */
interface CopySearch extends Search {
    wanted: Wanted;
    files: number;
    copies: Item[][];
    unread: Unread;
    read: number;
    toRead: number;
}

interface State {
    folders: Item[];
    /** What the fields say. The person has it looked for with a button. */
    wanted: Wanted;
    rule: Rule;
    search: CopySearch;
    choices: Choices;
    removed?: Removed;
    /** Goes up when the rows of the table are others. Glint keeps what is ticked by the numbers of the rows. */
    round: number;
}

export async function twins(call: Call): Promise<View> {
    const folders = apart(call.items);
    const wanted: Wanted = { ...FIRST, ...(await store.get(WANTED)) };
    const state: State = {
        folders,
        wanted,
        rule: { keeps: (await store.get(KEEPS)) ?? "oldest", folder: folders[0].path },
        search: searchFor(wanted, false),
        choices: noChoices(),
        round: 0,
    };
    const page = () => view(state, call);
    call.show(page);
    await look(state, call);
    return page;
}

function searchFor(wanted: Wanted, isByButton: boolean): CopySearch {
    const far = ui.progress(say("Looking for files"));
    const nothing = { files: 0, copies: [], unread: new Set<Item>(), read: 0, toRead: 0 };
    return { wanted, far, isStopped: false, isByButton, ...nothing };
}

function look({ folders, search }: State, call: Call): Promise<void> {
    const files = filesBelow(folders, filterOf(search.wanted), search.unread);
    return follow(search, copiesAmong(files, search.unread), (step) => take(step, search), call.show);
}

/** Looks once more, for what is wanted now. */
async function lookAgain(state: State, call: Call): Promise<void> {
    stop(state.search);
    state.search = searchFor(state.wanted, true);
    state.choices = noChoices();
    state.removed = undefined;
    await store.set(WANTED, state.wanted);
    await look(state, call);
}

/** Adds to a `search` what a `step` of it has brought. */
function take(step: Far | { copies: Item[] }, search: CopySearch): void {
    if ("copies" in step) {
        search.copies.push(step.copies);
    } else if ("files" in step) {
        search.files = step.files;
        search.toRead = step.toRead ?? 0;
        search.far = ui.progress(say("{n} files so far", { n: step.files }));
    } else {
        search.read += step.read;
        search.far = ui.progress(search.read, search.toRead, step.name);
    }
}

function view(state: State, call: Call) {
    const { folders, search, removed, rule } = state;
    const groups = groupsToShow(search.copies, rule);
    const title =
        folders.length === 1
            ? say("Twins in “{name}”", { name: folders[0] })
            : say("Twins in {n} folders", { n: folders.length });
    return ui.page(
        title,
        removed && shownRemoved(removed),
        shownSearch(search),
        shownResult(search),
        search.copies.length > 0 ? ui.columns(ruleField(state), filterFields(state, call)) : filterFields(state, call),
        groups.length > 0 && [
            tableOf(groups, state, call),
            warning(groups, state.choices),
            // If other files are to be kept since this was drawn, the page first shows which ones go now.
            removeButton(groups, state.choices, () => state.rule === rule && removeTicked(groups, state, call)),
        ],
    );
}

/** The groups for which the table has room, those first that waste the most, and each in the order of the `rule`. */
function groupsToShow(copies: readonly Item[][], rule: Rule): Item[][] {
    const groups: Item[][] = [];
    let room = MOST_ROWS;
    for (const group of copies.toSorted((one, other) => waste(other) - waste(one))) {
        // Of a group for which there isn't enough room, the others follow once these are gone.
        const some = inOrder(group, rule).slice(0, room);
        if (some.length < 2) break;
        groups.push(some);
        room -= some.length;
    }
    return groups;
}

function shownResult({ far, isStopped, files, copies, unread }: CopySearch): Content {
    // Nobody knows that of what wasn't read.
    const hasNone = !far && !isStopped && copies.length === 0 && unread.size === 0 && files < MOST_FILES;
    return [
        hasNone && ui.note(say("No two files are the same"), "good"),
        shownUnread(unread),
        files === MOST_FILES &&
            ui.note(
                say("Only the first {n} files were compared. Look for one kind, or for larger ones", { n: files }),
                "warn",
            ),
        hasNone
            ? ui.facts([[say("Files"), files]])
            : ui.facts([
                  [say("Files"), files],
                  [say("Copies"), copies.reduce((sum, { length }) => sum + length - 1, 0)],
                  [say("Space they take"), { size: copies.reduce((sum, group) => sum + waste(group), 0) }],
              ]),
    ];
}

function ruleField(state: State): Content {
    return ruleFields(state.rule, state.search.copies, state.folders, (rule) => {
        state.rule = rule;
        state.choices = onlyStaying(state.choices);
        state.round += 1;
        return store.set(KEEPS, rule.keeps);
    });
}

function filterFields(state: State, call: Call): Content {
    const { wanted, search } = state;
    const set = (change: Partial<Wanted>) => void (state.wanted = { ...state.wanted, ...change });
    return [
        kindFields(wanted, set),
        placeFields(wanted, set),
        wanted !== search.wanted && ui.button(say("Look again"), () => lookAgain(state, call), { icon: "refresh-cw" }),
    ];
}

function tableOf(groups: Group[], state: State, { open }: Call): Block {
    const { folders, search, choices, round } = state;
    const heads = new Map<Item, string>();
    const groupOf = new Map<Item, Group>();
    for (const [number, group] of groups.entries()) {
        // With a number, as rows whose heads say the same would stand below one.
        const size = format.size(group[0].size);
        const head = say("{number}. {n} files of {size}", { number: number + 1, n: group.length, size });
        for (const file of group) {
            heads.set(file, head);
            groupOf.set(file, group);
        }
    }
    return ui.table(
        [
            { title: say("Name"), value: (file) => file },
            { title: say("Folder"), value: ({ parent }) => shortened(parent, folders) },
            { title: say("Changed"), value: "modified", kind: "date" },
        ],
        groups.flat(),
        {
            id: `copies ${round}`,
            group: (file) => heads.get(file) ?? "",
            total: search.copies.reduce((sum, { length }) => sum + length, 0),
            pick: "many",
            picked: ticked(groups, choices),
            change: (picked) => decide(groups, state.choices, picked),
            open: (file) => open(file),
            menu: [
                {
                    label: say("Keep only this one"),
                    press: (file) => keepOnly(file, groupOf.get(file) ?? [], state.choices),
                    icon: "list-checks",
                },
            ],
        },
    );
}

async function removeTicked(groups: readonly Group[], state: State, call: Call): Promise<void> {
    const removed = await remove(groups, state.choices, call);
    const out = outOf(removed);
    state.search.copies = state.search.copies
        .map((copies) => copies.filter((file) => !out.has(file)))
        .filter(({ length }) => length > 1);
    state.removed = removed;
    state.choices.mayLoseAll = false;
    state.round += 1;
}
