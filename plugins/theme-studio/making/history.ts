// All looks that there were, this time and the times before. It is a tree: who goes back and changes something begins a
// branch, and what was ahead stays there. So nothing that came by chance is ever lost.

import type { Theme } from "./theme.ts";

/** A look that there was. */
export interface Moment {
    readonly id: number;
    /** The one that it was made from. The first has none, nor has one that the studio found when it was opened. */
    readonly from?: number;
    readonly theme: Theme;
    readonly isDark: boolean;
    /** What was done, as the person reads it. */
    readonly label: string;
    /** When that was, in milliseconds since 1970. */
    readonly at: number;
    /** What kind of change it was, for one that can go on. */
    readonly joins?: string;
    /** Whether the person wants to have it kept. */
    readonly isKept?: boolean;
    /** The one that "Undo" came from when it last led here. */
    readonly onward?: number;
}

/** All of them, from the oldest to the newest. */
export interface History {
    readonly moments: readonly Moment[];
    /** The `id` of the one that is seen. */
    readonly here: number;
}

/** What is new about a moment. */
export type Change = Pick<Moment, "theme" | "isDark" | "label" | "at" | "joins">;

/** How soon a change has to follow one of its kind to be the same change, in milliseconds. */
const SOON = 1_500;

/** How many moments there are at most. */
const MOST = 100;

/** The history that begins with this. */
export const begun = (change: Change): History => ({ moments: [{ ...change, id: 1 }], here: 1 });

const withId = ({ moments }: History, id: number | undefined): Moment | undefined =>
    moments.find((moment) => moment.id === id);

/** The one that is seen. */
export const hereIn = (history: History): Moment => withId(history, history.here) ?? history.moments[0];

/** The first of those that led to the one that is seen. */
export function firstIn(history: History): Moment {
    let [first, from]: [Moment, Moment | undefined] = [hereIn(history), before(history)];
    while (from) [first, from] = [from, withId(history, from.from)];
    return first;
}

/** Whether the one that is seen is the one with this `id`, or was made from that. */
export function comesFrom(history: History, id: number): boolean {
    let moment: Moment | undefined = hereIn(history);
    while (moment && moment.id !== id) moment = withId(history, moment.from);
    return moment !== undefined;
}

/** The one that "Undo" leads to. */
export const before = (history: History): Moment | undefined => withId(history, hereIn(history).from);

/** The one that "Redo" leads to: the one that "Undo" came from, or the newest that was made from the one that is seen. */
export const after = (history: History): Moment | undefined =>
    withId(history, hereIn(history).onward) ?? history.moments.findLast(({ from }) => from === history.here);

/** `history` with a change of what is seen. One that goes on with the change before takes its place. */
export function added(history: History, change: Change): History {
    const here = hereIn(history);
    const isNew = change.joins === undefined || change.joins !== here.joins || change.at - here.at > SOON;
    if (isNew || here.isKept || after(history)) {
        return withNew(history, { ...change, from: here.id });
    }
    return withHere(history, change);
}

/** `history` with a look that was made of none that is there. */
export const anew = (history: History, change: Change): History => withNew(history, change);

function withNew(history: History, moment: Omit<Moment, "id">): History {
    const id = history.moments.reduce((most, { id }) => Math.max(most, id), 0) + 1;
    return shortened({ moments: [...history.moments, { ...moment, id }], here: id });
}

/** `history` where the one that is seen is otherwise. */
export function withHere(history: History, change: Partial<Omit<Moment, "id" | "from">>): History {
    const moments = history.moments.map((moment) => (moment.id === history.here ? { ...moment, ...change } : moment));
    return { ...history, moments };
}

/** `history` where the moment with this `id` is seen. */
export function wentTo(history: History, id: number): History {
    if (!withId(history, id)) return history;
    const there = { ...history, here: id };
    return hereIn(history).from === id ? withHere(there, { onward: history.here }) : there;
}

/** `history` where the moment with this `id` is kept, or no longer. */
export function keeping(history: History, id: number, isKept: boolean): History {
    return {
        ...history,
        moments: history.moments.map((moment) => (moment.id === id ? { ...moment, isKept } : moment)),
    };
}

/**
 * `history` without its oldest moments, where there are too many. The one that is seen stays, with the first of those that
 * led to it, and so do those that are kept.
 */
function shortened(history: History): History {
    if (history.moments.length <= MOST) return history;
    const first = firstIn(history);
    const goes = history.moments.find((moment) => !moment.isKept && moment !== first && moment.id !== history.here);
    if (!goes) return history;
    const left = history.moments.filter((moment) => moment !== goes);
    const moments = left.map((moment) => (moment.from === goes.id ? { ...moment, from: goes.from } : moment));
    return shortened({ ...history, moments });
}
