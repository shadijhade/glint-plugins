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
import { mixed } from "../making/color.ts";
import { differs, isSame, paletteOf, type Seen, styleOf, type Theme, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import { nameOfPart } from "./parts.ts";
import type { Last, Shelf } from "./shelf.ts";

/** How many drawings a look can have. */
const MOST_DRAWINGS = 64;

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

/** All colors of one side of `theme`, with those that Glint works out. */
export const seenOf = (theme: Theme, isDark: boolean): Promise<Seen> =>
    // No color comes from a drawing, and those are large.
    looks.colors(withStyle(theme, { drawings: undefined, stickers: undefined }), isDark);

/** The same of both sides. */
export async function sidesOf(theme: Theme): Promise<Sides> {
    const [light, dark] = await Promise.all([seenOf(theme, false), seenOf(theme, true)]);
    return { light: ruled(theme, false, light), dark: ruled(theme, true, dark) };
}

/** How much of the text's color a line has that the look names no color for, by its option "lines". */
const LINES: Readonly<Record<string, number>> = { none: 0, clear: 0.24, bold: 0.88 };

/** `seen` with such a line as it looks: Glint says its color in full, and draws it so faint that little of it is seen. */
function ruled(theme: Theme, isDark: boolean, seen: Seen): Seen {
    if (paletteOf(theme, isDark).line) return seen;
    return { ...seen, line: mixed(seen.sheet, seen.text, LINES[styleOf(theme).lines] ?? 0.09) };
}

/** What the kind of a change begins with that was made with Glint's own options, or anywhere else in Glint. */
const OWN = "own";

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
    /** The side that Windows has, as long as Glint goes with it. */
    #windows?: boolean;
    #history: History;
    readonly #shelf: Shelf;
    /** Tells the person something in a corner of the window. */
    readonly #tells: (text: string) => void;
    /** What changes the look now. What comes meanwhile waits for it: the person and an agent can both do so. */
    #last: Promise<unknown> = Promise.resolve();

    private constructor(
        theme: Theme,
        isDark: boolean,
        sides: Sides,
        shelf: Shelf,
        tells: (text: string) => void,
        last?: Last,
    ) {
        this.#tells = tells;
        this.#told = theme;
        this.#windows = theme.mode === "system" ? isDark : undefined;
        // Glint knows what a look is called, and who made it, only as long as it is a theme just as it is.
        const { name, author, about, tags } = theme.name || !last?.isOn ? theme : hereIn(last.history).theme;
        this.theme = { ...forBoth(theme), name, author, about, tags };
        this.isDark = isDark;
        this.sides = sides;
        this.#shelf = shelf;
        const now = this.#moment(say("As it was"));
        if (!last) this.#history = begun(now);
        else
            this.#history = last.isOn ? withHere(last.history, { theme: this.theme, isDark }) : anew(last.history, now);
    }

    /** Begins with the look that there is. If it is still the one of the last time, that goes on. */
    static async begin(shelf: Shelf, tells: (text: string) => void): Promise<Work> {
        const { theme, isDark } = await looks.now();
        const [sides, last] = await Promise.all([sidesOf(theme), shelf.last(theme)]);
        return new Work(theme, isDark, sides, shelf, tells, last);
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
    change(label: string, make: (theme: Theme) => Theme, how: How = {}): Promise<void> {
        return this.#next(() => this.#change(label, make, how));
    }

    async #change(label: string, make: (theme: Theme) => Theme, { isDark, joins }: How): Promise<void> {
        if (!joins || joins !== hereIn(this.history).joins) await this.#catchUp();
        const theme = make(this.theme);
        if (Object.keys(styleOf(theme).drawings ?? {}).length > MOST_DRAWINGS) {
            // Glint would leave out the last ones by their names. It is no error: that would come again with each press.
            return this.#tells(say("There is no room for more drawings"));
        }
        const side = isDark ?? (theme.mode === "dark" || (theme.mode !== "light" && this.isDark));
        // One that says nothing of what is behind the window leaves that as it is, and "Undo" brings it back.
        await this.#wear({ ...forBoth(theme), backdrop: theme.backdrop ?? this.theme.backdrop }, side);
        this.#steps(label, joins);
    }

    /** Has the look be called so from now on. It is still the same one for the pages, with all that they know of it. */
    call(words: Pick<Theme, "name" | "author" | "about" | "tags">): void {
        Object.assign(this.theme, words);
        this.history = withHere(this.history, { theme: this.theme });
    }

    /** Shows the light or the dark side. */
    turn(isDark: boolean): Promise<void> {
        return this.#next(async () => {
            await this.#catchUp();
            await this.#wear(this.theme, isDark);
            this.history = withHere(this.history, { isDark });
            this.turns += 1;
        });
    }

    goBack(): Promise<void> {
        return this.#next(async () => {
            await this.#catchUp();
            await this.#goTo(before(this.history)?.id);
        });
    }

    goOn(): Promise<void> {
        return this.#next(async () => {
            await this.#catchUp();
            await this.#goTo(after(this.history)?.id);
        });
    }

    /** Brings back the look of the moment with this `id`. */
    goTo(id: number | undefined): Promise<void> {
        return this.#next(() => this.#goTo(id));
    }

    async #goTo(id: number | undefined): Promise<void> {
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
    catchUp(): Promise<void> {
        return this.#next(() => this.#catchUp());
    }

    /** Has `does` wait for what goes on with the look. */
    #next(does: () => Promise<void>): Promise<void> {
        const run = this.#last.then(does, does);
        this.#last = run.catch(() => {});
        return run;
    }

    async #catchUp(): Promise<void> {
        const { theme, isDark } = await looks.now();
        const parts = isSame(theme, this.#told) ? [] : differs(forBoth(this.#told), forBoth(theme));
        // Whoever stops it here finds all as it was.
        const sides = parts.length > 0 ? await sidesOf(theme) : this.sides;
        if (theme.mode === "system") this.#windows = isDark;
        // The side that a theme brings is no choice of the person's.
        else if (!theme.name && theme.mode !== this.#told.mode) this.#windows = undefined;
        this.#told = theme;
        const isTurned = isDark !== this.isDark;
        if (!isTurned && parts.length === 0) return;
        this.isDark = isDark;
        this.turns += 1;
        // The other side alone is no step. With another look, it is the side of that one.
        if (parts.length === 0) {
            this.history = withHere(this.history, { isDark });
            return;
        }
        const { name, author, about, tags } = theme.name ? theme : this.theme;
        this.theme = { ...forBoth(theme), name, author, about, tags };
        this.sides = sides;
        const label = theme.name || (parts.length > 1 ? say("Several changes") : nameOfPart(parts[0]));
        this.#steps(label, `${OWN} ${parts.join(" ")}`);
    }

    /** Takes the look that there is into the history. What changes nothing is no step. */
    #steps(label: string, joins?: string): void {
        const [here, moment] = [hereIn(this.history), this.#moment(label, joins)];
        const isAlike = isSame(here.theme, this.theme) && here.isDark === this.isDark;
        // A change that was stopped halfway was taken in as if somebody else had made it. Now it is known what it is.
        if (isAlike && (here.joins?.startsWith(OWN) || (joins && joins === here.joins))) {
            this.history = withHere(this.history, moment);
        } else if (!isAlike || here.theme.name !== this.theme.name) {
            this.history = added(this.history, moment);
        }
    }

    async #wear(theme: Theme, isDark: boolean): Promise<void> {
        // A Glint that went with Windows goes with it again on the side that Windows has.
        const follows = isDark === this.#windows;
        const worn: Theme = follows ? { ...theme, mode: "system" } : theme;
        // All at once: Glint does one after another, and draws the window only then.
        const wears = looks.wear(worn, follows || isDark === this.isDark ? {} : { isDark });
        const [now, sides] = await Promise.all([looks.now(), sidesOf(theme), wears]);
        this.#told = now.theme;
        this.theme = theme;
        this.isDark = now.isDark;
        this.sides = sides;
        if (!follows || now.isDark === isDark) return;
        // Windows has turned meanwhile.
        this.#windows = now.isDark;
        await this.#wear(theme, isDark);
    }

    #keep(): void {
        this.#shelf.keep(this.#history, () => this.#told);
    }

    #moment(label: string, joins?: string): Change {
        return { theme: this.theme, isDark: this.isDark, label, at: Date.now(), joins };
    }
}
