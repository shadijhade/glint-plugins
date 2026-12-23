// Which of several copies is kept.

import { ui, type Content, type Item } from "glint";
import { isIn, shortened } from "../finding/files.ts";
import { say } from "../words.ts";
import { MOST_CHOICES } from "./room.ts";

export interface Rule {
    keeps: "oldest" | "newest" | "shortest" | "folder";
    /** The path of the folder in which copies are kept. */
    folder: string;
}

/** The copies in the order of the `rule`: the first is the one to keep. */
export function inOrder(copies: readonly Item[], rule: Rule): Item[] {
    const order = orderOf(rule);
    // Copies often are as old as what they were made of, but "Cat - Copy.jpg" is longer than "Cat.jpg".
    return copies.toSorted(
        (one, other) => order(one, other) || byAge(one, other) || byLength(one, other) || byName(one, other),
    );
}

function orderOf({ keeps, folder }: Rule): (one: Item, other: Item) => number {
    switch (keeps) {
        case "oldest":
            return byAge;
        case "newest":
            return (one, other) => byAge(other, one);
        case "shortest":
            return byLength;
        case "folder":
            return (one, other) => Number(isIn(other.path, folder)) - Number(isIn(one.path, folder));
    }
}

function byAge(one: Item, other: Item): number {
    return one.modified.getTime() - other.modified.getTime();
}

function byLength(one: Item, other: Item): number {
    return one.path.length - other.path.length;
}

function byName(one: Item, other: Item): number {
    return one.path < other.path ? -1 : 1;
}

/** The fields for the `rule`, for `copies` that were found below these `folders`. */
export function ruleFields(
    rule: Rule,
    copies: readonly Item[][],
    folders: readonly Item[],
    set: (rule: Rule) => unknown,
): Content {
    const rules = [
        { value: "oldest", label: say("The oldest") },
        { value: "newest", label: say("The newest") },
        { value: "shortest", label: say("The one with the shortest path") },
        { value: "folder", label: say("The one in a folder") },
    ] as const;
    const keep = ui.choice(say("Keep"), rule.keeps, rules, { change: (keeps) => set({ ...rule, keeps }) });
    if (rule.keeps !== "folder") return keep;
    const places = placesOf(copies, folders, rule).map((path) => ({ value: path, label: shortened(path, folders) }));
    const hint = say("Where none is in it, the oldest is kept");
    return [
        keep,
        ui.choice(say("Folder"), rule.folder, places, { hint, change: (folder) => set({ ...rule, folder }) }),
    ];
}

/** The folders that can be chosen: those that have copies in them or below them, down from the chosen `folders`. */
function placesOf(copies: readonly Item[][], folders: readonly Item[], { folder }: Rule): string[] {
    const paths = new Set([folder, ...folders.map(({ path }) => path)]);
    const isBelow = (path: string) => folders.some((folder) => isIn(path, folder.path));
    for (const { parent } of copies.flat()) {
        for (let path = parent; !paths.has(path) && isBelow(path); path = path.slice(0, path.lastIndexOf("\\"))) {
            paths.add(path);
        }
    }
    return [...paths].slice(0, MOST_CHOICES).sort((one, other) => one.localeCompare(other));
}
