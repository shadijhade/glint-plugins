// What an agent wants to have otherwise about a theme, taken apart: what can be done, and what Glint would refuse, with
// the nearest that it takes.

import { OPTIONS } from "../options.ts";
import { sideOf, styleOf, type Theme, withColors, withStyle } from "../theme.ts";
import { checked } from "./drawing.ts";
import { isName, namedBy, NAMES } from "./names.ts";
import { MOST_STICKERS, stickerIn } from "./stickers.ts";
import { BESIDE, COLORS, nearest, OF_SIDES, type Read, read, readFill } from "./values.ts";

/** What becomes of what an agent wants. */
export interface Taken {
    /** Gives a theme with all that can be done of it. */
    readonly into: (theme: Theme) => Theme;
    /** What that is, by the names of the options: "dark.window". */
    readonly done: readonly string[];
    /** What can't be done, and why. */
    readonly refused: readonly string[];
    /** What is a little otherwise than it was said. */
    readonly notes: readonly string[];
}

export const NAMED =
    "a drawing's name has small letters, digits and -, begins with a letter, and is 40 long at the most";

/** What to say of a drawing with which nothing is wrong here, and which Glint can't draw all the same. */
export const UNDRAWN =
    "Glint can't draw it, or there is nothing in it that one could see. Make it of plain shapes, and of fewer. What is " +
    'to be there on one side alone has "-light" or "-dark" behind its name, and null for the name without that';

