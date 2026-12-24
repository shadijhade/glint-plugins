// What is on the pad, and what the person does with it: strokes, what is done with all of it at once, and the way back.

import { drawnOn, type Ink, isAlike, type Mirror, moved, type Pad, type Tool } from "../../making/pixels.ts";
import type { Drawing } from "./uses.ts";

/** What a drag over the pad does: it draws with a tool, or it moves all that is there. */
export type Hand = Tool | "move";

/** A place on the pad from 0 to 1, from the left and from the top. */
type Place = readonly [across: number, down: number];

/** A line that is being drawn: what there was before it, and the first and the last place of it. */
interface Line {
    readonly from: Drawing;
    readonly first: Place;
    last: Place;
}

/** How many steps can be taken back. */
const MOST = 200;

/** A pad with the hand that draws on it. */
export class Board {
    hand: Hand = "pen";
    ink: Ink = "@accent";
    mirror: Mirror = "none";
    #here: Drawing;
    #past: Drawing[] = [];
    #next: Drawing[] = [];
    #line?: Line;

    constructor(drawing: Drawing) {
        this.#here = drawing;
    }

    /** What is on it now. */
    get drawing(): Drawing {
        return this.#here;
    }

    get pad(): Pad {
        return this.#here.pad;
    }

    get canGoBack(): boolean {
        return this.#past.length > 0;
    }

    get canGoOn(): boolean {
        return this.#next.length > 0;
    }

    /** Goes on with a line. It comes in pieces: the first `begins` it, and the last `ends` it, which can be empty. */
    draws(places: readonly Place[], { begins, ends }: { begins: boolean; ends: boolean }): void {
        // What begins it doesn't come when a button's function still ran then.
        const isFirst = places.length > 0 && (begins || !this.#line);
        if (isFirst) this.#line = { from: this.#here, first: places[0], last: places[0] };
        const line = this.#line;
        if (!line) return;
        if (places.length > 0) {
            this.#here = { ...this.#here, pad: this.#drawn(line, places, isFirst) };
            line.last = places[places.length - 1];
        }
        if (!ends) return;
        this.#line = undefined;
        if (isAlike(line.from.pad, this.pad)) this.#here = line.from;
        else this.#keeps(line.from);
    }

    /** The pad with these places of a line on it. */
    #drawn({ from, first, last }: Line, places: readonly Place[], begins: boolean): Pad {
        const to = places[places.length - 1];
        switch (this.hand) {
            case "pen":
            case "eraser":
                return drawnOn(this.pad, this.hand, [last, ...places], this.ink, this.mirror);
            case "fill":
                return begins ? drawnOn(this.pad, this.hand, places, this.ink, this.mirror) : this.pad;
            case "move": {
                const far = (way: 0 | 1) => Math.round((to[way] - first[way]) * this.pad.size);
                return moved(from.pad, far(0), far(1));
            }
            default:
                return drawnOn(from.pad, this.hand, [first, to], this.ink, this.mirror);
        }
    }

    /** Has the drawing look like `pad` now. */
    puts(pad: Pad): void {
        if (!isAlike(pad, this.pad)) this.begins({ ...this.#here, pad });
    }

    /** Has another drawing on the pad. */
    begins(drawing: Drawing): void {
        this.#keeps(this.#here);
        this.#here = drawing;
    }

    goBack(): void {
        const before = this.#past.pop();
        if (!before) return;
        this.#next.push(this.#here);
        this.#here = before;
    }

    goOn(): void {
        const after = this.#next.pop();
        if (!after) return;
        this.#past.push(this.#here);
        this.#here = after;
    }

    /** Remembers how it was. */
    #keeps(before: Drawing): void {
        this.#past = [...this.#past, before].slice(-MOST);
        this.#next = [];
    }
}
