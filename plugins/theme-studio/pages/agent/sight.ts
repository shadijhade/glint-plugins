// How the page of the agents gets in front of the person: it is drawn anew whenever something happens there, and what
// matters is told in a corner of the window while they look at another page of the studio, or have closed it.

import type { Studio } from "../studio.ts";

/** How long it takes at most until a page that has changed is drawn. */
const DRAWN = 300;

/** Whether something has ended because somebody stopped it. */
export const isStop = (error: unknown): boolean => error instanceof Error && error.name === "AbortError";

export class Sight {
    readonly #studio: Studio;
    /** Whether the page was drawn since this is false. */
    isSeen = false;

    constructor(studio: Studio) {
        this.#studio = studio;
    }

    /** Has the page be drawn as it is now. */
    show(): void {
        try {
            this.#studio.given.show();
        } catch (error) {
            // Nobody waits any more for what this is a part of. The page is drawn without it too.
            if (!isStop(error)) throw error;
        }
    }

    /** Shows it, and tells the person if they don't look at it. */
    tell(text: string): void {
        const { given } = this.#studio;
        this.isSeen = false;
        this.show();
        setTimeout(() => {
            if (!(this.isSeen && given.isInSight) && !given.signal.aborted) given.notify(text);
        }, DRAWN);
    }
}
