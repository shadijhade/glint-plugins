// The kinds of windows that a house can have. Each shows the arms in its own way, so that six coats of arms have six
// windows, and not one window with six shields.

import { changed, textOf } from "../color.ts";
import type { Palette } from "../theme.ts";
import { rulesOf, sceneOf, stripOf, strewnOf } from "./behind.ts";
import type { Arms } from "./blazon.ts";
import { deep, type Livery } from "./colors.ts";
import { boxOf } from "./draw.ts";

/** What a window has beside the colors of its house. */
export interface Manner {
    /** Whether the window has the full color of the house round its files, by day too. */
    readonly isDeep?: boolean;
    readonly style: Readonly<Record<string, unknown>>;
    readonly day?: Palette;
    readonly night?: Palette;
    readonly drawings?: Readonly<Record<string, string>>;
    readonly stickers: readonly Readonly<Record<string, unknown>>[];
}

/**
 * The shield at the end of a head, so far from its side and with its `middle` so far down. It is at most so `wide` and
 * `high`: a long name takes three fifths of a head, which is only 300 wide in a small window, and is to be clear of it.
 */
function shieldIn(arms: Arms, [wide, high]: readonly [number, number], x: number, middle: number) {
    const own = boxOf(arms);
    const size = Math.round(Math.min(high, (wide * own.high) / own.wide));
    return { draw: "own:shield", on: "head", at: "top-end", x, y: Math.round(middle - size / 2), size };
}

/** The shield on a head that is huge. */
const onHuge = (arms: Arms) => shieldIn(arms, [84, 94], 16, 54);

/** The shield on a head as on a poster. */
const onPoster = (arms: Arms) => shieldIn(arms, [99, 118], 16, 69);

/** A ground that gets a little darker toward the shield. */
const toward = (color: string): string =>
    textOf({ from: color, to: changed(color, ({ l }) => ({ l: l * 0.86 })), at: 90 });

/** The full color of a house on a dark window. A black one is lighter there than on its shield. */
const byNight = ({ colour, isBlack }: Livery): string =>
    isBlack ? changed(colour, () => ({ l: 0.31 })) : deep(colour, 0.4);

/** The head is a banner in the color of the house, strewn with the charge. */
const banner = (arms: Arms, livery: Livery): Manner => ({
    style: {
        sheet: "joined",
        tabs: "sidebar",
        head: "poster",
        headCover: "block",
        corners: "slight",
        lines: "soft",
        rows: "plain",
        pattern: "none",
    },
    day: { head: toward(livery.colour) },
    night: { head: toward(byNight(livery)) },
    drawings: { strip: stripOf(arms) },
    stickers: [
        { draw: "own:strip", on: "head", at: "top-end", x: 0, y: 0, size: 140, strength: 26, color: livery.metal },
        onPoster(arms),
    ],
});

/** The window is a hall in the color of the house, strewn with the charge. The files lie on a sheet of paper in it. */
const hall = (arms: Arms, { metal }: Livery): Manner => ({
    isDeep: true,
    style: {
        sheet: "card",
        seeThrough: 0,
        head: "huge",
        corners: "soft",
        lines: "none",
        depth: "soft",
        icons: "flat",
        pattern: "own",
        patternStrength: 32,
    },
    day: { patternColor: metal },
    night: { patternColor: metal },
    drawings: { pattern: strewnOf(arms) },
    stickers: [onHuge(arms)],
});

/** A charter: the name between two shields that face each other, with two lines under it as in a newspaper. */
function charter(arms: Arms): Manner {
    const right = shieldIn(arms, [58, 76], 11, 68);
    return {
        style: {
            sheet: "joined",
            head: "poster",
            headAlign: "center",
            headCase: "upper",
            headCover: "scene",
            corners: "square",
            lines: "clear",
            rows: "ruled",
            marks: "line",
            address: "line",
            icons: "line",
            film: "grain",
        },
        drawings: { head: rulesOf() },
        stickers: [right, { ...right, at: "top-start", flip: true }],
    };
}

/** The field of the shield is as large as the window, and the files lie right on it. */
const field = (arms: Arms): Manner => ({
    style: {
        sheet: "open",
        seeThrough: 100,
        head: "poster",
        corners: "round",
        lines: "none",
        address: "pill",
        scene: "own",
        sceneStrength: 100,
    },
    drawings: { scene: sceneOf(arms) },
    stickers: [onPoster(arms)],
});

/** Folders of paper, whose head is a card with the arms on it. */
const ledger = (arms: Arms, livery: Livery): Manner => ({
    style: {
        sheet: "joined",
        tabs: "folder",
        seeThrough: 0,
        head: "huge",
        headCover: "card",
        barShape: "strip",
        corners: "slight",
        lines: "clear",
        pattern: "own",
        patternStrength: 30,
    },
    day: { head: livery.colour, toolbar: livery.colour, patternColor: livery.colour },
    night: { head: byNight(livery), toolbar: deep(byNight(livery), 0.32, 0.8) },
    drawings: { pattern: strewnOf(arms) },
    stickers: [onHuge(arms)],
});

/** Each part of the window is a card of its own on the strewn ground. */
const islands = (arms: Arms, { colour }: Livery): Manner => ({
    style: {
        sheet: "islands",
        seeThrough: 0,
        head: "huge",
        corners: "round",
        lines: "none",
        depth: "deep",
        marks: "solid",
        pattern: "own",
        patternStrength: 50,
    },
    day: { patternColor: colour },
    drawings: { pattern: strewnOf(arms) },
    stickers: [onHuge(arms)],
});

/** All manners. */
export const MANNERS: readonly ((arms: Arms, livery: Livery) => Manner)[] = [
    banner,
    hall,
    charter,
    field,
    ledger,
    islands,
];
