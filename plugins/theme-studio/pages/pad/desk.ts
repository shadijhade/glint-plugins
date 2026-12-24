// The pad with what belongs to it: the color that the person has mixed, the look that changes along, and where all of it
// is kept until the next time.

import { store } from "glint";
import { newSeed } from "../../making/chance.ts";
import { chanceSign, type Ink, padIn as padOfDrawing, svgOf } from "../../making/pixels.ts";
import { say } from "../../words.ts";
import type { Work } from "../work.ts";
import { Board } from "./board.ts";
import { inkColors, inksByChance } from "./inks.ts";
import { type Drawing, newDrawing, padIn, withDrawing } from "./uses.ts";

/** The key under which it is kept. */
const KEPT = "pad";

/** How it is kept. */
interface Kept {
    readonly name: string;
    /** The pad as a drawing. */
    readonly svg: string;
    readonly own: Ink;
}

/**
 * While a line goes on, the look rests for so many times as long as it took to change, before it has what is new of the
 * line: a look with much in it takes long, and the hand would feel each time.
 */
const RESTS = 3;

/** A creature by chance, in colors of the look that can be told apart. */
export const creature = (work: Work): Drawing =>
    newDrawing("creature", chanceSign(newSeed(), inksByChance(inkColors(work.seen))));

export class Desk {
    readonly board: Board;
    /** The color that the person has mixed, and whether they draw in it. */
    own: Ink;
    hasOwn = false;
    /** Whether the last thing that the person did was something on the pad: only then the keys for "Undo" are for it. */
    isLast = false;
    /** Whether a line goes on now. */
    isDrawing = false;
    readonly #work: Work;
    #wearing?: Promise<void>;
    #restsUntil = 0;

    private constructor(work: Work, drawing: Drawing, own: Ink) {
        this.#work = work;
        this.board = new Board(drawing);
        this.own = own;
    }

    /** The pad as the person left it, or with a creature the first time. */
    static async begin(work: Work): Promise<Desk> {
        const { name, svg = "", own = "#ff8fb1" } = (await store.get<Kept>(KEPT)) ?? {};
        const pad = padOfDrawing(svg);
        return new Desk(work, name && pad ? { name, pad } : creature(work), own);
    }

    /** Takes in what the look has of the drawing: it is another one after "Undo", or when a saved look was put on. */
    catchUp(): void {
        const pad = padIn(this.#work.theme, this.board.drawing.name);
        if (pad) this.board.puts(pad);
        this.isLast = false;
    }

    /** A line goes on. The look follows as fast as it can, and nobody waits for it. */
    goesOn(): void {
        this.isDrawing = true;
        if (this.#wearing || Date.now() < this.#restsUntil) return;
        const rests = () => (this.#wearing = undefined);
        // If the look can't have the drawing, the end of the line says so.
        this.#wearing = this.#wears().then(rests, rests);
    }

    /** Something has been done on the pad. */
    async changed(): Promise<void> {
        this.isLast = true;
        this.isDrawing = false;
        await this.#wearing;
        await this.#wears();
        await this.keep();
    }

    /** Keeps it for the next time. */
    async keep(): Promise<void> {
        const { name, pad } = this.board.drawing;
        await store.set(KEPT, { name, svg: svgOf(pad), own: this.own } satisfies Kept);
    }

    /** Begins another drawing. That in the look stays as it is. */
    async begins(drawing: Drawing): Promise<void> {
        this.board.begins(drawing);
        await this.changed();
    }

    /** Has the look show what is on the pad, wherever it has the drawing. */
    async #wears(): Promise<void> {
        const { drawing } = this.board;
        if (withDrawing(this.#work.theme, drawing) === this.#work.theme) return;
        const began = Date.now();
        await this.#work.change(say("Drawing"), (theme) => withDrawing(theme, drawing), { joins: drawing.name });
        this.#restsUntil = Date.now() + (Date.now() - began) * RESTS;
    }
}
