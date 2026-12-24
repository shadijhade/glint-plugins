// The glass that parts of a window can be made of: what is behind them, blurred and in stronger colors, with some of the
// part's own in it and a rim of light. The numbers are Glint's. How its edges bend what is behind them isn't drawn.

import { clipped, cornered, type Corners, filled, type Look, path } from "../../poster/look.ts";
import { type Room, shaded, shadow } from "../../poster/look.ts";
import type { Frame } from "./frame.ts";
import { BLACK, toward, WHITE } from "./tones.ts";

/** What of a window can be of glass: the toolbar, what lies in the title bar, a card beside the files, and theirs. */
type Part = "bar" | "field" | "panel" | "sheet";

/** Which of it is, where a theme has glass on so much. */
const OF: Readonly<Record<string, readonly Part[]>> = {
    floats: ["bar"],
    panels: ["bar", "field", "panel"],
    all: ["bar", "field", "panel", "sheet"],
};

/** What a kind of glass does: how far it blurs, and how much stronger colors are in it. */
interface Kind {
    readonly soft: number;
    readonly strong: number;
    /** How bright its rim is at the head, and how much light gathers at its foot. */
    readonly rim: number;
    readonly glow: number;
    /** What it makes of black and of white behind it, so that everything is read on it. */
    readonly light: readonly [number, number];
    readonly dark: readonly [number, number];
}
const KINDS: Readonly<Record<string, Kind>> = {
    clear: { soft: 1.3, strong: 1.4, rim: 0.65, glow: 0.1, light: [0.44, 1], dark: [0.03, 0.5] },
    soft: { soft: 3, strong: 1.95, rim: 0.58, glow: 0.14, light: [0.6, 1], dark: [0.05, 0.4] },
    thick: { soft: 7, strong: 2, rim: 0.58, glow: 0.09, light: [0.72, 1], dark: [0.07, 0.36] },
    acrylic: { soft: 15, strong: 1.4, rim: 0.1, glow: 0, light: [0.8, 1], dark: [0.09, 0.3] },
};
const kindOf = ({ style }: Look): Kind => KINDS[style.glassKind] ?? KINDS.soft;

/** How much red, green and blue there is in how light a color is. */
const LIGHT = [0.299, 0.587, 0.114];

/** The shadow of each part: how black it is in the light, how far down it falls, and how soft it is. */
const SHADOWS: Readonly<Record<Part, readonly [number, number, number]>> = {
    bar: [0.18, 6, 11],
    field: [0.08, 2, 5],
    panel: [0.14, 4, 9.7],
    sheet: [0.14, 4, 9.7],
};

/** How high the light at the foot of glass goes. */
const GLOWS = 34;

/** Whether a part of the window is made of glass, and whether any is. */
export const isGlass = ({ style }: Look, part: Part): boolean => (OF[style.glass] ?? []).includes(part);
export const hasGlass = ({ style }: Look): boolean => OF[style.glass] !== undefined;

/** How little is seen through what lies on glass: a card, or a bar from side to side. */
export const ON_GLASS = 0.55;

/** What a card with a file is filled with, which lets the glass be seen that it lies on. */
export const cardFill = (look: Look, color: string): string => filled(color, hasGlass(look) ? ON_GLASS : 1);

/**
 * A part that is of glass, with some of its `own` color. What the window has behind it is drawn by {@link behindGlass}. If
 * something else is there, it is covered here as far as this glass does that.
 */
export function glassIn(
    { look, hinted, panes }: Frame,
    part: Part,
    room: Room,
    corners: Corners,
    own: string,
    isOnWindow = true,
): string {
    hinted.add("the edges of glass, which bend what is behind them");
    const { light, dark, glow } = kindOf(look);
    const [darkest, lightest] = look.isDark ? dark : light;
    const covers = 1 - lightest + darkest;
    const way = cornered(room, corners);
    const shade = shadowOf(look, part, room, corners[0]);
    if (isOnWindow) panes.push({ way, shade });
    const deep = Math.min(GLOWS, room.high / 2) / room.high;
    const foot = shaded(look, [
        [1 - deep, WHITE, 0],
        [1 - deep / 2, WHITE, glow / 4],
        [1, WHITE, glow],
    ]);
    return (
        (isOnWindow ? "" : shade + path(way, filled(toward(BLACK, WHITE, darkest / covers), covers))) +
        path(way, filled(own, (look.style.glassTint ?? 30) / 100)) +
        (glow > 0 ? path(way, foot) : "") +
        rimOf(look, room, corners)
    );
}

/** The bright line round glass: the light comes from above, a little from the left, and gathers where it leaves. */
function rimOf(look: Look, { x, y, wide, high }: Room, corners: Corners): string {
    const { rim } = kindOf(look);
    const much = look.isDark ? rim * 0.78 : rim;
    const line = shaded(
        look,
        [
            [0, WHITE, much],
            [0.3, WHITE, much * 0.65],
            [0.7, WHITE, much * 0.7],
            [1, WHITE, Math.min(1, much * 1.5)],
        ],
        168,
    );
    const inner = { x: x + 0.5, y: y + 0.5, wide: wide - 1, high: high - 1 };
    const round = corners.map((corner) => Math.max(0, corner - 0.5)) as unknown as Corners;
    return path(cornered(inner, round), `fill="none" ${line.replace("fill", "stroke")}`);
}

/** The shadow of glass. It is never a hard one, which would be seen through it. */
function shadowOf(look: Look, part: Part, room: Room, round: number): string {
    const { style } = look;
    const [much, down, soft] = SHADOWS[part];
    const depth = style.depth === "hard" ? "soft" : style.depth;
    return shadow({ ...look, style: { ...style, depth } }, room, round, {
        soft: [much, much * 2, down, soft],
        deep: [much * 1.7, Math.min(0.8, much * 3.4), down * 1.6, soft * 1.6],
        hard: 0,
    });
}

/**
 * What is `behind` everything, and once more as it is seen through all parts of glass that lie on it. That takes a while
 * to be drawn, so it is done for all of them at once.
 */
export function behindGlass({ look, panes, wide, high }: Frame, behind: string): string {
    if (panes.length === 0) return behind;
    const { soft, strong, light, dark } = kindOf(look);
    const [darkest, lightest] = look.isDark ? dark : light;
    const range = lightest - darkest;
    const rows = LIGHT.map((_, at) => {
        const parts = LIGHT.map((much, of) => range * (much * (1 - strong) + (of === at ? strong : 0)));
        return [...parts, 0, darkest];
    });
    const values = [...rows.flat(), 0, 0, 0, 0, 1].map((value) => Math.round(value * 1e4) / 1e4).join(" ");
    look.defs.set("behind", `<g id="behind">${behind}</g>`);
    look.defs.set(
        "glass",
        `<filter id="glass" filterUnits="userSpaceOnUse" x="0" y="0" width="${wide}" height="${high}"` +
            ` color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${soft}"/>` +
            `<feColorMatrix values="${values}"/></filter>`,
    );
    const seen = `<g filter="url(#glass)"><use href="#behind"/></g>`;
    return (
        `<use href="#behind"/>${panes.map(({ shade }) => shade).join("")}` +
        clipped(look, "panes", panes.map(({ way }) => way).join(""), seen)
    );
}
