// What goes to the Recycle Bin: of each group all files but the first, unless the person decides otherwise.

import { format, itemAt, plan, ui, type Block, type Call, type Content, type Item } from "glint";
import { bytesOf } from "../finding/copies.ts";
import { say } from "../words.ts";

/** Files of which one is enough. The first is the one to keep. */
export type Group = readonly Item[];

/** What the person decided. */
export interface Choices {
    /** The files that they ticked or unticked. */
    own: Map<Item, boolean>;
    /** Whether groups may go of which nothing is left. */
    mayLoseAll: boolean;
}

/** What came of it. */
export interface Removed {
    gone: Item[];
    /** Files that aren't as they were when they were compared. */
    changed: Item[];
}

export const noChoices = (): Choices => ({ own: new Map(), mayLoseAll: false });

/** What is left of the `choices` when another file of each group is kept: only what the person wants to stay. */
export function onlyStaying({ own }: Choices): Choices {
    return { own: new Map([...own].filter(([, goes]) => !goes)), mayLoseAll: false };
}

/** The files of the `groups` that are ticked. */
export function ticked(groups: readonly Group[], choices: Choices): Item[] {
    return groups.flatMap((group) => group.filter((file) => isTicked(file, group, choices)));
}

export function isTicked(file: Item, group: Group, { own }: Choices): boolean {
    return own.get(file) ?? file !== group[0];
}

/** Notes what the person has changed in the `groups` that they see, of which these files are `picked` now. */
export function decide(groups: readonly Group[], choices: Choices, picked: Iterable<Item>): void {
    const now = new Set(picked);
    for (const group of groups) {
        for (const file of group) {
            if (isTicked(file, group, choices) !== now.has(file)) choices.own.set(file, now.has(file));
        }
    }
    // What they agreed to was about other groups than there may be now.
    choices.mayLoseAll = false;
}

/** Ticks all files of the `group` but this one. */
export function keepOnly(file: Item, group: Group, choices: Choices): void {
    decide(
        [group],
        choices,
        group.filter((other) => other !== file),
    );
}

/** The groups in which every file is ticked. */
function lostGroups(groups: readonly Group[], choices: Choices): Group[] {
    return groups.filter((group) => group.every((file) => isTicked(file, group, choices)));
}

/** Warns of the `groups` of which nothing would be left, and asks whether that is wanted. */
export function warning(groups: readonly Group[], choices: Choices): Content {
    const lost = lostGroups(groups, choices);
    if (lost.length === 0) return undefined;
    const [[name]] = lost;
    const allow = (may: boolean) => void (choices.mayLoseAll = may);
    return [
        ui.note(
            say("In {n} groups all files are ticked, so nothing would be left of “{name}”", { n: lost.length, name }),
            "bad",
        ),
        ui.switch(say("Recycle the last ones, too"), choices.mayLoseAll, { change: allow }),
    ];
}

/** The button that recycles what is ticked in the `groups`. It is off as long as the {@link warning} has no answer. */
export function removeButton(groups: readonly Group[], choices: Choices, remove: () => unknown): Block {
    const files = ticked(groups, choices);
    const label = say("Recycle {n} files and free {size}", { n: files.length, size: format.size(bytesOf(files)) });
    const isOff = files.length === 0 || (lostGroups(groups, choices).length > 0 && !choices.mayLoseAll);
    return ui.button(label, remove, { main: true, off: isOff, icon: "trash" });
}

/** Has Glint recycle what is ticked in the `groups`, once the person agrees. */
export async function remove(groups: readonly Group[], choices: Choices, { progress }: Call): Promise<Removed> {
    const nothing = { gone: [], changed: [] };
    // The last file of a group can have been ticked by the same press.
    if (lostGroups(groups, choices).length > 0 && !choices.mayLoseAll) return nothing;
    const going: Item[] = [];
    const changed: Item[] = [];
    for (const [number, group] of groups.entries()) {
        const goes = group.filter((file) => isTicked(file, group, choices));
        if (goes.length === 0) continue;
        await progress(number, groups.length);
        const same = await unchanged(group);
        changed.push(...group.filter((file) => !same.has(file)));
        // Without the one that stays, a copy is the last that there is.
        const isSafe = goes.length === group.length || group.some((file) => same.has(file) && !goes.includes(file));
        if (isSafe) going.push(...goes.filter((file) => same.has(file)));
    }
    if (going.length === 0) return { gone: [], changed };
    const steps = going.map((file) => ({ recycle: file }));
    const done = await plan(say("Recycle {n} files", { n: going.length }), steps);
    return { gone: done.map(({ recycle }) => recycle), changed };
}

/** Those of the files that are as they were when they were compared. */
async function unchanged(files: Group): Promise<Set<Item>> {
    const now = await Promise.all(files.map(({ path }) => itemAt(path)));
    const isSame = ({ size, modified }: Item, now: Item | null) =>
        now?.size === size && now.modified.getTime() === modified.getTime();
    return new Set(files.filter((file, number) => isSame(file, now[number])));
}

/** The files that are out of the question by now: they are gone, or nobody knows any more what is in them. */
export function outOf({ gone, changed }: Removed): Set<Item> {
    return new Set([...gone, ...changed]);
}

/** What the page says once something was removed. */
export function shownRemoved({ gone, changed }: Removed): Content {
    const size = format.size(bytesOf(gone));
    return [
        gone.length > 0 && ui.note(say("{size} are in the Recycle Bin, and free once it is emptied", { size }), "good"),
        changed.length > 0 &&
            ui.note(
                say("{n} files have changed since they were compared, such as “{name}”. They stay", {
                    n: changed.length,
                    name: changed[0],
                }),
                "warn",
            ),
    ];
}
