// The light behind a window, in each of the shapes that it can have.

import { colorsOf, hexOf, type Rgb, rgbOf } from "../../color.ts";
import { box, n } from "../../poster/look.ts";
import { paletteOf } from "../../theme.ts";
import type { Frame } from "./frame.ts";
import { boundedIn, WHITE } from "./tones.ts";

/** Two colors, and how much there is of each where there is the most. */
interface Light {
    readonly colors: readonly [string, string];
    readonly much: readonly [number, number];
}

/** From 0 to 1 in so many steps that one doesn't see them. */
const STEPS = Array.from({ length: 13 }, (_, step) => step / 12);

/** One at 0, and from there down as a bell does. */
const bell = (off: number, reach: number): number => Math.exp(-((off / reach) ** 2));

/** The color between two of light, which mixes otherwise than paint does. */
function lit([one, other]: Light["colors"], far: number): string {
    const [from, to] = [rgbOf(one), rgbOf(other)];
    return hexOf(from.map((part, at) => Math.sqrt(part ** 2 * (1 - far) + to[at] ** 2 * far)) as unknown as Rgb);
}

/** The accent's own light: its place on the wheel, and as full and as light as Glint has it for all of them. */
function shineOf(accent: string, isDark: boolean): string | undefined {
    const [r, g, b] = rgbOf(accent);
    const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
    const spread = most - least;
    const full = spread / Math.max(1e-6, 1 - Math.abs(most + least - 1));
    if (full < 0.06) return undefined;
    const turn = most === r ? ((g - b) / spread + 6) % 6 : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
    const l = isDark ? 0.6 : 0.62;
    const part = (at: number) => {
        const k = (at + turn * 2) % 12;
        return l - 0.78 * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return hexOf([part(0), part(8), part(4)]);
}

/** The light of a theme. There is none where it says so, and none of a gray. */
function lightOf({ look, tones }: Frame): Light | undefined {
    const { style, theme, isDark } = look;
    const times = style.glowStrength / 50;
    const palette = paletteOf(theme, isDark);
    if (times === 0) return undefined;
    if (style.glowFrom === "own") {
        const [first, second = first] = colorsOf(palette.glow ?? palette.accent ?? tones.window.accent);
        const much = (color: string) => boundedIn(tones.window, color, 0.36 * times);
        return { colors: [first, second], much: [much(first), much(second)] };
    }
    const color = shineOf(tones.window.accent, tones.window.isDark);
    return color === undefined ? undefined : { colors: [color, color], much: [0.16 * times, 0.16 * times] };
}

/** What is drawn of the light, which comes from the side that the sidebar is at. */
export function lightIn(frame: Frame): string {
    const light = lightOf(frame);
    if (!light) return "";
    const drawn = (SHAPES[frame.look.style.glowShape] ?? corner)(frame, light);
    return frame.look.style.sidebar === "end"
        ? `<g transform="translate(${n(frame.wide)} 0) scale(-1 1)">${drawn}</g>`
        : drawn;
}

type Shape = (frame: Frame, light: Light) => string;

const stop = (at: number, color: string, much: number): string =>
    `<stop offset="${n(at)}" stop-color="${color}" stop-opacity="${Math.round(much * 1000) / 1000}"/>`;

/** The stops from the first color to the second, with so `much` of the light at each place. */
const stops = ({ colors, much }: Light, share = (_at: number) => 1, along = (at: number) => at): string =>
    STEPS.map((at) => {
        const far = Math.min(1, Math.max(0, along(at)));
        return stop(at, lit(colors, far), (much[0] + (much[1] - much[0]) * far) * share(at));
    }).join("");

/** What is painted all over the window with the way that is called `id`. */
const allOver = ({ wide, high }: Frame, id: string): string => box(0, 0, wide, high, 0, `fill="url(#${id})"`);

function straight({ look }: Frame, id: string, ends: readonly number[], inside: string): void {
    const [x1, y1, x2, y2] = ends.map(n);
    const way = `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${inside}</linearGradient>`;
    look.defs.set(id, way);
}

function round({ look }: Frame, id: string, [x, y, wide, high]: readonly number[], inside: string): void {
    const at = `translate(${n(x)} ${n(y)}) scale(${n(wide)} ${n(high)})`;
    const all = `gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="${at}"`;
    look.defs.set(id, `<radialGradient id="${id}" ${all}>${inside}</radialGradient>`);
}

/** Less and less of what is within it, along the window or down it. */
function fading(frame: Frame, id: string, isDown: boolean, much: (at: number) => number, inside: string): string {
    const slope = STEPS.map((at) => stop(at, WHITE, much(at))).join("");
    straight(frame, `${id}-way`, [0, 0, isDown ? 0 : 1, isDown ? 1 : 0], slope);
    frame.look.defs.set(id, `<mask id="${id}">${allOver(frame, `${id}-way`)}</mask>`);
    return `<g mask="url(#${id})">${inside}</g>`;
}

/** From the corner over the sidebar, and thinner along the top. */
const corner: Shape = (frame, light) => {
    straight(frame, "light", [0.0882, 0.0529, 0.6029, 0.3618], stops(light));
    const down = fading(frame, "light-down", true, (y) => bell(y, 0.33), allOver(frame, "light"));
    return fading(frame, "light-along", false, (x) => 0.28 + 0.72 * bell(x, 0.44), down);
};

const SHAPES: Readonly<Record<string, Shape>> = {
    corner,
    lamp(frame, light) {
        const { wide, high } = frame;
        const far = 1.9;
        const inside = stops(
            light,
            (at) => bell(at * far, 0.8),
            (at) => (at * far) / 0.95,
        );
        round(frame, "light", [wide / 2, 0, wide * 0.5 * far, high * 0.62 * far], inside);
        return allOver(frame, "light");
    },
    corners(frame, { colors, much }) {
        const { wide, high } = frame;
        const at = (nth: number) => STEPS.map((at) => stop(at, colors[nth], much[nth] * bell(at * 1.3, 0.5))).join("");
        round(frame, "light", [0, 0, wide * 1.3, (high / 0.8) * 1.3], at(0));
        round(frame, "light-end", [wide, high, wide * 1.3, (high / 0.8) * 1.3], at(1));
        return allOver(frame, "light") + allOver(frame, "light-end");
    },
    whole(frame, light) {
        straight(
            frame,
            "light",
            [0, 0, 1, 1],
            stops(light, () => 0.72),
        );
        return allOver(frame, "light");
    },
    horizon(frame, light) {
        straight(
            frame,
            "light",
            [0, 1, 0, 0],
            stops(
                light,
                () => 1,
                (at) => at / 0.5,
            ),
        );
        const down = fading(frame, "light-down", true, (y) => bell(1 - y, 0.46), allOver(frame, "light"));
        return fading(frame, "light-along", false, (x) => 0.62 + 0.38 * bell(x - 0.5, 0.42), down);
    },
};
