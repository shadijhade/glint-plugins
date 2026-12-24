// What a theme has stuck on its window, and its mark: its own drawings, signs, emoji and words. Of a drawing that comes
// with Glint only the place and the size are seen.

import { colorsOf, middle } from "../../color.ts";
import { hasRoom, keptClear } from "../../kept.ts";
import { drawingFor, placed, sizeOf } from "../../poster/drawings.ts";
import { clipped, cornered, lined, moved, n, path, type Room } from "../../poster/look.ts";
import { say, wideOf } from "../../poster/words.ts";
import { type Frame, lookIn } from "./frame.ts";
import { strokesOf } from "./pictures.ts";
import type { Tone } from "./tones.ts";

/** What can be stuck somewhere: a drawing of the theme's own or of Glint's, a sign, an emoji or words. */
interface Motif {
    readonly kind: "own" | "art" | "sign" | "emoji" | "words";
    readonly name: string;
}

/** What `said` stands for in a theme. */
export function motifOf(said: unknown): Motif | undefined {
    if (typeof said !== "string" || said === "") return undefined;
    const [, kind, name] = /^(own|art|words):(.*)$/s.exec(said) ?? [];
    if (kind) return { kind: kind as Motif["kind"], name };
    return { kind: /^[a-z][a-z\d-]*$/.test(said) ? "sign" : "emoji", name: said };
}

/** How wide `motif` is where it is so `high`. */
export function wideOfMotif({ look }: Frame, { kind, name }: Motif, high: number): number {
    if (kind === "words") return wideOf(name, look.theme.headFont ?? look.theme.font) * high * 0.8;
    const drawing = kind === "own" ? drawingFor(look, name) : undefined;
    const [wide, own] = drawing ? sizeOf(drawing) : [1, 1];
    return (high * wide) / own;
}

/** Where a motif is: its middle, and how high it is. */
interface Spot {
    readonly x: number;
    readonly y: number;
    readonly high: number;
    readonly color: string;
}

/** `motif` with its middle at a spot, on a part of the window in the colors of `tone`. */
export function motifAt(frame: Frame, tone: Tone, motif: Motif, { x, y, high, color }: Spot): string {
    const { look, hinted } = frame;
    const { kind, name } = motif;
    if (kind === "words") {
        const font = look.theme.headFont ?? look.theme.font;
        return say(name, x, y + high * 0.3, { size: high * 0.8, color, font, at: "middle" });
    }
    if (kind === "emoji") {
        const size = high * 0.78;
        return say(name, x, y + size * 0.36, { size, color, font: "Segoe UI Emoji", at: "middle" });
    }
    const wide = wideOfMotif(frame, motif, high);
    const room = { x: x - wide / 2, y: y - high / 2, wide, high };
    const drawing = kind === "own" ? drawingFor(look, name) : undefined;
    if (drawing) return placed(lookIn(frame, tone), drawing, room, { name: `${tone.id}-stuck-${name}`, color });
    const strokes = kind === "sign" && strokesOf(name);
    if (strokes) {
        const way = path(strokes, `${lined(color, 2)} stroke-linecap="round" stroke-linejoin="round"`);
        return moved(room.x, room.y, high / 24, way);
    }
    if (kind === "own") return "";
    hinted.add(`${kind === "art" ? "the drawing" : "the sign"} "${name}" (a dashed frame stands in its place)`);
    const frameOf = `rx="${n(high * 0.12)}" ${lined(color, 1.5, 0.6)} stroke-dasharray="5 4"`;
    return (
        `<rect x="${n(room.x)}" y="${n(room.y)}" width="${n(room.wide)}" height="${n(room.high)}" ${frameOf}/>` +
        (high >= 48 ? say(name, x, y + 4, { size: Math.min(12, high / 6), color, at: "middle" }) : "")
    );
}

/** What there is of a sticker where a theme says nothing. */
const STUCK = {
    draw: "",
    on: "files",
    at: "bottom-end",
    x: 24,
    y: 24,
    size: 120,
    turn: 0,
    flip: false,
    color: "accent",
    strength: 100,
    moves: "still",
    room: 0,
    keepsClear: false,
};

/** Whether a sticker is among those that are asked for. */
type Which = (one: { readonly moves?: string }) => boolean;

/** All that is stuck on one layer of the window, which is in this room and has the colors of `tone`: `which` of it. */
export function stuckIn(frame: Frame, layer: string, room: Room, tone: Tone, which: Which = () => true): string {
    // What goes out of a header is on that as well.
    return stuckOn(frame, layer === "head" ? ["head", "breakout"] : [layer], room, room, tone, which);
}

