// What a transfer leaves on a server when it is cut off: half a file, or parts that nobody sees but that are paid for. It
// is noted before it is there, so that it is taken away the next time at the latest.

import { store } from "glint";
import type { Behind } from "./behind.ts";
import { SaidNo } from "./reasons.ts";

export interface Leftovers {
    /** Does `work`, which has `what` lie on the server until it is done. It is noted only when that `takesLong`. */
    during(what: string, takesLong: boolean, work: () => Promise<void>): Promise<void>;
    /** Takes away what still lies there of earlier times. */
    sweep(): Promise<void>;
}

/** What lies on each server, by the servers' ids. All pages share it. */
const lying = new Map<string, Set<string>>();

/** What is being sent at this moment, on whatever page. */
const underWay = new Set<string>();

const keyOf = (id: string) => `left on ${id}`;

/** What lies on the server with this `id`. */
async function noted(id: string): Promise<Set<string>> {
    const before: string[] = lying.has(id) ? [] : ((await store.get(keyOf(id))) ?? []);
    // Another page can have asked for it meanwhile.
    const all = lying.get(id) ?? new Set(before);
    lying.set(id, all);
    return all;
}

async function note(id: string, what: string): Promise<void> {
    const all = await noted(id);
    await store.set(keyOf(id), [...all.add(what)]);
}

async function unnote(id: string, what: string): Promise<void> {
    const all = await noted(id);
    if (all.delete(what)) await store.set(keyOf(id), all.size ? [...all] : null);
}

/** Forgets a server that nobody opens any more. */
export async function forgetLeftovers(id: string): Promise<void> {
    lying.delete(id);
    await store.set(keyOf(id), null);
}

/** What lies on the server with this `id`, and how to take one of it away. */
export function leftoversOn(id: string, takeAway: (what: string) => Promise<unknown>, behind: Behind): Leftovers {
    async function clear(what: string) {
        await takeAway(what).catch((error) => {
            // When the server says no, it is gone already, or nothing can be done about it.
            if (!(error instanceof SaidNo)) throw error;
        });
        await unnote(id, what);
    }

    return {
        async during(what, takesLong, work) {
            underWay.add(what);
            try {
                if (takesLong) await note(id, what);
                await work();
                await unnote(id, what);
            } catch (error) {
                void behind(() => clear(what));
                throw error;
            } finally {
                underWay.delete(what);
            }
        },
        async sweep() {
            for (const what of await noted(id)) if (!underWay.has(what)) await clear(what);
        },
    };
}
