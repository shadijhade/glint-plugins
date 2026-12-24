// What is behind everything on a poster: the scene or the pattern that a theme has drawn itself, or large shapes in its
// colors.

import { colorsOf, middle } from "../color.ts";
import { drawingFor, placed, sizeOf } from "./drawings.ts";
import { box, edgeOf, lined, type Look, n, painted, path, roundOf, shaded, shadow, STANDS } from "./look.ts";
import { shapesOf, type Stage } from "./tunes.ts";

/** The scene that a theme has drawn itself, if it shows one. */
export const sceneOf = (look: Look): string | undefined =>
    look.style.scene === "own" ? drawingFor(look, "scene") : undefined;

/** The ground of a poster, all over it. */
export function groundOf(look: Look, stage: Stage): string {
    const { seen, style } = look;
    const all = { x: 0, y: 0, wide: stage.wide, high: stage.high };
    const under = box(0, 0, all.wide, all.high, 0, painted(look, seen.window));
    const scene = sceneOf(look);
    const pattern = style.pattern === "own" ? drawingFor(look, "pattern") : undefined;
    const over = pattern ? tiled(look, pattern, stage) : ruled(look, stage);
    if (scene) {
        const use = { name: "scene", color: colorsOf(seen.accent)[0], fit: "xMidYMax slice" };
        return under + faint(placed(look, scene, all, use), style.sceneStrength) + over + veil(look, stage);
    }
    return under + (pattern ? over + panel(look, stage) : shapesOf(look, stage) + over);
}

/** Something as plain as the theme says, from 0 to 100. */
const faint = (drawn: string, much: number): string =>
    drawn && much < 100 ? `<g opacity="${much / 100}">${drawn}</g>` : drawn;

/** Some of the window's color over a scene: where the name is, and more of it round the small words. */
function veil(look: Look, { wide, top, said }: Stage): string {
    const color = middle(look.seen.window);
    const thin = shaded(look, [
        [0, color, 0.3],
        [0.7, color, 0.2],
        [1, color, 0],
    ]);
    const stops = [0.62, 0.5, 0].map((much, nth) => {
        return `<stop offset="${nth / 2}" stop-color="${color}" stop-opacity="${much}"/>`;
    });
    look.defs.set("calm", `<radialGradient id="calm">${stops.join("")}</radialGradient>`);
    const [aside, over] = [said.wide * 0.35, said.high * 0.6];
    const calm = box(
        said.x - aside,
        said.y - over,
        said.wide + aside * 2,
        said.high + over * 2,
        0,
        `fill="url(#calm)"`,
    );
    return box(0, 0, wide, top, 0, thin) + (said.high > 0 ? calm : "");
}

// ---------------------------------------------------------------------------------------------------- Patterns

/** The theme's own tile, as large as it is worth looking at. */
function tiled(look: Look, pattern: string, stage: Stage): string {
    const [across, down] = sizeOf(pattern);
    const scale = across > 200 ? 1.5 : Math.max(2, 128 / across);
    const room = { x: 0, y: 0, wide: across * scale, high: down * scale };
    const tile = placed(look, pattern, room, { name: "tile", color: look.seen.patternColor });
    return faint(repeated(look, stage, room, tile), look.style.patternStrength);
}

/** Glint's patterns that a few strokes are enough for: how large a tile is, its strokes, how thick, and how plain. */
const PATTERNS: Readonly<Record<string, readonly [size: number, strokes: string, wide: number, much: number]>> = {
    checks: [48, "M12 0V24M36 24V48", 24, 0.035],
    crosses: [40, "M6 10h8M10 6v8M26 30h8M30 26v8", 1, 0.16],
    dots: [20, "M10 10h.01", 2.2, 0.16],
    grid: [24, "M0 .5H24M.5 0V24", 1, 0.09],
    hatch: [10, "M-1 11L11 -1M-1 1L1 -1M9 11L11 9", 1, 0.07],
    lines: [4, "M0 .5H4", 1, 0.07],
};

/** One of Glint's own patterns, twice as large as on a window. */
function ruled(look: Look, stage: Stage): string {
    const { seen, style } = look;
    const pattern = PATTERNS[style.pattern];
    if (!pattern) return "";
    const [size, strokes, wide, much] = pattern;
    const paint = lined(seen.patternColor, wide, (much * style.patternStrength) / 50);
    const ends = wide > 3 ? "butt" : "round";
    const tile = path(strokes, `transform="scale(2)" ${paint} stroke-linecap="${ends}"`);
    return repeated(look, stage, { wide: size * 2, high: size * 2 }, tile);
}

/** `tile`, which is as large as this room, again and again all over the poster. */
function repeated(look: Look, stage: Stage, { wide, high }: { wide: number; high: number }, tile: string): string {
    const size = `width="${n(wide)}" height="${n(high)}" patternUnits="userSpaceOnUse"`;
    look.defs.set("tiles", `<pattern id="tiles" ${size}>${tile}</pattern>`);
    return box(0, 0, stage.wide, stage.high, 0, `fill="url(#tiles)"`);
}

/** A plain ground for the words on a pattern, in the upper left of the poster. */
function panel(look: Look, { wide, words }: Stage): string {
    // Where little of the pattern would be left beside it, it goes all the way.
    const right = wide - words.right < 140 ? wide + 60 : words.right;
    const round = roundOf(look, "Sheet", 24, 48);
    const room = { x: -60, y: -60, wide: right + 60, high: words.foot + 60 };
    const edge = edgeOf(look, 2);
    return (
        shadow(look, room, round, STANDS) +
        box(room.x, room.y, room.wide, room.high, round, painted(look, look.seen.window)) +
        (edge && box(room.x, room.y, room.wide, room.high, round, `fill="none" ${edge}`))
    );
}
