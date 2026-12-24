// The look that is being made. All pages change it through this, so each change is seen at once, stands in the history and
// can be taken back, whoever made it.

import { looks } from "glint";
import {
    added,
    after,
    anew,
    before,
    begun,
    type Change,
    firstIn,
    type History,
    hereIn,
    keeping,
    type Moment,
    withHere,
    wentTo,
} from "../making/history.ts";
import { differs, isSame, type Seen, type Theme, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import { nameOfPart } from "./parts.ts";
import type { Last, Shelf } from "./shelf.ts";

/** All colors of both sides of a look, as they are seen. */
export interface Sides {
    light: Seen;
    dark: Seen;
}

/** What there is to say about a change. */
export interface How {
    /** The side that is seen then. It is the one that is seen now unless this says something else, or the theme does. */
    isDark?: boolean;
    /** What kind of change it is, for one that goes on, as with a slider: those that follow soon are one with it. */
    joins?: string;
}

/** All colors of both sides of `theme`, with those that Glint works out. */
export async function sidesOf(theme: Theme): Promise<Sides> {
    // No color comes from a drawing, and those are large.
    const plain = withStyle(theme, { drawings: undefined, stickers: undefined });
    const [light, dark] = await Promise.all([looks.colors(plain, false), looks.colors(plain, true)]);
    return { light, dark };
}

/** `theme` without the side that it asks for: the studio says itself which one is seen. */
const forBoth = ({ mode: _mode, ...theme }: Theme): Theme => theme;

export class Work {
    /** The look that the window has. */
    theme: Theme;
    /** Whether its dark side is seen. */
    isDark: boolean;
    /** All colors of it. */
    sides: Sides;
    /** How often the look has changed by something else than {@link change}: by an option of Glint's, or "Undo". */
    turns = 0;
    /** The look as Glint says it. */
    #told: Theme;
    #history: History;
    readonly #shelf: Shelf;

    private constructor(theme: Theme, isDark: boolean, sides: Sides, shelf: Shelf, last?: Last) {
        this.#told = theme;
        this.theme = forBoth(theme);
        this.isDark = isDark;
        this.sides = sides;
        this.#shelf = shelf;
        const now = this.#moment(say("As it was"));
        if (!last) this.#history = begun(now);
        else
            this.#history = last.isOn ? withHere(last.history, { theme: this.theme, isDark }) : anew(last.history, now);
    }

    /** Begins with the look that there is. If it is still the one of the last time, that goes on. */
    static async begin(shelf: Shelf): Promise<Work> {
        const { theme, isDark } = await looks.now();
        const [sides, last] = await Promise.all([sidesOf(theme), shelf.last(theme)]);
        return new Work(theme, isDark, sides, shelf, last);
    }

    /** All looks that there were, also those of the times before. */
    get history(): History {
        return this.#history;
    }

    set history(history: History) {
        this.#history = history;
        this.#keep();
    }

    /** The colors of the side that is seen. */
    get seen(): Seen {
        return this.isDark ? this.sides.dark : this.sides.light;
    }

    /** The look that all began with that led to the one that is seen. */
    get first(): Moment {
        return firstIn(this.history);
    }

    get canGoBack(): boolean {
        return before(this.history) !== undefined;
    }

    get canGoOn(): boolean {
        return after(this.history) !== undefined;
    }

    /** Has the window look as `make` makes it of the look that there is. `label` says in the history what was done. */
    async change(label: string, make: (theme: Theme) => Theme, { isDark, joins }: How = {}): Promise<void> {
        if (!joins || joins !== hereIn(this.history).joins) await this.catchUp();
        const theme = make(this.theme);
        const side = isDark ?? (theme.mode === "dark" || (theme.mode !== "light" && this.isDark));
        await this.#wear(forBoth(theme), side);
        this.history = added(this.history, this.#moment(label, joins));
    }

    /** Has the look be called so from now on. It is still the same one for the pages, with all that they know of it. */
    call(words: Pick<Theme, "name" | "author" | "about" | "tags">): void {
        Object.assign(this.theme, words);
        this.history = withHere(this.history, { theme: this.theme });
    }

    /** Shows the light or the dark side. */
    async turn(isDark: boolean): Promise<void> {
        await this.catchUp();
        await this.#wear(this.theme, isDark);
        this.history = withHere(this.history, { isDark });
        this.turns += 1;
    }

    async goBack(): Promise<void> {
        await this.goTo(before(this.history)?.id);
    }

    async goOn(): Promise<void> {
        await this.goTo(after(this.history)?.id);
    }

    /** Brings back the look of the moment with this `id`. */
    async goTo(id: number | undefined): Promise<void> {
        if (id === undefined) return;
        this.history = wentTo(this.history, id);
        const { theme, isDark } = hereIn(this.history);
        await this.#wear(theme, isDark);
        this.turns += 1;
    }

    /** Keeps the moment with this `id`, or no longer. */
    keep(id: number, isKept: boolean): void {
        this.history = keeping(this.history, id, isKept);
    }

    /** Takes in what has changed without {@link change}: with Glint's own options, or anywhere else in Glint. */
    async catchUp(): Promise<void> {
        const { theme, isDark } = await looks.now();
        if (isDark !== this.isDark) {
            this.isDark = isDark;
            this.history = withHere(this.history, { isDark });
            this.turns += 1;
        }
        if (isSame(theme, this.#told)) return;
        const parts = differs(forBoth(this.#told), forBoth(theme));
        const { name, author, about, tags } = theme.name ? theme : this.theme;
        this.#told = theme;
        if (parts.length === 0) return this.#keep();
        this.theme = { ...forBoth(theme), name, author, about, tags };
        this.sides = await sidesOf(theme);
        const label = theme.name || (parts.length > 1 ? say("Several changes") : nameOfPart(parts[0]));
        this.history = added(this.history, this.#moment(label, `own ${parts.join(" ")}`));
        this.turns += 1;
    }

    async #wear(theme: Theme, isDark: boolean): Promise<void> {
        // All at once: Glint does one after another, and draws the window only then.
        const wears = looks.wear(theme, isDark === this.isDark ? {} : { isDark });
        const [now, sides] = await Promise.all([looks.now(), sidesOf(theme), wears]);
        this.#told = now.theme;
        this.theme = theme;
        this.isDark = now.isDark;
        this.sides = sides;
    }

    #keep(): void {
        this.#shelf.keep(this.#history, () => this.#told);
    }

    #moment(label: string, joins?: string): Change {
        return { theme: this.theme, isDark: this.isDark, label, at: Date.now(), joins };
    }
}
