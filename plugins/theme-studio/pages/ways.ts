// Six ways to have one part of the look, as small windows. Each differs from the look that is on only in that part, and a
// press puts it on.

import { type Content, looks, type Seen as Picture, ui } from "glint";
import { dice, newSeed } from "../making/chance.ts";
import { OPTIONS } from "../making/options.ts";
import { isSame, type Theme, withColors, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import { calm } from "./background/calm.ts";
import type { Ready, Side, Studio } from "./studio.ts";

const MANY = 6;

/** What a theme says beside its style. */
const BESIDE = ["font", "headFont", "codeFont", "textWeight", "stripes"];

/** What is said for some options of a theme. One that is `undefined` is as Glint comes, and of a list one is thrown. */
export type Says = Readonly<Record<string, unknown>>;

/** One way to have a part: what it is called, and what it says for the options of that part. */
export interface Way {
    readonly label: string;
    readonly says: Says;
}

/** The ways that there are for one part of the look. */
export interface Kind {
    /** What the list of them is called on its page. */
    readonly id: string;
    /** The options of the part. What a way doesn't speak of is as Glint comes, so that nothing is left of another. */
    readonly of: readonly string[];
    /** All of them, by their names. Six that stand after one another are seen together. */
    readonly ways: Readonly<Record<string, Says>>;
    /** What is seen of a look that has one of them. */
    picture(look: Theme, isDark: boolean): Picture | Promise<Picture>;
    /** What stands under its name. */
    detail?(look: Theme): string;
}

/**
 * `theme` with these keys, which can be beside its style or in it. One that is `undefined` is as Glint comes. What only
 * the light or only the dark has for them goes, as it would hide them.
 */
export function withKeys(theme: Theme, keys: Says): Theme {
    const those = (are: (key: string) => boolean) => Object.fromEntries(all.filter(([key]) => are(key)));
    const all = Object.entries(keys);
    const beside = those((key) => BESIDE.includes(key));
    const style = those((key) => !BESIDE.includes(key));
    const ofSides = Object.keys(style).filter((key) => OPTIONS[key]?.hasSides);
    const none = Object.fromEntries(ofSides.map((key) => [key, undefined]));
    const styled = [false, true].reduce((theme, isDark) => withColors(theme, isDark, none), withStyle(theme, style));
    const said = Object.entries({ ...styled, ...beside }).filter(([, value]) => value !== undefined);
    return Object.fromEntries(said) as unknown as Theme;
}

/** A way as it is shown: with the look that it makes of the one that is on. */
interface Shown {
    readonly way: Way;
    readonly look: Theme;
    readonly isDark: boolean;
    readonly picture: Picture;
}

/** Six ways of a `kind`, and a button for six others. */
export function ways({ work, given }: Studio, { id, of, ways, picture, detail }: Kind): Ready {
    const throws = dice(newSeed());
    const all = Object.entries(ways);
    const none = Object.fromEntries(of.map((key) => [key, undefined]));
    const thrown = (says: Says): Says =>
        Object.fromEntries(
            Object.entries(says).map(([key, value]) => {
                const one = Array.isArray(value) ? throws.one(value) : value;
                // What is as Glint comes isn't said, as Glint doesn't say it either.
                return [key, one === OPTIONS[key]?.usual ? undefined : one];
            }),
        );

    let first = throws.whole(0, Math.ceil(all.length / MANY) - 1) * MANY;
    let six = dealt();
    let shown: readonly Shown[] = [];

    function dealt(): readonly Way[] {
        return all.slice(first, first + MANY).map(([label, says]) => ({ label, says: { ...none, ...thrown(says) } }));
    }

    /** Has the pictures be of the look that is on now. One that would be the same as before stays. */
    async function draw(): Promise<void> {
        const { theme, isDark } = work;
        const made = six.map(async (way): Promise<Shown> => {
            const look = withKeys(theme, way.says);
            const before = shown.find((one) => one.way === way);
            if (before?.isDark === isDark && isSame(before.look, look)) return before;
            return { way, look, isDark, picture: await picture(look, isDark) };
        });
        shown = await Promise.all(made);
    }

    async function put({ label, says }: Way): Promise<void> {
        await work.change(say(label), (theme) => withKeys(theme, says));
        await draw();
    }

    async function others(): Promise<void> {
        first = first + MANY < all.length ? first + MANY : 0;
        six = dealt();
        await draw();
    }

    return {
        opens: calm(given, draw),
        blocks: () => [
            ui.tiles(shown, {
                id,
                size: "medium",
                pick: "one",
                picked: shown.filter(({ look }) => isSame(look, work.theme)),
                picture: ({ picture }) => picture,
                title: ({ way }) => say(way.label),
                detail: detail && (({ look }) => detail(look)),
                change: ([one]) => one && put(one.way),
            }),
            all.length > MANY && ui.button(say("Six others"), others, { icon: "dices" }),
        ],
    };
}

/** A tab within a page. */
export interface Within {
    readonly id: string;
    label(): string;
    readonly side: Side;
}

/** One with the ways of a part, and under them what Glint itself has for it. */
export interface Shelf {
    readonly kind: Kind;
    label(): string;
    /** What stands between the two, if there is something to say. */
    below?(studio: Studio): Content;
    readonly sections: readonly Parameters<typeof looks.section>[0][];
}

/** What the tab of a shelf shows. */
function sideOf(studio: Studio, { kind, below, sections }: Shelf): Side {
    const six = ways(studio, kind);
    return {
        opens: six.opens,
        blocks: () => [six.blocks(), below?.(studio), sections.map((section) => looks.section(section))],
    };
}

/** A page with a tab for each of `shelves`, and `others` after those. */
export function shelved(studio: Studio, shelves: readonly Shelf[], ...others: readonly Within[]): Side {
    const first = shelves.map((shelf) => ({ id: shelf.kind.id, label: shelf.label, side: sideOf(studio, shelf) }));
    const all: readonly Within[] = [...first, ...others];
    let [open] = all;

    async function go(id: string): Promise<void> {
        open = all.find((one) => one.id === id) ?? open;
        await open.side.opens?.();
    }

    return {
        opens: () => go(open.id),
        shows: go,
        blocks: (): Content => [
            ui.tabs(
                open.id,
                all.map(({ id, label }) => ({ value: id, label: label() })),
                go,
            ),
            open.side.blocks(),
        ],
    };
}
