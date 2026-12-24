// Large shapes for the ground of a poster whose theme has no scene of its own: suns, rays, stripes, hills and blocks.

import { type Dice, dice, hashOf } from "../chance.ts";
import { changed, colorsOf, contrast, lchOf, middle, mixed, readable, wayRound } from "../color.ts";
import { disc, filled, lined, type Look, n, nameFill, painted, path, type Room } from "./look.ts";

/** How large a poster is, where its window begins and its colors do, and where there are words. */
export interface Stage {
    wide: number;
    high: number;
    top: number;
    foot: number;
    /** How far there are words from the upper left on. */
    words: { right: number; foot: number };
    /** Where the small words are. */
    said: Room;
}

/** What the shapes are painted with. The name can be read on all of it. */
interface Paint {
    /** So much of the accent on the window, from 0 to 1. */
    tint(much: number): string;
    /** All of the accent, and the theme's other color. */
    full: string;
    other: string;
    /** The way from one of them to the other, or what is left of it where they are too far apart. */
    both: string;
}

type Tune = (stage: Stage, paint: Paint, throws: Dice) => string;

/** A sun that comes up behind the window, in rings of light. */
const rise: Tune = ({ wide, top }, { tint, both }, throws) => {
    const [x, y] = [wide * throws.between(0.7, 0.8), top + 20];
    const rings = [1.42, 1.15, 0.9].map((much, at) => disc(x, y, top * much, filled(tint(0.1 + at * 0.13))));
    return rings.join("") + disc(x, y, top * 0.66, both);
};

/** Rays from behind the window, and a sun in the middle of them. Between two of them is room for the small words. */
const rays: Tune = ({ wide, high, top }, { tint, both }, throws) => {
    const [x, y] = [wide * throws.between(0.7, 0.8), top + 40];
    const [far, step] = [wide + high, Math.PI / 14];
    const at = (turn: number) => `${n(x + Math.cos(turn) * far)} ${n(y + Math.sin(turn) * far)}`;
    const all = Array.from({ length: 14 }, (_, nth) => {
        return `M${n(x)} ${n(y)}L${at((nth * 2 + 0.5) * step)}L${at((nth * 2 + 1.5) * step)}z`;
    });
    return path(all.join(""), filled(tint(0.16))) + disc(x, y, top * 0.6, both);
};

/** Stripes that come from the left, turn behind the window and go up over it. */
const stripes: Tune = ({ wide, high, foot }, { tint, full, other }, throws) => {
    const across = Math.min(wide, high) * 0.058;
    const [x, y] = [wide - across * throws.between(5.5, 7.5), foot - across * 5.6];
    const all = [tint(0.12), tint(0.24), tint(0.38), full, other].map((color, at) => {
        const [off, turn] = [at * across, 120 + at * across];
        const way = `M-20 ${n(y + off)}H${n(x + off - turn)}a${n(turn)} ${n(turn)} 0 0 0 ${n(turn)} -${n(turn)}V-20`;
        return path(way, lined(color, across + 0.5));
    });
    return all.join("");
};

/** Hills, one behind the other, and a sun over them. */
const hills: Tune = ({ wide, high, top }, { tint, both }, throws) => {
    const hill = (left: number, right: number, much: number) => {
        const [start, dip, end] = [high * left, top * 1.25, top * right];
        const points = [
            [0.18, (start + dip) / 2],
            [0.3, dip],
            [0.48, dip],
            [0.8, end],
            [1, end],
        ].map(([x, y]) => `${n(wide * x)} ${n(y)}`);
        const [a, b, c, d, e] = points;
        return path(`M0 ${n(start)}C${a} ${b} ${c}S${d} ${e}V${high}H0z`, filled(tint(much)));
    };
    const round = Math.min(top * 0.4, wide * 0.15);
    const sun = disc(wide * throws.between(0.68, 0.78), round * 1.35, round, both);
    return sun + hill(0.52, 0.5, 0.14) + hill(0.64, 0.72, 0.27) + hill(0.76, 0.92, 0.42);
};

