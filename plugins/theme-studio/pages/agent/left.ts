// What there was of the last talk with an agent, from one time that the studio is open to the next.

import { store, tidy } from "glint";
import type { Kept } from "./talk.ts";

/** The key of it. */
const KEY = "talk";

/** For how long it is there. After some weeks an agent knows nothing more of what was said. */
const LASTS = 14 * 24 * 60 * 60_000;

/** What there was as the studio closed. */
export interface Left {
    /** What the person was writing. */
    readonly wish: string;
    readonly talk?: Kept;
}

/** What is being written. A studio that was closed just now may not be done when the next one is opened. */
let writes: Promise<void> = Promise.resolve();

/** Keeps this until the studio is opened the next time. */
export function leave({ wish, talk }: Left): void {
    const left = wish || talk ? { wish, talk, at: Date.now() } : null;
    // Nobody stops it. Where it can't be written, the next time begins without it.
    writes = writes.then(() => tidy(() => store.set(KEY, left))).catch(() => undefined);
}

/** What there was the last time. */
export async function left(): Promise<Left | undefined> {
    await writes;
    const kept = await store.get<Left & { at: number }>(KEY);
    return kept && Date.now() - kept.at < LASTS ? kept : undefined;
}
