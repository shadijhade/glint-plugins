// The colors in a text that somebody has copied from anywhere: a piece of CSS, a list, or the web address of a palette.

import { colorOf, distance, hexOf } from "./color.ts";
import type { Main } from "./photo.ts";

/** How many colors are taken from a text at most. */
const MOST = 10;

/** Colors that are nearer than this to each other are one that was written in two ways. */
const SAME = 0.012;

/** Colors as CSS writes them: "#2a9d8f", "#fff", or a name with numbers behind it. */
const WRITTEN = /(?:#|%23)([0-9a-f]{6}(?:[-,:][0-9a-f]{6})+|[0-9a-f]{3,8})\b|\b(rgb|hsl|oklch)a?\(([^()]*)\)/gi;

/** A number in such brackets, with what it is a number of. */
const NUMBER = /none|(-?(?:\d+\.?\d*|\.\d+))(%|deg|turn|rad)?/gi;

/** Six digits for each color, one behind another, as in "264653-2a9d8f-e9c46a" or "2646532a9d8fe9c46a". */
const LISTED = /(?<![0-9a-z])[0-9a-f]{6}(?:[-,;\s_+]*[0-9a-f]{6})*(?![0-9a-z])/gi;

/** A color in a palette of GIMP: three numbers from 0 to 255, and its name after them. */
const COUNTED = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?!\S)/gm;

/**
 * The colors in `text`, the first ones first: it is taken for the largest. A color that comes more often counts for more.
 * Digits without a sign before them are colors only where nothing is written as CSS has it.
 */
export function colorsIn(text: string): Main[] {
    const written = [...text.matchAll(WRITTEN)].flatMap(([, digits, name, numbers]) => {
        return digits ? digits.split(/[-,:]/).map(ofDigits) : [ofNumbers(name.toLowerCase(), numbers)];
    });
    const listed = [...text.matchAll(LISTED)].flatMap(([list]) => list.match(/[0-9a-f]{6}/gi) ?? []);
    const counted = text.startsWith("GIMP Palette")
        ? [...text.matchAll(COUNTED)].map(([, ...numbers]) => ofNumbers("rgb", numbers.join(" ")))
        : [];
    const [all] = [counted, written, listed.map((digits) => `#${digits.toLowerCase()}`)].filter((one) =>
        one.some(Boolean),
    );
    const often = new Map<string, number>();
    for (const color of all ?? []) if (color) often.set(color, (often.get(color) ?? 0) + 1);
    const others: [color: string, times: number][] = [];
    for (const [color, times] of often) {
        if (others.length === MOST) break;
        if (!others.some(([one]) => distance(one, color) < SAME)) others.push([color, times]);
    }
    const colors = others.map(([color, times], nth) => ({ color, share: times / (nth + 2) }));
    const whole = colors.reduce((sum, { share }) => sum + share, 0);
    return colors.map(({ color, share }) => ({ color, share: share / whole }));
}

/** The color of "2a9d8f", or of "fff". What follows says how far it is seen through, and isn't looked at. */
function ofDigits(digits: string): string | undefined {
    if (digits.length === 5 || digits.length === 7) return undefined;
    const six = digits.length < 6 ? [...digits.slice(0, 3)].map((digit) => digit + digit).join("") : digits.slice(0, 6);
    return `#${six.toLowerCase()}`;
}

/** The color that these numbers are in one of the ways of CSS. */
function ofNumbers(name: string, numbers: string): string | undefined {
    const parts = [...numbers.matchAll(NUMBER)].map(([, number, unit]) => ({ number: Number(number ?? 0), unit }));
    if (parts.length < 3) return undefined;
    /** A part of 1, where `whole` is what a number without "%" is a part of. */
    const share = (nth: number, whole: number) => {
        const { number, unit } = parts[nth];
        return Math.min(1, Math.max(0, number / (unit === "%" ? 100 : whole)));
    };
    const turn = (nth: number) => {
        const { number, unit } = parts[nth];
        return number * (unit === "turn" ? 360 : unit === "rad" ? 180 / Math.PI : 1);
    };
    if (name === "rgb") return hexOf([share(0, 255), share(1, 255), share(2, 255)]);
    if (name === "hsl") return ofHsl(turn(0), share(1, 100), share(2, 100));
    return colorOf({ l: share(0, 1), c: 0.4 * share(1, 0.4), h: turn(2) });
}

/** The color of this place on the wheel, so strong and so light, each from 0 to 1. */
function ofHsl(hue: number, strength: number, light: number): string {
    const reach = strength * Math.min(light, 1 - light);
    const part = (nth: number) => {
        const at = (((nth + hue / 30) % 12) + 12) % 12;
        return light - reach * Math.max(-1, Math.min(at - 3, 9 - at, 1));
    };
    return hexOf([part(0), part(8), part(4)]);
}
