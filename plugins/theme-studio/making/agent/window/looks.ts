// The files and the places of Glint in each look that its icons can have, large and as small as they are in a list,
// where the sign fills nearly all of them.

import { mixed } from "../../color.ts";
import { box, filled, lined, type Look, painted, path, shaded } from "../../poster/look.ts";
import { emblemOf } from "./emblems.ts";
import { bodyOf } from "./hues.ts";
import { BLACK, readOn, toward, WHITE } from "./tones.ts";

/** Under this many pixels a picture is drawn from its small shape. */
export const SMALL = 28;

/** What a picture is drawn with: its color, the one of outlines, and the ground that is seen through a hole in it. */
interface Paints {
    readonly color: string;
    readonly ink: string;
    readonly ground: string;
    readonly isSmall: boolean;
    /** The sign at this place and this size, in a color. */
    readonly sign: (x: number, y: number, size: number, color: string, wide: number, much?: number) => string;
}

const pale = (color: string): string => toward(color, WHITE, 0.72);
const bright = (color: string): string => toward(color, WHITE, 0.35);
const deep = (color: string): string => toward(color, BLACK, 0.22);
const dark = (color: string): string => toward(color, BLACK, 0.5);

const PAGE = "M13 3h15.5a3 3 0 0 1 2.1.9l8.5 8.5a3 3 0 0 1 .9 2.1V40a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z";
const FOLD = "M29.5 3.3v7.2a4 4 0 0 0 4 4h6.2a3 3 0 0 0-.7-1.1l-8.4-8.4a3 3 0 0 0-1.1-.7z";
const TUBE = "M9.7 4h20.4a3 3 0 0 1 2.1.9l8.2 8.2a3 3 0 0 1 .9 2.1V41a3 3 0 0 1-3 3H9.7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z";

/** The files on a ground of 48 by 48. */
const PAGES: Readonly<Record<string, (paints: Paints, look: Look) => string>> = {
    glint: ({ color, sign }, look) => {
        const body = bodyOf(color);
        return (
            path(PAGE, painted(look, `${toward(body, WHITE, 0.2)} to ${toward(body, BLACK, 0.08)} at 160`)) +
            path(FOLD, filled(WHITE, 0.42)) +
            sign(14.5, 19.5, 19, WHITE, 2.4)
        );
    },
    flat: ({ color, ground, isSmall, sign }) => {
        const [corner, top] = isSmall
            ? ["M31 3H32A8 8 0 0 1 40 11V12.3H31z", "M8 3H31V12H8z"]
            : ["M27 3H28A12 12 0 0 1 40 15V17H27z", "M8 3H28V17H8z"];
        const body = isSmall ? box(8, 11, 32, 34, 0, filled(color)) : box(8, 15, 32, 30, 0, filled(color));
        const mark = isSmall ? sign(8, 10.7, 32, ground, 2.3) : sign(14.5, 20.25, 19, ground, 2.5);
        return path(corner, filled(bright(color))) + path(top, filled(deep(color))) + body + mark;
    },
    line: ({ color, isSmall, sign }) =>
        isSmall
            ? path(TUBE, `${filled(color, 0.13)} stroke="${color}" stroke-width="2.7"`) + sign(8, 10.7, 32, color, 2.3)
            : path(PAGE, `${filled(color, 0.1)} stroke="${color}" stroke-width="1.5"`) +
              path("M29 3.8v7a3.6 3.6 0 0 0 3.6 3.6h7", lined(color, 1.5)) +
              sign(14.5, 20, 19, color, 2),
    neon: ({ color, ground, isSmall, sign }) => {
        const isDark = readOn(WHITE, ground) === WHITE;
        const ink = isDark ? WHITE : dark(color);
        const [x, y, size] = isSmall ? [8, 10.7, 32] : [14.5, 20, 19];
        return (
            path(TUBE, filled(color, isDark ? 0.14 : 0.22)) +
            path(TUBE, lined(color, 7, 0.18)) +
            path(TUBE, lined(color, 2.7)) +
            sign(x, y, size, color, 4.6, 0.45) +
            sign(x, y, size, ink, 2.1)
        );
    },
    glass: ({ color, isSmall, sign }, look) => {
        const [body, line] = [`${color} to ${deep(color)}`, box(8, 3, 21, 2.6, 0, filled(WHITE, 0.5))];
        return (
            path(PAGE, painted(look, body)) +
            (isSmall ? line : path(PAGE, lined(WHITE, 1, 0.45))) +
            path("M29.3 3.3v10.4H40z", filled(dark(color), 0.8)) +
            (isSmall ? sign(8, 10.7, 32, WHITE, 2.3) : sign(14.5, 20, 19, WHITE, 2.4))
        );
    },
    block: ({ color, ink, isSmall, sign }) =>
        isSmall
            ? path("M8 13.7H40V45H8z", filled(ink)) +
              path("M8 3H29.3V13.7H40V40H8z", filled(color)) +
              path("M29.3 3L40 13.7H29.3z", filled(ink)) +
              sign(8, 8, 32, BLACK, 2.3)
            : path("M38 14.2L40 16.2V45H11.6V43H38z", filled(ink)) +
              path("M8 3H26.8L36.4 12.6V41.4H8z", filled(ink)) +
              path("M10.4 5.4H26.8V12.6H34V39H10.4z", filled(color)) +
              sign(14.1, 18.1, 18, pale(color), 2.6) +
              sign(13.2, 17.2, 18, BLACK, 2.6),
    pixel: ({ color, isSmall, sign }) =>
        isSmall
            ? path("M6 0H33V3H36V6H39V9H42V12H45V48H3V3H6z", filled(dark(color))) +
              path("M6 3H30V12H42V45H6z", filled(WHITE)) +
              path("M30 3H33V6H36V9H39V12H30z", filled(color)) +
              sign(8, 13, 30, deep(color), 3)
            : path("M10 3H32V5H34V7H36V9H38V11H40V43H38V45H10V43H8V5H10z", filled(dark(color))) +
              path("M10 5H30V13H38V41H10z", filled(WHITE)) +
              path("M30 5H32V7H34V9H36V11H30z", filled(color)) +
              path("M36 15H38V43H10V41H36z", filled(pale(color))) +
              sign(12.5, 18, 22, deep(color), 3),
    sketch: ({ color, ink, isSmall, sign }) => {
        const blob = isSmall ? "M8 7C14 5 24 7 30 6L40 16C39 26 41 36 39 42C28 44 16 43 8 42C7 30 9 18 8 7z" : BLOB;
        return (
            path(blob, filled(color, 0.95)) +
            path(
                "M9 3.2L31 4L40.6 13.6L40 45L8 44.4L9.4 2.4M30.4 3.6L30.2 13.4L41 13.8",
                lined(ink, isSmall ? 2.4 : 1.6),
            ) +
            (isSmall ? sign(8.5, 11.5, 32, ink, 2.3) : sign(13.5, 19.5, 20, ink, 2.4))
        );
    },
};
const BLOB = "M11 20L37 18.6L38 24L36.6 34L37.6 40L12 41L10.6 34L12 27z";

