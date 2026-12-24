// The ways in which effects change a color. Each of these is made for some light, strength and place on the wheel, and
// then takes one color and gives another.

import { changed, colorOf, type Lch, lchOf, mixed, wayRound } from "../color.ts";
import type { Dye } from "./filter.ts";

/** A color as it is, with something of it changed. */
export const made =
    (change: (lch: Lch) => Partial<Lch>): Dye =>
    (color) =>
        changed(color, change);

/** Nearly all the way to one color, or so `much` of it. Its light can go another part of the way. */
export const to =
    (l: number, c: number, h: number, much = 0.88, light = much): Dye =>
    (color) => {
        const was = lchOf(color);
        const now = was.l + (l - was.l) * light;
        return mixed(colorOf({ ...was, l: now }), colorOf({ l: now, c, h }), much);
    };

/** As light as it is, and so much of it in the color of this place on the wheel. */
export const tinted =
    (h: number, c: number, much: number): Dye =>
    (color) =>
        mixed(color, colorOf({ l: lchOf(color).l, c, h }), much);

/** Always this color, whatever there was. */
export const only =
    (color: string): Dye =>
    () =>
        color;

/** How far a color is from a place on the wheel, whichever way round. */
export const awayFrom = (color: string, h: number): number => Math.abs(wayRound(lchOf(color).h, h));

/** The one of `all` that is nearest to `color` on the wheel. */
export const nearest = (color: string, all: readonly string[]): string => {
    const { h } = lchOf(color);
    return all.reduce((best, one) => (awayFrom(one, h) < awayFrom(best, h) ? one : best));
};