/** What isn't changed here, and who does it. */
const ELSEWHERE: Readonly<Record<string, string>> = {
    name: "give the theme its name with `finish`",
    about: "say that with `finish`",
    tags: "say them with `finish`",
    author: "only the person says who made it",
    mode: "the person decides that when they save it. For what they see now there is `show`",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/** `theme` with a drawing, or without it. */
export function withDrawing(theme: Theme, name: string, svg: string | undefined): Theme {
    const { [name]: _, ...others } = styleOf(theme).drawings ?? {};
    const drawings = svg === undefined ? others : { ...others, [name]: svg };
    return withStyle(theme, { drawings: Object.keys(drawings).length > 0 ? drawings : undefined });
}

/** What to say of an option that there isn't, or not there. */
function unknown(key: string, side?: string): string {
    if (!side && COLORS.includes(key)) {
        return `${key}: a color belongs to a side, { "light": { "${key}": … }, "dark": { "${key}": … } }`;
    }
    if (side && (key in OPTIONS || key in BESIDE)) {
        return `${side}.${key}: that is the same on both sides, so it stands beside "${side}" and not in it`;
    }
    const all = side
        ? [...COLORS, ...OF_SIDES]
        : [...Object.keys(OPTIONS), ...Object.keys(BESIDE), "stickers", "drawings"];
    const near = nearest(key, all);
    const instead = NAMES.includes(namedBy(key).base)
        ? ". Make that with `draw`"
        : near
          ? `. The nearest is "${near}"`
          : "";
    return `${side ? `${side}.` : ""}${key}: Glint has no such ${side ? "color" : "option"}${instead}`;
}

/**
 * The new drawings in `changes`, as far as there is nothing wrong with them, to be read by Glint before they are taken.
 */
export function drawingsIn({ style, drawings }: Record<string, unknown>): Record<string, string> {
    const all = (isRecord(style) ? style.drawings : undefined) ?? drawings;
    if (!isRecord(all)) return {};
    const read = Object.entries(all).map(([name, given]) => [name, checked(String(given))] as const);
    return Object.fromEntries(
        read.filter(([name, { wrong }]) => isName(name) && wrong.length === 0).map(([name, { svg }]) => [name, svg]),
    );
}

class Taking implements Taken {
    readonly done: string[] = [];
    readonly refused: string[] = [];
    readonly notes: string[] = [];
    readonly #makes: ((theme: Theme) => Theme)[] = [];
    readonly #theme: Theme;
    /** The names of the drawings that there are then. Stickers and signs can have those. */
    readonly #drawings: Set<string>;
    /** The new drawings as Glint has them once it has read them. */
    readonly #read: Readonly<Record<string, string>>;

    constructor(changes: Record<string, unknown>, theme: Theme, read: Readonly<Record<string, string>>) {
        this.#theme = theme;
        this.#read = read;
        this.#drawings = new Set(Object.keys(styleOf(theme).drawings ?? {}));
        const { style, ...beside } = changes;
        // A theme's file has most of it under `style`. Nobody has to think of that here.
        const { drawings, ...others } = isRecord(style) ? { ...beside, ...style } : beside;
        // What names a drawing comes after it.
        if (drawings !== undefined) this.#takeDrawings(drawings);
        for (const [key, value] of Object.entries(others)) {
            if (value !== undefined && key !== "glint" && key !== "version") this.#take(key, value);
        }
    }

    readonly into = (theme: Theme): Theme => this.#makes.reduce((theme, make) => make(theme), theme);

    #does(what: string, make: (theme: Theme) => Theme): void {
        this.done.push(what);
        this.#makes.push(make);
    }

    #take(key: string, value: unknown): void {
        if (ELSEWHERE[key]) this.refused.push(`${key}: ${ELSEWHERE[key]}`);
        else if (key === "light" || key === "dark") this.#takeSide(key, value);
        else if (key === "stickers") this.#takeStickers(value);
        else if (key in BESIDE)
            this.#says(key, value, this.#option(key), (theme, value) => ({ ...theme, [key]: value }));
        // The head and the sidebar have a color, and are an option too.
        else if (key in OPTIONS && !(COLORS.includes(key) && String(value).startsWith("#"))) {
            const { usual } = OPTIONS[key];
            // A theme says only what isn't as Glint comes.
            const said = (value: unknown) => ({ [key]: value === usual ? undefined : value });
            this.#says(key, value, this.#option(key), (theme, value) => withStyle(theme, said(value)));
        } else this.refused.push(unknown(key));
    }

    #option(key: string): (value: unknown) => Read {
        return (value) => read(key, value, this.#names());
    }

    /** What a sticker or a sign can call the drawings: one for the dark alone also by its name without the side. */
    #names(): string[] {
        return [...new Set([...this.#drawings].flatMap((name) => [name, namedBy(name).base]))];
    }

    /** Has a `value` be read, and does what `put` makes of a theme with it if it is something. */
    #says(at: string, value: unknown, reads: (value: unknown) => Read, put: (theme: Theme, value: unknown) => Theme) {
        if (value === null) return this.#does(at, (theme) => put(theme, undefined));
        const one = reads(value);
        if ("why" in one) return void this.refused.push(`${at}: ${one.why}`);
        if (one.note) this.notes.push(`${at}: ${one.note}`);
        this.#does(at, (theme) => put(theme, one.value));
    }

    #takeSide(side: "light" | "dark", value: unknown): void {
        const isDark = side === "dark";
        if (value === null) {
            const none = Object.fromEntries(Object.keys(sideOf(this.#theme, isDark)).map((key) => [key, undefined]));
            return this.#does(side, (theme) => withColors(theme, isDark, none));
        }
        if (!isRecord(value)) {
            this.refused.push(`${side}: write { "window": "#1b2430", "accent": "#f6a878" }`);
            return;
        }
        for (const [key, color] of Object.entries(value)) {
            const at = `${side}.${key}`;
            const put = (theme: Theme, value: unknown) =>
                withColors(theme, isDark, { [key]: value as string | undefined });
            if (COLORS.includes(key)) this.#says(at, color, (value) => readFill(key, value), put);
            else if (OF_SIDES.includes(key)) this.#says(at, color, this.#option(key), put);
            else this.refused.push(unknown(key, side));
        }
    }

    #takeStickers(value: unknown): void {
        if (value === null) return this.#does("stickers", (theme) => withStyle(theme, { stickers: undefined }));
        if (!Array.isArray(value)) {
            this.refused.push('stickers: write a list, [{ "draw": "own:moon", "at": "top-end" }]');
            return;
        }
        const all = value.map((one) => stickerIn(isRecord(one) ? one : {}, this.#names()));
        const wrong = all.flatMap(({ refused }, at) => refused.map((why) => `stickers[${at}].${why}`));
        // The list takes the place of all that there are, so one of which something is missing isn't taken at all.
        if (wrong.length > 0) return void this.refused.push(...wrong);
        const stickers = all.slice(0, MOST_STICKERS).flatMap(({ sticker }) => sticker ?? []);
        if (all.length > MOST_STICKERS)
            this.notes.push(`stickers: there can be ${MOST_STICKERS}, and the rest is gone`);
        this.#does("stickers", (theme) => {
            return withStyle(theme, { stickers: stickers.length > 0 ? stickers : undefined });
        });
    }

    #takeDrawings(value: unknown): void {
        if (value === null) {
            this.#drawings.clear();
            return this.#does("drawings", (theme) => withStyle(theme, { drawings: undefined }));
        }
        if (!isRecord(value)) {
            this.refused.push('drawings: write { "moon": "<svg …>" }, or null for one that is to go');
            return;
        }
        for (const [name, given] of Object.entries(value)) {
            const why = this.#wrongIn(name, given);
            this.refused.push(...why.map((why) => `drawings.${name}: ${why}`));
            if (why.length > 0) continue;
            const svg = given === null ? undefined : this.#read[name];
            if (svg) this.#drawings.add(name);
            else this.#drawings.delete(name);
            this.#does(`drawings.${name}`, (theme) => withDrawing(theme, name, svg));
        }
    }

    /** What is wrong with a drawing, which can be `null` for one that is to go. */
    #wrongIn(name: string, given: unknown): readonly string[] {
        if (!isName(name)) return [NAMED];
        if (given === null) return [];
        const { wrong } = checked(String(given));
        return wrong.length > 0 || this.#read[name] ? wrong : [UNDRAWN];
    }
}

/** Takes `changes` apart, which are for `theme`, with their drawings as Glint has `read` them. */
export const taken = (
    changes: Record<string, unknown>,
    theme: Theme,
    read: Readonly<Record<string, string>> = {},
): Taken => new Taking(changes, theme, read);
