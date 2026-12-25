// "Find pictures that look alike…": the same photo in another size, format or quality, and those of a burst.

import { format, store, ui, type Call, type Content, type Item, type View } from "glint";
import { openAlbum } from "../finding/album.ts";
import type { Unread } from "../finding/batch.ts";
import { bytesOf } from "../finding/copies.ts";
import { apart, filesBelow } from "../finding/files.ts";
import { likeness, SAME } from "../finding/looks.ts";
import { alikeAmong, MOST_PHOTOS, PHOTO_TYPES, photosOf, type Photo, type Step } from "../finding/photos.ts";
import { say } from "../words.ts";
import { closeUp } from "./closeup.ts";
import { filterOf, FIRST, placeFields, type Wanted } from "./filters.ts";
import {
    decide,
    isTicked,
    keepOnly,
    noChoices,
    onlyStaying,
    outOf,
    remove,
    removeButton,
    shownRemoved,
    warning,
} from "./removing.ts";
import type { Choices, Removed } from "./removing.ts";
import { follow, shownSearch, shownUnread, stop, type Search } from "./search.ts";

/** What is kept for the next time. */
const WANTED = "alike";
const LIKENESS = "likeness";

/** How many groups there are on a page, and how many pictures of each. */
const GROUPS = 20;
const PICTURES = 60;

/** The most pixels that the picture of a tile has on a side. */
const TILE = 400;

/** A search for pictures, and those that it has looked at so far. */
interface PhotoSearch extends Search {
    wanted: Wanted;
    files: number;
    photos: Photo[];
    unread: Unread;
}

interface State {
    folders: Item[];
    /** What the fields say. The person has it looked for with a button. */
    wanted: Wanted;
    /** How alike pictures have to be, from 0 to 100. */
    likeness: number;
    search: PhotoSearch;
    /** Pictures that are alike, the best one first. */
    groups: Photo[][];
    /** The number of the page with groups that is shown. */
    page: number;
    choices: Choices;
    removed?: Removed;
    /** A picture that the person wants to see beside the best one of its group. */
    close?: { photo: Photo; group: Photo[] };
}

export async function alike(call: Call): Promise<View> {
    const wanted: Wanted = { ...FIRST, ...(await store.get(WANTED)) };
    const state: State = {
        folders: apart(call.items),
        wanted,
        likeness: (await store.get(LIKENESS)) ?? SAME,
        search: searchFor(wanted, false),
        groups: [],
        page: 0,
        choices: noChoices(),
    };
    const page = () => view(state, call);
    call.show(page);
    await look(state, call);
    return page;
}

function searchFor(wanted: Wanted, isByButton: boolean): PhotoSearch {
    const far = ui.progress(say("Looking for pictures"));
    return { wanted, far, isStopped: false, isByButton, files: 0, photos: [], unread: new Set() };
}

async function look(state: State, call: Call): Promise<void> {
    const { folders, search } = state;
    const files = filesBelow(folders, { ...filterOf(search.wanted), types: PHOTO_TYPES }, search.unread);
    const draw = () => {
        regroup(state);
        call.show();
    };
    try {
        await follow(search, photosOf(files, await openAlbum(), search.unread), (step) => take(step, search), draw);
    } finally {
        regroup(state);
    }
}

/** Looks once more, for what is wanted now. */
async function lookAgain(state: State, call: Call): Promise<void> {
    stop(state.search);
    state.search = searchFor(state.wanted, true);
    state.choices = noChoices();
    state.removed = undefined;
    regroup(state);
    await store.set(WANTED, state.wanted);
    await look(state, call);
}

/** Adds to a `search` what a `step` of it has brought. */
function take(step: Step, search: PhotoSearch): void {
    if ("files" in step) {
        search.files = step.files;
        search.far = ui.progress(say("{n} pictures so far", { n: step.files }));
        return;
    }
    search.photos.push(...step.photos);
    search.far = ui.progress(step.done, search.files, step.photos.at(-1)?.file.name);
}

/** Finds the groups anew. Those with the most to free come first. */
function regroup(state: State): void {
    const toFree = (group: Photo[]) => bytesOf(filesOf(group).slice(1));
    const groups = alikeAmong(state.search.photos, state.likeness);
    state.groups = groups.sort((one, other) => toFree(other) - toFree(one));
    const last = Math.ceil(groups.length / GROUPS) - 1;
    state.page = Math.max(0, Math.min(state.page, last));
}

function filesOf(photos: readonly Photo[]): Item[] {
    return photos.map(({ file }) => file);
}