/** Quarters and halves of circles side by side, where there are no words. */
const blocks: Tune = ({ wide, top, words }, { tint, full, other }, throws) => {
    const size = (top + 24) / 3;
    const [h, s] = [n(size / 2), n(size)];
    const shapes = [
        `M-${h} -${h}h${s}a${s} ${s} 0 0 1 -${s} ${s}z`,
        `M-${h} -${h}h${s}a${s} ${s} 0 0 1 -${s} ${s}z`,
        `M-${h} 0a${h} ${h} 0 0 1 ${s} 0a${h} ${h} 0 0 1 -${s} 0z`,
        `M-${h} -${h}h${s}a${h} ${h} 0 0 1 -${s} 0z`,
        `M-${h} -${h}h${s}v${s}h-${s}z`,
        "",
    ];
    const colors = [tint(0.12), tint(0.24), tint(0.24), tint(0.4), tint(0.4), full, other];
    const all = Array.from({ length: Math.floor((wide - words.right) / size) * 3 }, (_, at) => {
        const [x, y] = [wide - (Math.floor(at / 3) + 0.5) * size, ((at % 3) + 0.5) * size];
        const [color, shape, turn] = [throws.one(colors), throws.one(shapes), throws.whole(0, 3) * 90];
        return shape && path(shape, `transform="translate(${n(x)} ${n(y)}) rotate(${turn})" ${filled(color)}`);
    });
    return all.join("");
};

/** The shapes that are nearest to each of Glint's own scenes, which a plugin has no drawings of. */
const SCENES: Readonly<Record<string, Tune>> = {
    planets: rise,
    sunset: rise,
    rays,
    circuit: stripes,
    ribbons: stripes,
    city: blocks,
    rooftops: blocks,
    shapes: blocks,
    clouds: hills,
    dunes: hills,
    forest: hills,
    meadow: hills,
    peaks: hills,
    reef: hills,
    sea: hills,
};

/** Large shapes in the theme's colors, by its scene, its corners and its name. */
export function shapesOf(look: Look, stage: Stage): string {
    const { style, theme } = look;
    const throws = dice(hashOf(theme.name));
    const hasRoom = stage.wide - stage.words.right > stage.top;
    const fit = ["square", "slight"].includes(style.corners) ? [rays, stripes] : [rise, hills, stripes];
    const chosen = throws.one(hasRoom ? [...fit, blocks] : fit);
    const tune = SCENES[style.scene] ?? chosen;
    return (tune === blocks && !hasRoom ? stripes : tune)(stage, paintOf(look), throws);
}

/** The accent and the other color, as far as the name can be read on them. */
function paintOf(look: Look): Paint {
    const { seen } = look;
    const ground = middle(seen.window);
    const names = colorsOf(nameFill(look));
    const [accent, second = seen.folder] = colorsOf(seen.accent);
    // A name in the accent's own colors is lost on them, unless they are more like the window there.
    const under = (color: string) => (names.length > 1 ? fainter(color, ground, names) : readable(color, names, 4.5));
    const on = (color: string) => warmer(under(color), lchOf(color).l);
    const [full, other] = [on(accent), on(second)];
    // Between two colors from the other sides of the wheel there is only mud.
    const isFar = Math.abs(wayRound(lchOf(full).h, lchOf(other).h)) > 100;
    const sun = isFar ? [other, on(changed(other, ({ h }) => ({ h: h - 25 })))] : [full, other];
    return {
        tint: (much) => on(mixed(ground, accent, much)),
        full,
        other,
        both: painted(look, sun.join(" to ")),
    };
}

/** A color that is so much nearer to the ground's lightness that the names can be read on it. */
function fainter(color: string, ground: string, names: readonly string[]): string {
    const end = lchOf(ground).l;
    const all = Array.from({ length: 10 }, (_, at) => changed(color, ({ l }) => ({ l: l + ((end - l) * at) / 10 })));
    return all.find((one) => names.every((name) => contrast(name, one) >= 2.2)) ?? ground;
}

/** A yellow that has become darker looks green. With more red in it, it looks like its own shade. */
const warmer = (color: string, before: number): string =>
    changed(color, ({ l, h }) => ({ h: h > 50 && h < 115 ? h - Math.max(0, before - l) * 90 : h }));
