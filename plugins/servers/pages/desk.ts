// What the pages share: the connections to the servers, and how one page leads to another.

import type { Page, Showing } from "glint";
import { behindThePage } from "../behind.ts";
import { connections, type Connections } from "../connect.ts";

export interface Desk extends Pick<Showing, "progress" | "notify" | "open" | "copy"> {
    connections: Connections;
    /** The page that is in front now. */
    view(): Page;
    /** Shows a page in front of the one that is there. */
    turnTo(page: () => Page): void;
    /** Goes back to the page before. */
    goBack(): void;
    /** Goes back to the first page. */
    goHome(): void;
}

/** To be called by the function that shows the page. */
export function deskFor({ progress, notify, open, copy }: Showing): Desk {
    const pages: (() => Page)[] = [];
    return {
        connections: connections(behindThePage()),
        view: () => pages[pages.length - 1](),
        turnTo: (page) => void pages.push(page),
        goBack: () => void pages.pop(),
        goHome: () => void pages.splice(1),
        progress,
        notify,
        open,
        copy,
    };
}