/** How much of the top and of the foot of the sidebar nothing is on but a sticker. */
export function clearIn(frame: Frame, sidebar: Room): { top: number; foot: number } {
    const all: Partial<typeof STUCK>[] = frame.look.style.stickers ?? [];
    return keptClear(all, sidebar, (one) => boxOf(frame, one)?.high ?? 0);
}

/** The box that holds all of a sticker once it is turned, and how far it is turned. Without anything to draw there is none. */
function boxOf(frame: Frame, said: Partial<typeof STUCK>): { wide: number; high: number; turn: number } | undefined {
    const { draw, size, turn } = { ...STUCK, ...said };
    const motif = motifOf(draw);
    if (!motif) return undefined;
    const own = wideOfMotif(frame, motif, size);
    if (["emoji", "words"].includes(motif.kind)) return { wide: own, high: size, turn: 0 };
    const angle = (turn * Math.PI) / 180;
    const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
    return { wide: own * cos + size * sin, high: own * sin + size * cos, turn };
}

/** What goes out over the top of the header, which is `room`: the part of it that is over that. */
export function outOfHead(frame: Frame, room: Room, tone: Tone): string {
    return stuckOn(frame, ["breakout"], room, { ...room, y: 0, high: room.y }, tone, () => true);
}

/**
 * `which` stickers there are on `layers` of the window, each in its place in `room`, and as much of them as there is
 * within `seen`.
 */
function stuckOn(frame: Frame, layers: readonly string[], room: Room, seen: Room, tone: Tone, which: Which): string {
    const all: Partial<typeof STUCK>[] = frame.look.style.stickers ?? [];
    const asked = all.filter((one) => layers.includes(one.on ?? STUCK.on) && which(one));
    const drawn = asked.map((one) => stuck(frame, one, room, tone));
    if (!drawn.some(Boolean)) return "";
    const id = room === seen ? layers[0] : `over-${layers[0]}`;
    return clipped(frame.look, `on-${id}`, cornered(seen, [0, 0, 0, 0]), drawn.join(""));
}

function stuck(frame: Frame, said: Partial<typeof STUCK>, room: Room, tone: Tone): string {
    const { draw, at, x, y, size, flip, color, strength } = { ...STUCK, ...said };
    const [motif, box] = [motifOf(draw), boxOf(frame, said)];
    if (!motif || !box || strength === 0 || !hasRoom(said, room, box.high)) return "";
    const { wide, high, turn } = box;
    const left = room.x + along(room.wide, wide, x, at.endsWith("start"), at.endsWith("end"));
    const top = room.y + along(room.high, high, y, at.startsWith("top"), at.startsWith("bottom"));
    // What is far outside is left out, as a picture with it would have to be drawn in parts that are too large.
    const isSeen = left < room.x + room.wide && left + wide > room.x && top < room.y + room.high && top + high > room.y;
    if (!isSeen) return "";
    const [middleX, middleY] = [left + wide / 2, top + high / 2];
    const ink = colorIn(frame, tone, color);
    const drawn = motifAt(frame, tone, motif, { x: middleX, y: middleY, high: size, color: ink });
    const turned = turn ? `rotate(${n(turn)} ${n(middleX)} ${n(middleY)})` : "";
    const isFlipped = flip && !["emoji", "words"].includes(motif.kind);
    const flipped = isFlipped ? `translate(${n(middleX * 2)} 0) scale(-1 1)` : "";
    const move = turned || flipped ? ` transform="${turned}${flipped}"` : "";
    const pale = strength < 100 ? ` opacity="${strength / 100}"` : "";
    return move || pale ? `<g${pale}${move}>${drawn}</g>` : drawn;
}

/** Where something so long begins in a room: `far` from the room's start, from its end, or past its middle. */
const along = (room: number, long: number, far: number, isStart: boolean, isEnd: boolean): number =>
    isStart ? far : isEnd ? room - long - far : (room - long) / 2 + far;

/** The color that a sticker says: one of the theme's by its name, or one of its own. */
function colorIn(frame: Frame, tone: Tone, said: string): string {
    if (/^#[\da-f]{6}$/i.test(said)) return said;
    const { seen } = lookIn(frame, tone);
    if (said === "second") return colorsOf(seen.accent)[1] ?? colorsOf(seen.glow)[1] ?? seen.folder;
    return middle(seen[said] ?? seen.accent);
}
