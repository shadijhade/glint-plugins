// The folders on a poster: those that the theme has drawn itself, or Glint's in the look it has chosen. The large one
// has papers in it.

import { changed, colorsOf, distance, middle, mixed, readable } from "../color.ts";
import { paletteOf, SIGNS } from "../theme.ts";
import { drawingFor, placed } from "./drawings.ts";
import { box, filled, inkOf, lined, type Look, moved, painted, path, stroked } from "./look.ts";

/** What is behind the papers in a folder, and what is before them, on a ground of 48 by 48. */
interface Folder {
    back: string;
    front: string;
}

/** The color of a folder, with a pale and a deep one of it, and the color of outlines. */
interface Shades {
    color: string;
    pale: string;
    deep: string;
    ink: string;
}

const TAB =
    "M4 12.5a4 4 0 0 1 4-4h9.1a4 4 0 0 1 3.1 1.5l2 2.5a2 2 0 0 0 1.6.8H40a4 4 0 0 1 4 4V36a4 4 0 0 1-4 4H8" +
    "a4 4 0 0 1-4-4z";
const OPEN = "M5.5 24V13a4 4 0 0 1 4-4h7.8a4 4 0 0 1 3.1 1.5l2.3 2.9a4 4 0 0 0 3.1 1.5H38.5a4 4 0 0 1 4 4";

/** Glint's folders in this size, by the look of its icons. */
const FOLDERS: Readonly<Record<string, (shades: Shades, look: Look, size: number) => Folder>> = {
    flat: ({ color, pale, deep }) => ({
        back: path("M4 8H19V19H4z", filled(deep)) + path("M18.9 8A9 9 0 0 1 28 17V19H18.9z", filled(pale)),
        front: box(4, 17, 40, 23.5, 0, filled(color)),
    }),
    line: ({ color }, look) => inLines(look, color, (draw) => draw(lined(color, 2.6))),
    neon: ({ color }, look, size) =>
        inLines(look, color, (draw) => {
            // So many that one doesn't see where each ends.
            const count = size > 100 ? 32 : 9;
            const paints = Array.from({ length: count }, (_, at) => {
                return lined(color, 12 - (at * 9) / count, 1 - 0.93 ** (9 / count));
            });
            return paints.map(draw).join("") + draw(lined(color, 2.8)) + draw(lined(mixed(color, "#ffffff", 0.75), 1));
        }),
    glass: ({ color, pale, deep }, look) => ({
        back: path(TAB, painted(look, `${mixed(color, deep, 0.4)} to ${deep}`)),
        front:
            box(2, 17, 44, 24.5, 7, painted(look, `${pale} to ${color} at 160`, 0.74)) +
            box(2.7, 17.7, 42.6, 23.1, 6.4, lined("#ffffff", 1.2, 0.55)),
    }),
    block: ({ color, pale, ink }) => ({
        back:
            path("M7.6 11.6H22.6L31.6 20.6H44.5V41H7.6zM4 8H19L28 17H40.4V36.9H4z", filled(ink)) +
            path("M6.4 10.4H18L25 17.4H6.4z", filled(pale)),
        front: box(4, 17, 36.4, 19.9, 0, filled(ink)) + box(6.4, 19.4, 31.6, 15.1, 0, filled(color)),
    }),
    pixel: ({ color, pale, deep }) => ({
        back: path("M6 8H20V10H22V12H42V14H44V38H42V40H6V38H4V10H6z", filled(deep)),
        front:
            path("M4 16H44V38H42V40H6V38H4z", filled(deep)) +
            box(6, 18, 36, 20, 0, filled(color)) +
            path("M6 18H42V20H8V38H6z", filled(pale)),
    }),
    sketch: ({ color, deep, ink }) => ({
        back:
            path("M7 10.5L18.5 9.5L23.5 14L42 15V24L7 25z", filled(deep, 0.9)) +
            path("M5.2 40V9.8L18 8.6L23.4 13.4L43.6 13.8V20", `${lined(ink, 1.7)} stroke-linejoin="round"`),
        front:
            path("M6.5 20.5L41.5 19L40.5 38L8 39z", filled(color)) +
            path(
                "M3.6 19.4L44.6 18M43.2 16.5L42.6 41M4.2 40.2L44.8 39M36 22L40 27M33 22L40 31",
                `${lined(ink, 1.7)} stroke-linecap="round"`,
            ),
    }),
};

