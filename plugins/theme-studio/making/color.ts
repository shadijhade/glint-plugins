// Colors as people see them. In OKLCH, equal steps look equally large: `l` is how light a color is, `c` how strong, and
// `h` which one it is on the wheel. A theme writes its colors as "#rrggbb", and a ground as one or as two with a way
// between them: "#1b2430 to #402040 at 90".

/** A color by its light (0 to 1), its strength (0 to about 0.37) and its place on the wheel (0 to 360). */
export interface Lch {
    l: number;
    c: number;
    h: number;
}

/** Red, green and blue, each from 0 to 1. */
export type Rgb = readonly [red: number, green: number, blue: number];

/** A ground: one color, or a way from one to another. At 0 it goes up, at 90 to the right and at 180 down. */
export interface Fill {
    from: string;
    to?: string;
    at?: number;
}

/** Which way a ground of two colors goes when it doesn't say so. */
const DOWN = 180;

/** Below this much light, white is what can be read on a color. */
const DARK = 0.179;

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

/** Whether `text` is a color as a theme writes it. */
export const isColor = (text: unknown): text is string => typeof text === "string" && /^#[0-9a-f]{6}$/i.test(text);

/** The red, green and blue of "#rrggbb". */
export function rgbOf(color: string): Rgb {
    const all = Number.parseInt(color.slice(1), 16);
    return [((all >> 16) & 255) / 255, ((all >> 8) & 255) / 255, (all & 255) / 255];
}

/** "#rrggbb". */
export function hexOf([red, green, blue]: Rgb): string {
    const two = (part: number) =>
        Math.round(clamp(part) * 255)
            .toString(16)
            .padStart(2, "0");
    return `#${two(red)}${two(green)}${two(blue)}`;
}

const linear = (part: number): number => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const curved = (part: number): number => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);

/** A color in OKLab: its light, how red or green it is, and how yellow or blue. */
type Lab = readonly [l: number, a: number, b: number];

function labOf(rgb: Rgb): Lab {
    const [r, g, b] = rgb.map(linear);
    const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const middle = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
        0.2104542553 * long + 0.793617785 * middle - 0.0040720468 * short,
        1.9779984951 * long - 2.428592205 * middle + 0.4505937099 * short,
        0.0259040371 * long + 0.7827717662 * middle - 0.808675766 * short,
    ];
}

/** What a screen has for it. A part below 0 or over 1 is one that no screen has. */
function rgbOfLab([l, a, b]: Lab): Rgb {
    const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const middle = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
        curved(4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short),
        curved(-1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short),
        curved(-0.0041960863 * long - 0.7034186147 * middle + 1.707614701 * short),
    ];
}

const isShown = (rgb: Rgb): boolean => rgb.every((part) => part >= -0.0005 && part <= 1.0005);

const lab = ({ l, c, h }: Lch): Lab => {
    const turn = (h * Math.PI) / 180;
    return [l, c * Math.cos(turn), c * Math.sin(turn)];
};

/** `h` as a place on the wheel, from 0 to 360. */
export const turned = (h: number): number => ((h % 360) + 360) % 360;

/** The color "#rrggbb" by its light, its strength and its place on the wheel. A gray has the place 0. */
export function lchOf(color: string): Lch {
    const [l, a, b] = labOf(rgbOf(color));
    const c = Math.hypot(a, b);
    return { l, c, h: c < 0.002 ? 0 : turned((Math.atan2(b, a) * 180) / Math.PI) };
}

/** The color that is nearest to this: as light, of the same place on the wheel, and as strong as a screen has it. */
export function colorOf(lch: Lch): string {
    const wanted = { l: clamp(lch.l), c: Math.max(0, lch.c), h: turned(lch.h) };
    const rgb = rgbOfLab(lab(wanted));
    return hexOf(isShown(rgb) ? rgb : rgbOfLab(lab({ ...wanted, c: strongest(wanted.l, wanted.h, wanted.c) })));
}