/** A file of this color, on a ground of 48 by 48. */
export const pageOf = (look: Look, paints: Paints): string =>
    (PAGES[look.style.icons] ?? PAGES.glint)(
        SOLID.includes(look.style.icons) ? { ...paints, color: readOn(paints.color, WHITE, 1.7) } : paints,
        look,
    );

/** The looks that have a sign on a file's color, which can't be nearly white itself then. */
const SOLID = ["flat", "glass", "block", "pixel"];

/** The places on a ground of 24 by 24. */
const PLACES: Readonly<Record<string, (paints: Paints, look: Look) => string>> = {
    flat: ({ color, ink, isSmall, sign }) => {
        const [way, at] = isSmall
            ? ["M1.3 1.3H17.3A5.3 5.3 0 0 1 22.7 6.7V22.7H1.3z", 4]
            : ["M2 2H16.5A5.5 5.5 0 0 1 22 7.5V22H2z", 5];
        return path(way, filled(color, 0.2)) + sign(at, at, 24 - at * 2, mixed(color, ink, 0.25), 2.25);
    },
    line: ({ color, isSmall, sign }) =>
        isSmall
            ? sign(2, 2, 20, color, 2)
            : path("M21.3 8.2A10 10 0 1 1 15.8 2.7", lined(color, 0.7)) + sign(5.8, 5.8, 12.4, color, 2.1),
    neon: ({ color, ground, sign }) => {
        const isDark = readOn(WHITE, ground) === WHITE;
        const glow = isDark ? sign(4, 4, 16, color, 5, 0.22) : "";
        return glow + sign(4, 4, 16, isDark ? bright(color) : deep(color), 2.25);
    },
    glass: ({ color, ink, sign }, look) => {
        const [x, wide, round] = [1.4, 21.2, 8];
        const body = shaded(look, [
            [0, color, 0.14],
            [1, color, 0.34],
        ]);
        return (
            box(x, x, wide, wide, round, body) +
            box(x, x, wide, wide, round, lined(color, 0.5, 0.7)) +
            box(x + 0.5, x + 0.5, wide - 1, wide - 1, round - 0.5, lined(pale(color), 0.5, 0.5)) +
            sign(4, 4, 16, mixed(color, ink, 0.2), 2.2)
        );
    },
    block: ({ color, isSmall, sign }) => {
        const [at, off] = isSmall ? [1.3, 4] : [2.9, 5.4];
        const size = 24 - off * 2;
        return (
            box(at, at, 24 - at * 2, 24 - at * 2, 0, filled(color)) +
            sign(off + 0.6, off + 0.6, size, pale(color), 2.35) +
            sign(off, off, size, BLACK, 2.35)
        );
    },
    pixel: ({ color, sign }) =>
        path("M3 1.5H21V3H22.5V21H21V22.5H3V21H1.5V3H3z", filled(dark(color))) +
        path("M3 3H21V4.5H4.5V21H3z", filled(color)) +
        box(4.5, 4.5, 15, 15, 0, filled(deep(color))) +
        sign(4.5, 4.5, 15, pale(color), 2.8),
    sketch: ({ color, ink, sign }) =>
        path(
            "M5.9 8.6C8 5 16 5.6 20.3 8.4C22 12 20.6 16 17.2 19.8C12 20.6 7 20 5.9 18.6C4.4 15 4.6 11 5.9 8.6z",
            filled(color, 0.8),
        ) + sign(4, 4, 16, ink, 2.25),
};

/** The place `name` in this color, on a ground of 24 by 24. */
export function placeOf(look: Look, name: string, paints: Paints, isDark: boolean): string {
    const draw = PLACES[look.style.icons];
    if (!draw) return emblemOf(look, name, paints.color, isDark);
    return draw(
        SOLID.includes(look.style.icons) ? { ...paints, color: readOn(paints.color, WHITE, 1.7) } : paints,
        look,
    );
}
