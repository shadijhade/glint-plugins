// What is behind a window: its color, its light, the scene and the pattern. Where there are words over a drawing it
// gives way to them, as far as it has to, just as in Glint.

import { contrast, light } from "../../color.ts";
import { MAKERS, usual } from "../../drawn/index.ts";
import { drawingFor, placed, sizeOf } from "../../poster/drawings.ts";
import { box, lined, n, painted, path, type Room } from "../../poster/look.ts";
import { type Frame, lookIn } from "./frame.ts";
import { BLACK, type Tone } from "./tones.ts";

/** In how many steps of light it is said how much of a veil there is. */
const LIGHTS = 48;
/**
 * How much of a head gives way to its words at the most: from its start, or from its middle to both sides, and how soft
 * that ends.
 */
export const WORDS = { start: 0.66, center: 0.36, soft: 0.027 };

/** The room of a head, and how much of its width gives way to its words: from its start, or from its middle to each side. */
export interface Worded extends Room {
    readonly far: number;
}

/** How much of a head gives way to words that go over such a share of it. Glint tells that in sixteenths. */
export function farFor(isMiddle: boolean, share: number): number {
    const beyond = 0.06;
    return Math.min(isMiddle ? WORDS.center : WORDS.start, Math.ceil(share * 16) / 16 + beyond);
}

/** A line of words on a head, which what is stuck there gives way to. */
export interface Line extends Room {
    readonly color: string;
}

/** How well a line has to be read where something is stuck behind it, and how soft that ends beside it and over it. */
const OVER = { least: 3.5, across: 0.08, down: 12 };
/** How much of the air between a line and the edge of its head may be soft. */
const OF_AIR = 0.66;

/** The gray that gives so much light, from 0 to 1. */
const grayOf = (much: number): number => (much <= 0.0031308 ? much * 12.92 : 1.055 * much ** (1 / 2.4) - 0.055);

/** The color of words, and the contrast that they need. */
type Said = readonly [color: string, least: number];

/**
 * How much of a veil there is over what is so light, from the darkest to the lightest, for words to be read on it. The
 * further something is from the ground, the more it gives way. So a red stays red, and what is plainer than the rest
 * stays so.
 */
function sharesOver(ground: string, said: readonly Said[]): { isLight: boolean; shares: number[] } {
    const seen = light(ground);
    const isLight = light(said[0][0]) <= seen;
    const roomFor = ([color, least]: Said) => {
        const much = light(color) + 0.05;
        return isLight ? seen + 0.05 - much * least : much / least - 0.05;
    };
    const space = Math.max(0.001, Math.min(...said.map(roomFor)));
    const most = isLight ? space : Math.max(space, seen);
    const free = isLight ? 0.45 * most : Math.max(0.45 * most, Math.min(seen, 0.85 * most));
    const rest = Math.max(most - free, 1e-6);
    const all = Math.max((isLight ? seen : 1) - free, rest);
    const bend = rest / Math.max(all - rest, 1e-6);
    const shares = Array.from({ length: LIGHTS + 1 }, (_, step) => {
        const much = step / LIGHTS;
        const far = isLight ? seen - much : much;
        if (far <= free) return 0;
        const along = (far - free) / all;
        const left = ((rest * along * (1 + bend)) / (along + bend) + free) / far;
        return 1 - (isLight ? left : grayOf(much * left) / grayOf(much));
    });
    return { isLight, shares };
}

/** Where something gives way: all of a room, or a part of it, and how soft that ends at its sides and over it. */
interface Veil {
    readonly ground: string;
    readonly said: readonly Said[];
    readonly room: Room;
    readonly part?: Room & { readonly soft: readonly [across: number, down: number] };
}

/** `drawn` on this `ground`, where it gives way to words in the colors of `tone`: all over the window, or in a head. */
export function veiled(frame: Frame, drawn: string, id: string, ground: string, tone: Tone, head?: Worded): string {
    const said = [
        [tone.text, 4.5],
        [tone.quiet, 3],
    ] as const;
    if (!head)
        return veil(frame, drawn, id, { ground, said, room: { x: 0, y: 0, wide: frame.wide, high: frame.high } });
    const { x, wide, far } = head;
    const [from, to] = frame.look.style.headAlign === "center" ? [0.5 - far, 0.5 + far] : [-1, far];
    const part = { ...head, x: x + wide * from, wide: wide * (to - from), soft: [wide * WORDS.soft, 0] } as const;
    return veil(frame, drawn, id, { ground, said, room: head, part });
}