/** How strong a color can be that is so light and has this place on the wheel, up to `most`. */
export function strongest(l: number, h: number, most = 0.4): number {
    let [least, over] = [0, most];
    if (isShown(rgbOfLab(lab({ l, c: over, h })))) return over;
    for (let step = 0; step < 18; step += 1) {
        const half = (least + over) / 2;
        if (isShown(rgbOfLab(lab({ l, c: half, h })))) least = half;
        else over = half;
    }
    return least;
}

/** `color` with something of it changed. */
export function changed(color: string, change: (lch: Lch) => Partial<Lch>): string {
    const lch = lchOf(color);
    return colorOf({ ...lch, ...change(lch) });
}

/** What is between `one` and `other`, so far from the first, without the gray that red and green have between them. */
export function mixed(one: string, other: string, far: number): string {
    const [from, to] = [labOf(rgbOf(one)), labOf(rgbOf(other))];
    const [l, a, b] = from.map((part, at) => part + (to[at] - part) * far);
    const [c, h] = [Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
    return colorOf({ l, c, h });
}

/** How far two colors are from each other for the eye. Below 0.02 nobody tells them apart, and black is 1 from white. */
export function distance(one: string, other: string): number {
    const [from, to] = [labOf(rgbOf(one)), labOf(rgbOf(other))];
    return Math.hypot(...from.map((part, at) => part - to[at]));
}

/** How far it is from `from` to `to` on the wheel, the shorter way: from -180 to 180. */
export const wayRound = (from: number, to: number): number => turned(to - from + 180) - 180;

/** How much light a color gives, as WCAG reckons it: from 0 for black to 1 for white. */
export function light(color: string): number {
    const [red, green, blue] = rgbOf(color).map(linear);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** How well one is read on the other, as WCAG reckons it: from 1 to 21. A text needs 4.5, and a sign 3. */
export function contrast(one: string, other: string): number {
    const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b);
    return (bright + 0.05) / (dark + 0.05);
}

/** Whether light text is what is read on it. */
export const isDark = (color: string): boolean => light(color) < DARK;

/**
 * The color nearest to `color` that is read on all of `on` with this `least` contrast. It keeps its place on the wheel,
 * and only gets as much lighter or darker as it needs. Where neither is enough, it is the best there is.
 */
export function readable(color: string, on: readonly string[], least = 4.5): string {
    const worst = (color: string) => Math.min(...on.map((ground) => contrast(color, ground)));
    if (on.length === 0 || worst(color) >= least) return color;
    const { l, c, h } = lchOf(color);
    const reached = [0, 1].flatMap((end) => {
        if (worst(colorOf({ l: end, c, h })) < least) return [];
        let [far, near] = [end, l];
        for (let step = 0; step < 14; step += 1) {
            const half = (far + near) / 2;
            if (worst(colorOf({ l: half, c, h })) >= least) far = half;
            else near = half;
        }
        return [far];
    });
    const [nearest] = reached.sort((one, other) => Math.abs(one - l) - Math.abs(other - l));
    if (nearest !== undefined) return colorOf({ l: nearest, c, h });
    return worst("#ffffff") >= worst("#000000") ? "#ffffff" : "#000000";
}

/** The ground that is written in `text`. */
export function fillOf(text: string): Fill {
    const [from, , to, , at] = text.trim().split(/\s+/);
    if (!isColor(to)) return { from };
    return { from, to, at: at === undefined ? DOWN : Number(at) };
}

/** `fill` as a theme writes it. */
export function textOf({ from, to, at = DOWN }: Fill): string {
    if (!to || to === from) return from;
    return turned(at) === DOWN ? `${from} to ${to}` : `${from} to ${to} at ${Math.round(turned(at))}`;
}

/** The colors of a ground: one or two. */
export function colorsOf(fill: string): string[] {
    const { from, to } = fillOf(fill);
    return to ? [from, to] : [from];
}

/** The ground `fill` with each of its colors changed. */
export function eachOf(fill: string, change: (color: string) => string): string {
    const { from, to, at } = fillOf(fill);
    return textOf({ from: change(from), to: to && change(to), at });
}

/** The one color that is most like a ground: what is in the middle of it. */
export function middle(fill: string): string {
    const { from, to } = fillOf(fill);
    return to ? mixed(from, to, 0.5) : from;
}
