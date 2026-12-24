// Small windows are too much to make at every step of a drag, so they wait for the hand to rest.

import type { Stay } from "glint";

/** How long nothing may have been asked for, for the hand to be at rest. */
const RESTS = 300;

/**
 * A function that `does` its work at once, or where that was asked for a moment ago, as in a drag, once the hand rests.
 * The page is shown anew then.
 */
export function calm({ signal, show }: Stay, does: () => unknown): () => Promise<void> {
    let last = -Infinity;
    let rests: ReturnType<typeof setTimeout> | undefined;

    async function atRest(): Promise<void> {
        if (signal.aborted) return;
        await does();
        show();
    }

    return async () => {
        const isGoingOn = performance.now() - last < RESTS;
        last = performance.now();
        clearTimeout(rests);
        if (isGoingOn) rests = setTimeout(atRest, RESTS);
        else await does();
    };
}
