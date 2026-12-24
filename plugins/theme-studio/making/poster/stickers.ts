// What a theme has stuck on its window, as far as a poster can have it: the theme's own drawings, and words.

import { middle } from "../color.ts";
import { hasRoom, keptClear } from "../kept.ts";
import { drawingFor, placed, sizeOf } from "./drawings.ts";
import { clipped, cornered, inkOf, type Look, n, type Room } from "./look.ts";
import { say, wideOf } from "./words.ts";

/** One of them, as the theme says it. */
interface Sticker {
    /** "own:" and the name of a drawing, or "words:" and the words. */
    draw?: string;
    on?: string;
    /** Which corner or side of its layer it is at, and how far from there. */
    at?: string;
    x?: number;
    y?: number;
    size?: number;
    turn?: number;
    flip?: boolean;
    color?: string;
    strength?: number;
    /** How wide its layer has to be for it to be there. */
    room?: number;
    /** Whether the sidebar's rows end over it, or begin under it. */
    keepsClear?: boolean;
}

/**
 * All that is stuck on one `layer` of the window, which is in this room and has this ground. `scale` is how large the
 * layer is beside the real one.
 */
export function stickersOn(look: Look, layer: string, room: Room, ground: string, scale = 1): string {
    // What goes out of a header is on that as well.
    return stuckOn(look, layer === "head" ? ["head", "breakout"] : [layer], room, room, { ground, scale });
}

/** How much of the top and of the foot of the sidebar nothing is on but a sticker. */
export const clearIn = (look: Look, sidebar: Room): { top: number; foot: number } =>
    keptClear((look.style.stickers ?? []).filter(isDrawn(look)), sidebar, ({ size = 120 }: Sticker) => size);

/** Whether a poster has a sticker: it knows the theme's own drawings, and words. */
const isDrawn =
    (look: Look) =>
    ({ draw = "" }: Sticker): boolean =>
        draw.startsWith("words:") || (draw.startsWith("own:") && drawingFor(look, draw.slice(4)) !== undefined);

/** What goes out over the top of the header, which is `room`: the part of it that is over that. */
export function outOfHead(look: Look, room: Room, ground: string, scale: number): string {
    return stuckOn(look, ["breakout"], room, { ...room, y: 0, high: room.y }, { ground, scale });
}

/** What the stickers of a layer are on: its color, and how large it is beside the real one. */
interface Under {
    ground: string;
    scale: number;
}

/** The stickers on `layers`, each in its place in `room`, and as much of them as there is within `seen`. */
function stuckOn(look: Look, layers: readonly string[], room: Room, seen: Room, under: Under): string {
    const all: Sticker[] = look.style.stickers ?? [];
    const drawn = all.filter(({ on = "files" }) => layers.includes(on)).map((one) => stuck(look, one, room, under));
    if (!drawn.some(Boolean)) return "";
    const id = room === seen ? layers[0] : `over-${layers[0]}`;
    return clipped(look, `on-${id}`, cornered(seen, [0, 0, 0, 0]), drawn.join(""));
}

function stuck(look: Look, one: Sticker, room: Room, { ground, scale }: Under): string {
    const { draw = "", at = "bottom-end", strength = 100, turn = 0 } = one;
    const [x, y, size] = [one.x ?? 24, one.y ?? 24, one.size ?? 120].map((much) => much * scale);
    const [, kind, name = ""] = /^(own|words):(.*)$/s.exec(draw) ?? [];
    const drawing = kind === "own" ? drawingFor(look, name) : undefined;
    if ((!drawing && kind !== "words") || !hasRoom(one, room, size)) return "";
    const font = look.theme.headFont;
    const [across, down] = drawing ? sizeOf(drawing) : [wideOf(name, font) * 0.8, 1];
    const wide = (size * across) / down;
    const left = room.x + along(room.wide, wide, x, at.endsWith("start"), at.endsWith("end"));
    const top = room.y + along(room.high, size, y, at.startsWith("top"), at.startsWith("bottom"));
    const color = colorOf(look, one.color ?? "accent", ground);
    const drawn = drawing
        ? placed(look, drawing, { x: left, y: top, wide, high: size }, { name: `stuck-${name}`, color })
        : say(name, left, top + size * 0.79, { size: size * 0.8, color, font });
    const turned = turn ? `rotate(${n(turn)} ${n(left + wide / 2)} ${n(top + size / 2)})` : "";
    const flipped = one.flip ? `translate(${n(left * 2 + wide)} 0) scale(-1 1)` : "";
    const move = turned || flipped ? ` transform="${turned}${flipped}"` : "";
    const pale = strength < 100 ? ` opacity="${strength / 100}"` : "";
    return move || pale ? `<g${pale}${move}>${drawn}</g>` : drawn;
}

/** Where something so long begins in a room: `far` from the room's start, from its end, or past its middle. */
const along = (room: number, long: number, far: number, isStart: boolean, isEnd: boolean): number =>
    isStart ? far : isEnd ? room - long - far : (room - long) / 2 + far;

/** The color that a sticker says: one of the theme's by its name, or one of its own. */
function colorOf(look: Look, said: string, ground: string): string {
    if (said === "text") return inkOf(look, ground);
    return /^#[\da-f]{6}$/i.test(said) ? said : middle(look.seen[said] ?? look.seen.accent);
}