/** `drawn` on the `room` of a head, which has the colors of `tone`: it gives way to each of these `lines`, and nowhere else. */
export function underLines(frame: Frame, drawn: string, tone: Tone, room: Room, lines: readonly Line[]): string {
    return lines.reduce((seen, line, nth) => {
        const air = (most: number, before: number, after: number) => {
            return Math.max(0, Math.min(most, before * OF_AIR, after * OF_AIR));
        };
        const [before, after] = [line.x - room.x, room.x + room.wide - line.x - line.wide];
        const [over, under] = [line.y - room.y, room.y + room.high - line.y - line.high];
        const [across, down] = [air(room.wide * OVER.across, before, after), air(OVER.down, over, under)];
        const part = {
            x: line.x - across / 2,
            y: line.y - down / 2,
            wide: line.wide + across,
            high: line.high + down,
            soft: [across / 4, down / 4],
        } as const;
        return veil(frame, seen, `line-${nth}`, { ground: tone.ground, said: [[line.color, OVER.least]], room, part });
    }, drawn);
}

/** `drawn`, where it gives way as a veil says. */
function veil({ look, wide, high }: Frame, drawn: string, id: string, { ground, said, room, part }: Veil): string {
    const { isLight, shares } = sharesOver(ground, said);
    const [across, down] = part?.soft ?? [0, 0];
    // What is softened takes in what is beside it, so there has to be more before the start of the room than is seen.
    const more = across * 3;
    const words = part
        ? `<feFlood x="${n(part.x)}" y="${n(part.y)}" width="${n(part.wide)}" height="${n(part.high)}"/>` +
          `<feGaussianBlur x="0" y="0" width="${n(wide)}" height="${n(high)}" stdDeviation="${n(across)} ${n(down)}"/>` +
          `<feComposite in2="much" operator="in" result="much"/>`
        : "";
    const at = `x="${n(room.x - more)}" y="${n(room.y)}" width="${n(room.wide + more)}" height="${n(room.high)}"`;
    const table = shares.map((share) => Math.round(share * 1000) / 1000).join(" ");
    const mixes = isLight ? ` color-interpolation-filters="linearRGB"` : "";
    look.defs.set(
        `${id}-veil`,
        `<filter id="${id}-veil" filterUnits="userSpaceOnUse" ${at} color-interpolation-filters="sRGB">` +
            `<feFlood flood-color="${ground}" result="ground"/>` +
            `<feComposite in="SourceGraphic" in2="ground" result="seen"/>` +
            `<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .2126 .7152 .0722 0 0"` +
            ` color-interpolation-filters="linearRGB"/>` +
            `<feComponentTransfer result="much"><feFuncA type="table" tableValues="${table}"/></feComponentTransfer>` +
            words +
            `<feFlood flood-color="${isLight ? ground : BLACK}"/><feComposite in2="much" operator="in"/>` +
            `<feComposite in2="seen"${mixes} result="read"/>` +
            `<feComposite in="ground" in2="SourceGraphic" operator="out" result="rest"/>` +
            `<feComposite in="read" in2="rest" operator="arithmetic" k2="1" k3="-1"/></filter>`,
    );
    return `<g filter="url(#${id}-veil)">${drawn}</g>`;
}

// ---------------------------------------------------------------------------------------------------------- Scene

/** The Studio's drawing that is most like each of Glint's own scenes, which a plugin has no files of. */
const LIKE: Readonly<Record<string, string>> = {
    peaks: "mountains",
    dunes: "dunes",
    forest: "mountains",
    meadow: "hills",
    sea: "waves",
    reef: "waves",
    clouds: "hills",
    blossom: "leaves",
    city: "city",
    rooftops: "city",
    planets: "orbits",
    sunset: "dunes",
    rays: "bauhaus",
    shapes: "bauhaus",
    ribbons: "flow",
    circuit: "metro",
};

/** The scene of the theme: its own drawing, or one that is like Glint's. */
function sceneOf(frame: Frame): string | undefined {
    const { look, hinted } = frame;
    const { scene, sceneStrength } = look.style;
    if (scene === "none" || sceneStrength === 0) return undefined;
    if (scene === "own") return drawingFor(look, "scene");
    const maker = MAKERS.find(({ id }) => id === LIKE[scene]);
    if (!maker) return undefined;
    hinted.add(`Glint's own scene "${scene}" (another drawing stands in its place)`);
    return maker.draw({ use: "scene", seed: 7, values: usual(maker) });
}

/** The scene over all of a room, and the part `above` of what there is no room for is cut off at its top. */
export function sceneIn(frame: Frame, tone: Tone, room: Room, above: number, head?: Worded): string {
    const scene = sceneOf(frame);
    if (!scene) return "";
    const [wide, high] = sizeOf(scene);
    const scale = Math.max(room.wide / wide, room.high / high);
    const [across, down] = [wide * scale, high * scale];
    const place = {
        x: room.x + (room.wide - across) / 2,
        y: room.y - (down - room.high) * above,
        wide: across,
        high: down,
    };
    const ground = head ? tone.ground : tone.round;
    const drawn = placed(lookIn(frame, tone), scene, place, { name: `scene-${tone.id}`, color: tone.accent });
    const much = frame.look.style.sceneStrength / 100;
    return `<g opacity="${much}">${veiled(frame, drawn, `scene-${tone.id}`, ground, tone, head)}</g>`;
}

// -------------------------------------------------------------------------------------------------------- Pattern

