// What differs between two folders.

import type { Item } from "glint";
import type { Unread } from "./batch.ts";
import { bytesOf, compared, OFTEN, type Far } from "./copies.ts";
import { isIn, placeIn } from "./files.ts";

/** Dates that are no further apart than this, in milliseconds, are the same: some drives count in steps of 2 seconds. */
const MOMENT = 2_000;

/** What Windows has for itself on each drive. */
const OF_WINDOWS = /^(\$recycle\.bin|system volume information)\\/;

/** A file in the first folder, and one in the second. */
export type Pair = [one: Item, other: Item];

/** What only one of the folders has: a file, or a folder with files in it. */
export interface Missing {
    item: Item;
    files: number;
    size: number;
    /** How many of its files the other folder has too, but elsewhere. */
    elsewhere: number;
}

export interface Differences {
    /** What only the first folder has, and what only the second has. */
    missing: [Missing[], Missing[]];
    /** Files with the same name in the same place that aren't the same. */
    different: Pair[];
    /** Files that are the same, but have other names or are in other places. */
    moved: Pair[];
    /** How many files are the same, by the same name in the same place. */
    same: number;
    unread: Unread;
}

/** What is in a folder. */
interface Listed {
    /** All by their places in there, in small letters and with a `\` behind that of a folder. */
    items: Map<string, Item>;
    /** The places of folders that can't be read. */
    closed: string[];
}

/** Compares two folders. Files with the same size and date count as the same, unless `isSure` has all bytes compared. */
export async function* differencesOf([one, other]: Pair, isSure: boolean): AsyncGenerator<Far, Differences> {
    const unread: Unread = new Set();
    const first = yield* listed(one, unread);
    const second = yield* listed(other, unread, first.items.size);
    const alone = [aloneIn(first, second), aloneIn(second, first)] as const;
    const { different, unsure, ...sure } = atSamePlaces(first, second, isSure);
    let { same } = sure;
    const alike = ofSameSize(alone.flat(), [...first.items.values(), ...second.items.values()], one);
    yield { files: first.items.size + second.items.size, toRead: bytesOf([...unsure, ...alike].flat()) };

    for (const pair of unsure) {
        const copies = yield* compared(pair, unread);
        if (copies.length > 0) same += 1;
        else if (!pair.some((file) => unread.has(file))) different.push(pair);
    }
    const isAlone = new Set(alone.flat());
    const moved: Pair[] = [];
    for (const files of alike) {
        const groups = yield* compared(files, unread);
        moved.push(...groups.flatMap((copies) => pairsAmong(copies, isAlone, one)));
    }
    const elsewhere = new Set(moved.flat());
    return {
        missing: [missingOf(alone[0], elsewhere), missingOf(alone[1], elsewhere)],
        different,
        moved,
        same,
        unread,
    };
}

/** Lists what is in a `folder`. There were so many items `before` it. */
async function* listed(folder: Item, unread: Unread, before = 0): AsyncGenerator<Far, Listed> {
    const placeOf = ({ path, isFolder }: Item) => placeIn(folder, path).toLowerCase() + (isFolder ? "\\" : "");
    const items = new Map<string, Item>();
    const closed: string[] = [];
    const missed = (inside: Item, error: Error) => {
        if (inside === folder) throw error;
        if (OF_WINDOWS.test(placeOf(inside))) return;
        unread.add(inside);
        closed.push(placeOf(inside));
    };
    for await (const item of folder.walk({ missed })) {
        const place = placeOf(item);
        // What a link leads to is somewhere else.
        if (item.isLink || OF_WINDOWS.test(place)) continue;
        items.set(place, item);
        if (items.size % OFTEN === 0) yield { files: before + items.size };
    }
    return { items, closed };
}

/** What only the first of these has. Nobody knows that of what is in a folder that can't be read in one of them. */
function aloneIn({ items, closed }: Listed, other: Listed): Item[] {
    const unknown = [...closed, ...other.closed];
    const isUnknown = (place: string) => unknown.some((folder) => place.startsWith(folder));
    return [...items].flatMap(([place, item]) => (other.items.has(place) || isUnknown(place) ? [] : item));
}

/** Compares files with the same names in the same places, as far as that goes without reading them. */
function atSamePlaces(first: Listed, second: Listed, isSure: boolean) {
    const different: Pair[] = [];
    const unsure: Pair[] = [];
    let same = 0;
    for (const [place, file] of first.items) {
        const other = second.items.get(place);
        if (!other || file.isFolder) continue;
        const hasSameDate = Math.abs(file.modified.getTime() - other.modified.getTime()) <= MOMENT;
        if (file.size !== other.size) different.push([file, other]);
        else if (file.size > 0 && (isSure || !hasSameDate)) unsure.push([file, other]);
        else same += 1;
    }
    return { different, unsure, same };
}

/** The files of both folders that may be the same as one of those that are `alone`, in groups of one size. */
function ofSameSize(alone: readonly Item[], files: readonly Item[], one: Item): Item[][] {
    const sizes = new Set(alone.map(({ size }) => size));
    // Empty files are all the same, and that says nothing.
    sizes.delete(0);
    const groups = Map.groupBy(
        files.filter(({ size }) => sizes.has(size)),
        ({ size }) => size,
    );
    const isInOne = ({ path }: Item) => isIn(path, one.path);
    return [...groups.values()].filter((group) => group.some(isInOne) && !group.every(isInOne));
}

/** Files that are the same, with one from each folder: those that are alone, and any other where there are none left. */
function pairsAmong(copies: readonly Item[], isAlone: ReadonlySet<Item>, one: Item): Pair[] {
    const ones = copies.filter(({ path }) => isIn(path, one.path));
    const others = copies.filter((file) => !ones.includes(file));
    if (ones.length === 0 || others.length === 0) return [];
    const [lonelyOnes, lonelyOthers] = [ones, others].map((files) => files.filter((file) => isAlone.has(file)));
    const length = Math.max(lonelyOnes.length, lonelyOthers.length);
    return Array.from({ length }, (_, at) => [lonelyOnes[at] ?? ones[0], lonelyOthers[at] ?? others[0]]);
}

/** What is missing in the other folder, without what it has `elsewhere`. A folder stands for all that is in it. */
function missingOf(alone: readonly Item[], elsewhere: ReadonlySet<Item>): Missing[] {
    const missing: Missing[] = [];
    // The folders by their paths, each with the topmost one around it that is missing.
    const tops = new Map<string, Missing>();
    for (const item of alone) {
        const top = tops.get(item.parent) ?? { item, files: 0, size: 0, elsewhere: 0 };
        if (top.item === item) missing.push(top);
        if (item.isFolder) {
            tops.set(item.path, top);
            continue;
        }
        top.files += 1;
        top.size += item.size;
        if (elsewhere.has(item)) top.elsewhere += 1;
    }
    // A folder whose files are all elsewhere was only moved, and one without files is no loss.
    return missing.filter(({ files, elsewhere }) => elsewhere < files);
}
