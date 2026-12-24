// What becomes of a look's own colors when the five on the wheel are moved. Five colors can't say all that a look is: it can
// have a black bar, a yellow sheet, or signs that are all green. So each of its colors goes along with the one of the five
// that it is like, by as much as that is moved, and what is like none of them stays as it is.

import {
    colorOf,
    colorsOf,
    contrast,
    distance,
    fillOf,
    type Lch,
    lchOf,
    light,
    textOf,
    wayRound,
} from "../../making/color.ts";
import { underFiles, wholeOf } from "../../making/modes.ts";
import { paletteFrom, roomFor, type Wish } from "../../making/palette.ts";
import { type Palette, paletteOf, type Seen, SIGNS, type Theme } from "../../making/theme.ts";

/** Five colors on the wheel, and what is wished for beside them. */
export interface Five {
    readonly five: readonly Lch[];
    readonly wish: Wish;
}

/** The colors that a look has of its own, and the five that come the nearest to them. */
export interface Own extends Five {
    /** Those that it names. */
    readonly named: Palette;
    /** All of them, and what the five alone would make. */
    readonly seen: Seen;
    readonly made: Seen;
    /** Which of the five the two ends of each go along with, if any. */
    readonly leaders: Readonly<Record<string, readonly (number | undefined)[]>>;
    readonly inks: readonly Ink[];
}

/** A color that can be read on some grounds, and how well it is to be read on them. */
interface Ink {
    readonly key: string;
    readonly on: readonly string[];
    readonly least: number;
}

/** Which of the five the two ends of a color are of by themselves. What isn't here is a ground, and of the first. */
const MADE_OF: Readonly<Record<string, readonly [from: number, to: number]>> = {
    accent: [1, 1],
    selection: [1, 1],
    folder: [2, 2],
    glow: [4, 3],
    patternColor: [3, 3],
    weatherColor: [4, 4],
};
const [GROUND, ACCENT, THIRD] = [0, 1, 4];

/** The colors of words, and what those can be on. All else that is read is on what the files lie on, and beside them. */
const WORDS: readonly string[] = ["text", "quiet"];
const GROUNDS = ["sheet", "panel", "window", "title", "sidebar", "head", "toolbar", "preview", "card"];
const BESIDE = ["sidebar", "preview", "panel"];

/**
 * How well something has to be read. It is meant to be read where it can be read at least so well, and doesn't have to be
 * read better than so. A sign is seen as badly as Glint's own yellow on white, and no worse.
 */
const INKS: Readonly<Record<string, readonly [least: number, most: number]>> = {
    text: [4.5, 4.5],
    quiet: [4.5, 4.5],
    accent: [3, 3],
    folder: [1.5, 1.5],
    ...Object.fromEntries(SIGNS.map((name) => [name, [1.9, 2.2]])),
};

/** What Glint has of its own or works out others from. It is named once it has changed, though the look doesn't name it. */
const ROOTS: readonly string[] = ["window", "sheet", "accent", "folder", ...SIGNS];

/** Weaker than this, a color goes along with what it is made of, and weaker than that it has no place on the wheel. */
const PALE = 0.02;
const GRAY = 0.004;

/** How far on the wheel a color can be from one of the five to go along with it, and from the one that it is made of. */
const LIKE = 28;
const RELATED = 60;

/** From this distance on, a sidebar has a color of its own. */
const APART = 0.05;

/** A color that is as near as this to one of the five is that color. */
const SAME = 0.1;

/** In steps of so much lightness, a color is looked for that can be read. */
const STEP = 0.04;

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

const endOf = (fill: string, end: number): string => colorsOf(fill)[end] ?? colorsOf(fill)[0];

/** The colors that `theme` has of its own on this side, once it is known which five come the nearest to them. */
export function ownOf(theme: Theme, { five, wish }: Five): Own {
    const named = paletteOf(theme, wish.isDark);
    const [seen, made] = [wholeOf(named, wish.isDark), madeBy({ five, wish })];
    const hasSidebar = distance(endOf(seen.sidebar, 0), endOf(seen.window, 0)) > APART;
    const signs = SIGNS.flatMap((name) => (named[name] ? [lchOf(named[name])] : []));
    // On an old terminal all signs are of one color. Elsewhere a red one stays red.
    const areOne = signs.length > 3 && signs.every(({ h }) => Math.abs(wayRound(signs[0].h, h)) < LIKE);
    const leaders = Object.entries(seen).map(([key, fill]) => {
        const isSign = (SIGNS as readonly string[]).includes(key);
        const of = isSign ? [ACCENT, ACCENT] : key === "sidebar" && hasSidebar ? [THIRD, THIRD] : MADE_OF[key];
        const ends = (of ?? [GROUND, GROUND]).map((of, end) => {
            const ground = lchOf(endOf(made[key], end));
            const all = ground.c < GRAY ? five : five.with(GROUND, ground);
            return isSign && !areOne ? undefined : leaderOf(lchOf(endOf(fill, end)), of, all);
        });
        // A part of one color stays that, but for a light that goes to the second color.
        const isPlain = colorsOf(fill).length === 1 && of?.[0] === of?.[1];
        return [key, isPlain ? [ends[0], ends[0]] : ends];
    });
    return {
        five,
        wish,
        named,
        seen,
        made,
        leaders: Object.fromEntries(leaders),
        inks: inksOf(seen, underFiles(theme)),
    };
}

/** What can be read in a look that is `seen` so, where the files lie on these grounds. */
function inksOf(seen: Seen, files: readonly string[]): Ink[] {
    return Object.entries(INKS).map(([key, [least, most]]) => {
        const grounds = WORDS.includes(key) ? GROUNDS : [...files, ...BESIDE, ...(key === "accent" ? ["sheet"] : [])];
        const reads = grounds.map((on) => ({ on, how: worst(seen[key], seen[on]) })).filter(({ how }) => how >= least);
        return { key, on: reads.map(({ on }) => on), least: Math.min(most, ...reads.map(({ how }) => how)) };
    });
}