/** Glint's own patterns: how large a tile is, its strokes, how thick they are, and how plain. */
const PATTERNS: Readonly<
    Record<string, readonly [wide: number, high: number, way: string, thick: number, much: number]>
> = {
    dots: [20, 20, "M10 10h.01", 2.2, 0.32],
    grid: [24, 24, "M0 .5H24M.5 0V24", 1, 0.2],
    lines: [4, 4, "M0 .5H4", 1, 0.14],
    hatch: [10, 10, "M-1 11L11 -1M-1 1L1 -1M9 11L11 9", 1, 0.14],
    crosses: [40, 40, "M6 10h8M10 6v8M26 30h8M30 26v8", 1, 0.32],
    checks: [48, 48, "M12 0V24M36 24V48", 24, 0.07],
    waves: [
        48,
        32,
        "M0 24a24 24 0 0 1 48 0M7 24a17 17 0 0 1 34 0M14 24a10 10 0 0 1 20 0" +
            "M-24 8a24 24 0 0 1 48 0M-17 8a17 17 0 0 1 34 0M24 8a24 24 0 0 1 48 0M31 8a17 17 0 0 1 34 0",
        1,
        0.16,
    ],
    honeycomb: [34, 60, "M0 10L17 0L34 10M0 10V30L17 40L34 30V10M17 40V60", 1, 0.18],
    hills: [
        160,
        120,
        "M0 30Q40 0 80 30T160 30M0 54Q40 24 80 54T160 54M0 78Q40 48 80 78T160 78M0 102Q40 72 80 102T160 102",
        1,
        0.2,
    ],
    stars: [90, 90, "M12 20h.01M40 8h.01M70 34h.01M28 62h.01M58 78h.01M82 66h.01M8 84h.01M50 46h.01", 1.8, 0.7],
    leaves: [
        90,
        90,
        "M12 34C22 14 40 14 52 26C40 42 22 44 12 34ZM8 36L52 26M54 76C64 62 78 62 86 70C78 82 64 84 54 76Z",
        1,
        0.24,
    ],
    confetti: [60, 60, "M10 12l7 4M40 8l-3 7M52 34l7-3M20 40l2 7M34 52h7M6 56h.01M30 26h.01", 3, 0.6],
};
/** The patterns that are drawn here with so few strokes that they aren't quite Glint's. */
const ROUGH = ["hills", "stars", "leaves", "confetti"];
/** No tile of a pattern is larger. */
const LARGEST = 1600;

/** The pattern all over a part of the window in the colors of `tone`, with `share` of its strength. */
export function patternIn(frame: Frame, tone: Tone, share: number): string {
    const { look, wide, high, hinted } = frame;
    const { pattern, patternStrength } = look.style;
    const much = (patternStrength / 100) * share;
    if (pattern === "none" || much <= 0) return "";
    const id = `tile-${tone.id}`;
    const all = box(0, 0, wide, high, 0, `fill="url(#${id})"`);
    const size = (across: number, down: number) =>
        `<pattern id="${id}" width="${n(across)}" height="${n(down)}" patternUnits="userSpaceOnUse">`;
    if (pattern === "own") {
        const own = drawingFor(look, "pattern");
        if (!own) return "";
        const [across, down] = sizeOf(own).map((side) => Math.min(side, LARGEST));
        const color = look.seen.patternColor;
        const drawn = placed(lookIn(frame, tone), own, { x: 0, y: 0, wide: across, high: down }, { name: id, color });
        look.defs.set(id, `${size(across, down)}${drawn}</pattern>`);
        const ground = tone.id === "window" ? tone.round : tone.ground;
        return `<g opacity="${n(much)}">${veiled(frame, all, id, ground, tone)}</g>`;
    }
    const [across, down, way, thick, plain] = PATTERNS[pattern] ?? PATTERNS.dots;
    if (ROUGH.includes(pattern)) hinted.add(`the pattern "${pattern}" (here it is only like Glint's)`);
    const ends = thick > 3 ? "butt" : "round";
    const color = look.seen.patternColor;
    const stroke = `${lined(color, thick, Math.min(1, plain))} stroke-linecap="${ends}"`;
    look.defs.set(id, `${size(across, down)}${path(way, stroke)}</pattern>`);
    return `<g opacity="${n(much)}">${all}</g>`;
}

/** What is behind all of the window: its color. */
export function groundIn({ look, tones, wide, high }: Frame): string {
    return box(0, 0, wide, high, 0, painted(look, tones.window.fill));
}

/** The line that Windows draws round a window: its own, or one as plain as the theme's lines are. */
export function edgeIn({ look, tones, wide, high }: Frame, round: number): string {
    const { lines } = look.style;
    if (lines === "none") return "";
    const { round: ground, line } = tones.window;
    const usual = contrast(ground, "#ffffff") > 3 ? lined("#ffffff", 1, 0.14) : lined(BLACK, 1, 0.16);
    const paint = lines === "soft" ? usual : lined(line[0], 1, line[1]);
    return box(0.5, 0.5, wide - 1, high - 1, Math.max(0, round - 0.5), paint);
}
