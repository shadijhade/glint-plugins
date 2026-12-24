// What a theme has stuck on its window, as far as a poster can have it: the theme's own drawings, and words.

import { middle } from "../color.ts";
import { placed, sizeOf } from "./drawings.ts";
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
}

/** All that is stuck on one `layer` of the window, which is in this room and has this ground. */
export function stickersOn(look: Look, layer: string, room: Room, ground: string): string {
    const all: Sticker[] = look.style.stickers ?? [];
    const drawn = all.filter(({ on = "files" }) => on === layer).map((one) => stuck(look, one, room, ground));
    return drawn.some(Boolean) ? clipped(look, `on-${layer}`, cornered(room, [0, 0, 0, 0]), drawn.join("")) : "";
}

function stuck(look: Look, one: Sticker, room: Room, ground: string): string {
    const { draw = "", at = "bottom-end", x = 24, y = 24, size = 120, strength = 100, turn = 0 } = one;
    const [, kind, name = ""] = /^(own|words):(.*)$/s.exec(draw) ?? [];
    const drawing: string | undefined = kind === "own" ? look.style.drawings?.[name] : undefined;
    if (!drawing && kind !== "words") return "";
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
