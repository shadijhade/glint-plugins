// What the pages of the place share: what is known, and how one page leads to another.

import type { Page, Showing } from "glint";
import type { Stock } from "./stock.ts";
import type { Step } from "./work.ts";

export interface Desk {
    stock: Stock;
    /** The programs that the person wants no updates of, by their keys. */
    skipped: Set<string>;
    /** Shows a page in place of the lists. */
    turnTo(page: () => Page): void;
    goBack(): void;
    /** Does these steps, and shows how far they are. */
    start(steps: Step[]): void;
    /** Does something while the person goes on. It ends with the page. */
    inBackground(task: Promise<void>): void;
    /** Shows what has changed while nothing was pressed. */
    redraw(): void;
    /** Says what is under way. */
    progress: Showing["progress"];
}
