// The looks that there were, from one time to the next. Each is kept by a name of its own, so a step more is little to write.

import { store, tidy } from "glint";
import { hashOf } from "../making/chance.ts";
import type { History, Moment } from "../making/history.ts";
import { textOfLook, type Theme } from "../making/theme.ts";

/** The key of what all of them have in common, and what the key of each one begins with. */
const [ALL, EACH] = ["steps", "step "];

/** How many bytes they can have. A plugin can keep some more, for the drawing that one goes on with and what is written now. */
const MOST = 8 << 20;

/** How long nothing more has to be done until they are written, in milliseconds. */
const RESTS = 400;

/** What is kept of all of them. */
interface Kept {
    readonly here: number;
    /** The `id` of each one, and how many bytes it has. */
    readonly each: readonly (readonly [id: number, bytes: number])[];
    /** What stands for the look that the window had then. */
    readonly look: number;
}

/** What there was the last time. */
export interface Last {
    readonly history: History;
    /** Whether the window still has the look that it had at the end of that. */
    readonly isOn: boolean;
}

/** How many bytes each of them has, once somebody has asked for it. */
const bytes = new WeakMap<Moment, number>();

/** How many bytes `moment` has where it is kept, and on a page. */
export function bytesOf(moment: Moment): number {
    const many = bytes.get(moment) ?? new TextEncoder().encode(JSON.stringify(moment)).length;
    bytes.set(moment, many);
    return many;
}

export class Shelf {
    /** What is being written. A studio that was closed just now may not be done when the next one is opened. */
    static #writes: Promise<void> = Promise.resolve();
    /** What is kept, by its `id`. */
    readonly #written = new Map<number, Moment>();
    #next?: { history: History; seen: () => Theme };
    #rests?: ReturnType<typeof setTimeout>;

    /** What there was the last time, if there was one. `theme` is the look that the window has now. */
    async last(theme: Theme): Promise<Last | undefined> {
        await Shelf.#writes;
        const kept = await store.get<Kept>(ALL);
        if (!kept) return undefined;
        const found = await Promise.all(kept.each.map(([id]) => store.get<Moment>(EACH + id)));
        for (const [at, moment] of found.entries()) {
            if (!moment) continue;
            this.#written.set(moment.id, moment);
            bytes.set(moment, kept.each[at][1]);
        }
        const [moments, here] = [[...this.#written.values()], this.#written.get(kept.here)];
        if (moments.length === 0) return undefined;
        return { history: { moments, here: kept.here }, isOn: here !== undefined && kept.look === lookOf(theme) };
    }

    /** Has `history` written once nothing more is done for a while. `seen` says which look the window has then. */
    keep(history: History, seen: () => Theme): void {
        this.#next = { history, seen };
        clearTimeout(this.#rests);
        this.#rests = setTimeout(() => this.write(), RESTS);
    }

    /** Writes at once what isn't written yet. */
    write(): Promise<void> {
        clearTimeout(this.#rests);
        // Nobody stops it: neither who closes the studio, nor a press that ends the one before it. Where there is no room
        // for them, the studio goes on without: they aren't there the next time, and that is all.
        Shelf.#writes = Shelf.#writes.then(() => tidy(() => this.#write())).catch(() => undefined);
        return Shelf.#writes;
    }

    async #write(): Promise<void> {
        if (!this.#next) return;
        const { history, seen } = this.#next;
        this.#next = undefined;
        const stays = this.#fitting(history);
        for (const moment of stays) {
            if (this.#written.get(moment.id) === moment) continue;
            await store.set(EACH + moment.id, moment);
            this.#written.set(moment.id, moment);
        }
        const each = stays.map((moment) => [moment.id, bytesOf(moment)] as const);
        await store.set(ALL, { here: history.here, each, look: lookOf(seen()) } satisfies Kept);
        const ids = new Set(stays.map(({ id }) => id));
        for (const id of [...this.#written.keys()].filter((id) => !ids.has(id))) {
            await store.set(EACH + id, null);
            this.#written.delete(id);
        }
    }

    /** Those that there is room for. The one that is seen comes first, then those that are kept, and then the newest. */
    #fitting({ moments, here }: History): Moment[] {
        const rankOf = ({ id, isKept }: Moment) => (id === here ? 2 : Number(isKept ?? false));
        const sorted = moments.toSorted((one, other) => rankOf(other) - rankOf(one) || other.id - one.id);
        let left = MOST;
        const fits = new Set(sorted.filter((moment) => (left -= bytesOf(moment)) >= 0));
        return moments.filter((moment) => fits.has(moment));
    }
}

/** A number that stands for what `theme` looks like, whichever side of it is seen. */
const lookOf = (theme: Theme): number => hashOf(textOfLook({ ...theme, mode: undefined }));
