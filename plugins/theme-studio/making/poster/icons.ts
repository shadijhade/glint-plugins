// The files, the places and the mark of a window on a poster: those that the theme has drawn itself, or Glint's in the
// look it has chosen.

import { colorsOf, mixed, readable } from "../color.ts";
import { drawingFor, placed } from "./drawings.ts";
import { folder, toned } from "./folders.ts";
import { box, filled, inkOf, lined, type Look, moved, painted, path } from "./look.ts";
import { type Sign, sign, STROKES } from "./signs.ts";

const PAGE = "M13 3h15.5a3 3 0 0 1 2.1.9l8.5 8.5a3 3 0 0 1 .9 2.1V40a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z";
const FOLD = "M29.5 3.3v7.2a4 4 0 0 0 4 4h6.2a3 3 0 0 0-.7-1.1l-8.4-8.4a3 3 0 0 0-1.1-.7z";

/** Glint's files on a ground of 48 by 48, by the look of its icons: in a color, with a sign, and outlined in `ink`. */
const PAGES: Readonly<Record<string, (color: string, mark: Sign, ink: string) => string>> = {
    flat: (color, mark) =>
        box(10, 3, 32, 42, 0, filled(color)) +
        box(10, 3, 20, 12, 0, filled(mixed(color, "#000000", 0.25))) +
        sign(mark, 26, 29, 18, "#ffffff", 1, 2.6),
    line: (color, mark) => path(PAGE, lined(color, 2.8)) + sign(mark, 24, 28, 19, color, 1, 2.8),
    neon: (color, mark) => path(PAGE, lined(color, 2.8)) + sign(mark, 24, 28, 19, color, 1, 2.8),
    block: (color, mark, ink) =>
        path("M8 3H29L40 14V45H8z", filled(ink)) +
        path("M11 6H27V16H37V42H11z", filled(color)) +
        sign(mark, 24, 29, 17, ink, 1, 3),
    pixel: (color, mark) =>
        path("M8 4H30V8H34V12H38V44H8z", filled(color)) +
        box(11, 16, 24, 25, 0, filled("#ffffff", 0.9)) +
        sign(mark, 23, 28, 16, color, 1, 3),
    sketch: (color, mark, ink) =>
        path("M12 22H36V38H12z", filled(color)) +
        path("M9 3.5H30L40 13V45H8.5z", lined(ink, 2.2)) +
        sign(mark, 24, 30, 15, ink, 1, 3),
};

/** A file of a `kind` that has this color and this sign. */
export function page(look: Look, x: number, y: number, size: number, kind: string, key: string, mark: Sign): string {
    const color = toned(look, key);
    const own = drawingFor(look, `file-${kind}`) ?? drawingFor(look, "file");
    const use = { name: `file-${kind}`, color, sign: STROKES[mark] };
    if (own) return placed(look, own, { x, y, wide: size, high: size }, use);
    const usual = () =>
        path(PAGE, painted(look, `${mixed(color, "#ffffff", 0.16)} to ${color}`)) +
        path(FOLD, filled("#ffffff", 0.42)) +
        sign(mark, 24, 29, 19, "#ffffff", 1, 2.6);
    return moved(x, y, size / 48, (PAGES[look.style.icons] ?? usual)(color, mark, inkOf(look, look.seen.sheet)));
}

/** A place in the sidebar or on a tab: its name, the color of its sign, and the sign. */
export type Place = readonly [name: string, key: string, mark: Sign];

/** The sign of a place, on this ground. */
export function place(
    look: Look,
    x: number,
    y: number,
    size: number,
    [name, key, mark]: Place,
    ground: string,
): string {
    const [color] = colorsOf(toned(look, key));
    const own = drawingFor(look, `place-${name}`) ?? drawingFor(look, "place");
    const use = { name: `place-${name}`, color, sign: STROKES[mark] };
    if (own) return placed(look, own, { x, y, wide: size, high: size }, use);
    return sign(mark, x + size / 2, y + size / 2, size, readable(color, colorsOf(ground), 3), 1, 2.1);
}

/** The mark of the theme at the start of the window: its own drawing, or a folder. */
export function emblem(look: Look, x: number, y: number, size: number): string {
    const { emblem: said } = look.style;
    const [, name = ""] = /^own:([\w-]+)$/.exec(said) ?? [];
    const drawing: string | undefined = /^\s*<svg/.test(said) ? said : drawingFor(look, name);
    if (!drawing) return folder(look, x, y, size);
    return placed(
        look,
        drawing,
        { x, y, wide: size, high: size },
        { name: "emblem", color: colorsOf(look.seen.accent)[0] },
    );
}