function view(state: State, call: Call) {
    const { folders, search, groups, page, choices, removed, close, likeness } = state;
    if (close) return closeUp(close.photo, close.group, choices, () => void (state.close = undefined));
    const shown = groups.slice(page * GROUPS, (page + 1) * GROUPS).map((group) => group.slice(0, PICTURES));
    const files = shown.map(filesOf);
    const title =
        folders.length === 1
            ? say("Pictures that look alike in “{name}”", { name: folders[0] })
            : say("Pictures that look alike in {n} folders", { n: folders.length });
    return ui.page(
        title,
        removed && shownRemoved(removed),
        shownSearch(search),
        shownResult(state),
        ui.columns(likenessField(state), filterFields(state, call)),
        shown.map((group, number) => shownGroup(group, page * GROUPS + number, state)),
        warning(files, choices),
        pageButtons(state),
        // If these don't have to be as alike any more, or more so, since this was drawn, the page first shows which go now.
        files.length > 0 &&
            removeButton(files, choices, () => state.likeness === likeness && removeTicked(files, state, call)),
    );
}

function shownResult({ search, groups }: State): Content {
    const { far, isStopped, files, photos, unread } = search;
    // Nobody knows that of what wasn't read.
    const hasNone = !far && !isStopped && groups.length === 0 && unread.size === 0 && files < MOST_PHOTOS;
    return [
        hasNone && ui.note(say("No two pictures look alike"), "good"),
        shownUnread(unread),
        files === MOST_PHOTOS &&
            ui.note(say("Only the first {n} pictures were compared. Choose a folder with fewer", { n: files }), "warn"),
        ui.facts([
            [say("Pictures"), photos.length],
            [say("Less good ones"), groups.reduce((sum, { length }) => sum + length - 1, 0)],
            [
                say("Space they take"),
                { size: groups.reduce((sum, group) => sum + bytesOf(filesOf(group).slice(1)), 0) },
            ],
        ]),
    ];
}

function likenessField(state: State): Content {
    return ui.slider(say("How alike"), state.likeness, {
        min: 60,
        max: 100,
        unit: "%",
        hint: say(
            "From 95% on it mostly is the same photo in another size or quality. Below, others of a burst come in",
        ),
        change: (likeness) => {
            state.likeness = likeness;
            state.choices = onlyStaying(state.choices);
            regroup(state);
            return store.set(LIKENESS, likeness);
        },
    });
}

function filterFields(state: State, call: Call): Content {
    const { wanted, search } = state;
    return [
        placeFields(wanted, (change) => void (state.wanted = { ...state.wanted, ...change })),
        wanted !== search.wanted && ui.button(say("Look again"), () => lookAgain(state, call), { icon: "refresh-cw" }),
    ];
}

function shownGroup(group: Photo[], number: number, state: State): Content {
    const files = filesOf(group);
    const [best] = group;
    const compare = (photo: Photo) => void (state.close = { photo, group });
    const detail = ({ file, width, height, look }: Photo) => {
        // No more fits below a tile. The close-up says the rest.
        const values = { width: `${width}`, height: `${height}` };
        if (file === best.file) return say("Best, {width} × {height}", values);
        const like = format.number(likeness(best.look, look), 0);
        return say("{like}% alike, {width} × {height}", { ...values, like });
    };
    return [
        ui.text(`#### ${say("{number}. {n} pictures", { number: number + 1, n: group.length })}`),
        ui.tiles(group, {
            // With its length, as Glint keeps what is ticked by the numbers of the tiles.
            id: `${group.length} ${best.file.path}`,
            picture: ({ file }) => file.picture().fit(TILE),
            title: ({ file }) => file.name,
            detail,
            // They are alike, so they have one shape.
            ratio: Math.max(1, best.width / best.height),
            pick: "many",
            picked: group.filter(({ file }) => isTicked(file, files, state.choices)),
            change: (picked) => decide([files], state.choices, filesOf(picked)),
            open: compare,
            item: ({ file }) => file,
            menu: [
                {
                    label: say("Keep only this one"),
                    press: ({ file }) => keepOnly(file, files, state.choices),
                    icon: "list-checks",
                },
            ],
        }),
    ];
}

function pageButtons(state: State): Content {
    const { page, groups } = state;
    const pages = Math.ceil(groups.length / GROUPS);
    if (pages < 2) return undefined;
    const turn = (by: number) => () => void (state.page += by);
    return [
        ui.text(say("Page {page} of {n}", { page: page + 1, n: pages })),
        ui.button(say("Back"), turn(-1), { off: page === 0, icon: "arrow-left" }),
        ui.button(say("Next"), turn(1), { off: page === pages - 1, icon: "arrow-right" }),
    ];
}

async function removeTicked(groups: readonly Item[][], state: State, call: Call): Promise<void> {
    const removed = await remove(groups, state.choices, call);
    const out = outOf(removed);
    state.search.photos = state.search.photos.filter(({ file }) => !out.has(file));
    state.removed = removed;
    state.choices.mayLoseAll = false;
    regroup(state);
}