/** The folder that Glint comes with. */
const usual = ({ color, pale, deep }: Shades, look: Look): Folder => ({
    back: path(TAB, painted(look, `${mixed(color, deep, 0.75)} to ${deep}`)),
    front:
        box(4, 17, 40, 23.5, 4.5, painted(look, `${pale} to ${color} at 165`)) +
        path("M8.5 17.7H39.5", `${lined("#ffffff", 1.4, 0.55)} stroke-linecap="round"`),
});

/** A folder of lines only. `draw` draws each of its two shapes with one paint or with many. */
function inLines({ seen }: Look, color: string, draw: (shape: (paint: string) => string) => string): Folder {
    const front = (paint: string) => box(5.5, 19, 37, 21, 4, paint);
    return {
        back: draw((paint) => path(OPEN, `${paint} stroke-linecap="round"`)),
        front: front(filled(mixed(middle(seen.window), color, 0.12), 0.88)) + draw(front),
    };
}

function folderIn(look: Look, size: number): Folder {
    const { seen, style } = look;
    const color = seen.folder;
    const pale = mixed(color, "#ffffff", 0.36);
    const deep = changed(color, ({ l, c, h }) => ({ l: l - 0.11, c: c * 1.02, h: h - 7 }));
    return (FOLDERS[style.icons] ?? usual)({ color, pale, deep, ink: inkOf(look, seen.sheet) }, look, size);
}

/** A folder: the theme's own, or Glint's. */
export function folder(look: Look, x: number, y: number, size: number): string {
    const own = drawingFor(look, "folder");
    if (own) return placed(look, own, { x, y, wide: size, high: size }, { name: "folder", color: look.seen.folder });
    const { back, front } = folderIn(look, size);
    return moved(x, y, size / 48, back + front);
}

/** A folder to look at: the theme's own, or Glint's with papers in the theme's colors in it. */
export function fullFolder(look: Look, x: number, y: number, size: number): string {
    if (drawingFor(look, "folder")) return folder(look, x, y, size);
    const { seen, isDark } = look;
    const { back, front } = folderIn(look, size);
    const [one, other] = brightOf(look);
    const papers = [
        moved(8, 6.5, 1, paper(look, one), -9),
        moved(26.5, 3.5, 1, paper(look, other), 9),
        moved(16.2, 2, 1, paper(look, isDark ? seen.text : seen.sheet, middle(seen.accent))),
    ];
    return moved(x, y, size / 48, back + papers.join("") + front);
}

/** Two colors of the theme that are far from its folders and from each other. */
function brightOf(look: Look): [string, string] {
    const { seen } = look;
    const all = [colorsOf(seen.accent)[0], ...SIGNS.map((key) => toned(look, key))];
    const nearest = (one: string, from: string[]) => Math.min(...from.map((other) => distance(one, other)));
    const farthest = (from: string[]) =>
        all.reduce((best, one) => (nearest(one, from) > nearest(best, from) ? one : best));
    const one = farthest([seen.folder, seen.sheet]);
    return [one, farthest([seen.folder, seen.sheet, one])];
}

/** A sheet of paper, 16 wide and 24 high, with a few lines on it. */
function paper(look: Look, color: string, ink = readable(color, [color], 2)): string {
    const { icons } = look.style;
    const edge = icons === "block" || icons === "sketch" ? stroked(inkOf(look, look.seen.sheet), 1.8) : "";
    const isSharp = ["flat", "block", "pixel", "sketch"].includes(icons);
    const line = (y: number, wide: number, much: number) => box(3, y, wide, 1.5, isSharp ? 0 : 0.75, filled(ink, much));
    return (
        box(0, 0, 16, 24, isSharp ? 0 : 1.8, `${filled(color)} ${edge}`) +
        line(4, 6, 0.9) +
        line(7.5, 10, 0.4) +
        line(10.5, 8, 0.4)
    );
}

/** The color of a sign as it is seen: as the theme names it, softer, or one for all. Glint has told the others so. */
export function toned({ theme, seen, style, isDark }: Look, key: string): string {
    const color = seen[key];
    if (paletteOf(theme, isDark)[key] === undefined) return color;
    switch (style.tones) {
        case "pastel":
            return mixed(color, "#ffffff", 0.35);
        case "muted":
            return mixed(color, seen.quiet, 0.45);
        case "two":
            return colorsOf(seen.accent)[0];
        case "one":
            return seen.folder;
        case "ink":
            return seen.text;
    }
    return color;
}
