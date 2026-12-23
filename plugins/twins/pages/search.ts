// A search that goes on while its page is there: how far it is, and what stops it.

import { ui, type Block, type Content, type Item } from "glint";
import type { Unread } from "../finding/batch.ts";
import { say } from "../words.ts";

/** How many milliseconds there are at least between two drawings of the page. */
const PAUSE = 500;

/** How many times as long as it takes to draw the page there is nothing drawn after it. */
const REST = 10;

/** What every search has. */
export interface Search {
    /** What shows how far it is, until it has ended. */
    far?: Block;
    /** Whether it ended before it was done. */
    isStopped: boolean;
    /** Whether a button of the page began it. While that is at work, Glint has a button of its own to stop it. */
    isByButton: boolean;
}

/** Hands what `steps` bring to `take` until they are stopped, and draws the page anew now and then. */
export async function follow<Step>(
    search: Search,
    steps: AsyncIterable<Step>,
    take: (step: Step) => void,
    draw: () => void,
): Promise<void> {
    let next = 0;
    try {
        for await (const step of steps) {
            if (search.isStopped) return;
            take(step);
            const start = performance.now();
            if (start < next) continue;
            draw();
            const end = performance.now();
            next = end + Math.max(PAUSE, REST * (end - start));
        }
        search.far = undefined;
    } finally {
        stop(search);
    }
}

/** Ends a search that isn't done. What is under way for it still runs to its end, and nothing comes of it. */
export function stop(search: Search): void {
    if (!search.far) return;
    search.far = undefined;
    search.isStopped = true;
}

/** What the page says of a `search`: how far it is, or that it didn't come to its end. */
export function shownSearch(search: Search): Content {
    const { far, isStopped, isByButton } = search;
    return [
        far,
        far && !isByButton && ui.button(say("Stop looking"), () => stop(search), { icon: "circle-stop" }),
        isStopped && ui.note(say("It was stopped before it had seen everything"), "warn"),
    ];
}

/** What the page says of what wasn't read. */
export function shownUnread(unread: Unread): Content {
    const { online = [], broken = [] } = Object.groupBy(unread, ({ isOnline }) => (isOnline ? "online" : "broken"));
    const about = (items: readonly Item[]) => ({ n: items.length, name: items[0] });
    return [
        online.length > 0 && ui.note(say("{n} files are only online, such as “{name}”", about(online)), "warn"),
        broken.length > 0 && ui.note(say("{n} items can't be read, such as “{name}”", about(broken)), "warn"),
    ];
}