/** What the five make, but for the blocks that are only there where all is bold: a look has them of its own or not at all. */
function madeBy({ five, wish }: Five): Seen {
    const { sidebar: _sidebar, head: _head, ...colors } = paletteFrom(five, wish);
    return wholeOf(colors, wish.isDark);
}

/** Which one of the `five` this `color` goes along with, or none. By itself it is made of the one at `of`. */
function leaderOf(color: Lch, of: number, five: readonly Lch[]): number | undefined {
    // White snow has no color that could go along with one.
    if (color.c < GRAY && of === THIRD && five[of].c >= GRAY) return undefined;
    if (color.c < PALE) return of;
    const ways = five.map(({ c, h }, at) => {
        const way = Math.abs(wayRound(h, color.h));
        if (at === of) return way < RELATED ? way - RELATED : Infinity;
        return c > PALE && way < LIKE ? way : Infinity;
    });
    const least = Math.min(...ways);
    return least === Infinity ? undefined : ways.indexOf(least);
}

/**
 * The look's own colors where the five and the wish are as `now` has them. What could be read can still be read, and where
 * nothing has changed they are the same.
 */
export function carried(own: Own, now: Five): Palette {
    const made = madeBy(now);
    const all: Seen = {};
    for (const [key, fill] of Object.entries(own.seen)) {
        const [from, to] = own.leaders[key].map((leader, end) => {
            const color = endOf(fill, end);
            if (leader === undefined) return color;
            if (leader !== GROUND) return along(color, own.five[leader], now.five[leader], leader === THIRD);
            return along(color, lchOf(endOf(own.made[key], end)), lchOf(endOf(made[key], end)), true);
        });
        all[key] = textOf({ from, to, at: fillOf(fill).at ?? fillOf(made[key]).at });
    }
    // A ground gives way to the words on it. All else that is on it gives way to the ground.
    const [words, ...others] = own.inks;
    for (const ground of words.on) all[ground] = readOn(all[ground], [all.text], words.least);
    for (const { key, on, least } of others) {
        const grounds = on.flatMap((ground) => colorsOf(all[ground]));
        all[key] = readOn(all[key], grounds, least);
    }
    const isNamed = (key: string) =>
        own.named[key] ||
        (ROOTS.includes(key) && all[key] !== own.seen[key]) ||
        (key === "sheet" && all.window !== own.seen.window);
    return Object.fromEntries(Object.entries(all).filter(([key]) => isNamed(key)));
}

/**
 * `color` moved as another was moved, from `was` to `is`: turned by as much on the wheel, and as much stronger or paler. One
 * that is only of the same kind doesn't get as much lighter or darker.
 */
function along(color: string, was: Lch, is: Lch, isGround = false): string {
    if (was.l === is.l && was.c === is.c && was.h === is.h) return color;
    const own = lchOf(color);
    const [hasPlace, part] = [was.c >= GRAY, distance(color, colorOf(was)) < SAME ? 1 : 0.3];
    const less = hasPlace ? Math.min(1, is.c / was.c) : 1;
    const more = Math.max(0, is.c - was.c) * (hasPlace ? Math.min(1, own.c / was.c) : 1);
    const turn = hasPlace && is.c >= GRAY ? wayRound(was.h, is.h) : 0;
    const [from, to] = [own.h + turn, is.h].map((h) => (h * Math.PI) / 180);
    const a = own.c * less * Math.cos(from) + more * Math.cos(to);
    const b = own.c * less * Math.sin(from) + more * Math.sin(to);
    const moved = {
        l: clamp(own.l + (is.l - was.l) * part),
        c: Math.hypot(a, b),
        h: (Math.atan2(b, a) * 180) / Math.PI,
    };
    return colorOf(isGround ? { ...moved, l: roomFor(moved) } : moved);
}

/** `fill` with each of its colors as {@link readable} has it. */
function readOn(fill: string, others: readonly string[], least: number): string {
    const { from, to, at } = fillOf(fill);
    return textOf({ from: readable(from, others, least), to: to && readable(to, others, least), at });
}

/**
 * The color nearest to `color` that can be told from all `others` so well, also where some are light and some dark. Where
 * there is none, it is the best there is.
 */
function readable(color: string, others: readonly string[], least: number): string {
    const lights = others.map(light);
    const readAs = (color: string) => {
        const own = light(color);
        return Math.min(...lights.map((other) => (Math.max(own, other) + 0.05) / (Math.min(own, other) + 0.05)));
    };
    if (readAs(color) >= least) return color;
    const { l, c, h } = lchOf(color);
    const reads = (l: number) => readAs(colorOf({ l, c, h }));
    const steps = Array.from({ length: Math.round(1 / STEP) }, (_, step) => (step + 1) * STEP);
    const near = steps.flatMap((far) => [l - far, l + far]).filter((l) => l >= 0 && l <= 1);
    const first = near.find((l) => reads(l) >= least);
    if (first === undefined) return colorOf({ l: near.reduce((best, l) => (reads(l) > reads(best) ? l : best)), c, h });
    let [far, before] = [first, first + (first < l ? STEP : -STEP)];
    for (let halved = 0; halved < 5; halved += 1) {
        const half = (far + before) / 2;
        if (reads(half) >= least) far = half;
        else before = half;
    }
    return colorOf({ l: far, c, h });
}

const worst = (one: string, other: string): number =>
    Math.min(...colorsOf(one).flatMap((color) => colorsOf(other).map((ground) => contrast(color, ground))));
