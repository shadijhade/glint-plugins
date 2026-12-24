// One drawing of a theme by itself, on its light and on its dark side: large enough to be judged, and as large as it is
// seen in a window.

import type { Named } from "../names.ts";
import { drawingFor, placed, sizeOf } from "../../poster/drawings.ts";
import { box, clipped, cornered, filled, lined, n, painted, path, type Room } from "../../poster/look.ts";
import type { Seen, Theme } from "../../theme.ts";
import { WORDS } from "./behind.ts";
import { type Frame, frameOf, lookIn, WINDOW } from "./frame.ts";
import { headIn as headOf } from "./head.ts";
import { layoutOf, writeAt } from "./layout.ts";
import { folderAt, pageAt, placeAt } from "./pictures.ts";
import { motifAt, wideOfMotif } from "./stickers.ts";
import type { Tone } from "./tones.ts";

/** How wide the picture is, and how far things are from its edges and from each other. */
const [WIDE, AIR] = [1040, 24];
/** How high a small drawing is where it is to be judged, and in a window, beside a file, a place and anything else. */
const LARGE = 176;
const SIZES = { file: [96, 48, 18], place: [24, 16], other: [96, 48, 24] };

/** What is drawn on one side, and how high that is. */
interface Half {
    readonly drawn: string;
    readonly high: number;
}

/** The drawing `name` of `theme`, on each side that has it. */
export function aloneIn(theme: Theme, sides: { light: Seen; dark: Seen }, name: string, named: Named) {
    const all = named.side ? [named.side] : (["light", "dark"] as const);
    const isBelow = named.use === "head";
    const wide = isBelow ? WIDE : WIDE / all.length;
    const halves = all.map((side) => {
        const frame = frameOf(theme, side === "dark", sides[side], wide, 0);
        const { drawn, high } = halfIn(frame, name, named);
        const defs = `<defs>${[...frame.look.defs.values()].join("")}</defs>`;
        // The two sides have the same names for what isn't the same in them.
        return { drawn: (defs + drawn).replace(/(\bid="|url\(#|href="#)/g, `$1${side}-`), high };
    });
    const [{ high }] = halves;
    const at = (nth: number) => (isBelow ? `0 ${n(nth * high)}` : `${n(nth * wide)} 0`);
    return {
        drawn: halves.map(({ drawn }, nth) => `<g transform="translate(${at(nth)})">${drawn}</g>`).join(""),
        room: { x: 0, y: 0, wide: WIDE, high: isBelow ? high * all.length : high },
    };
}

function halfIn(frame: Frame, name: string, named: Named): Half {
    if (named.use === "scene") return sceneIn(frame);
    if (named.use === "head") return headIn(frame);
    if (named.use === "pattern") return tilesIn(frame);
    return smallIn(frame, name, named);
}

/** The window's color on a side, as wide as the side is. */
const groundIn = ({ look, tones, wide }: Frame, high: number): string =>
    box(0, 0, wide, high, 0, painted(look, tones.window.fill));

/** A drawing in a room of its own, beyond which nothing of it is seen. */
const drawnIn = (frame: Frame, tone: Tone, name: string, room: Room, color = tone.accent): string => {
    const drawing = drawingFor(frame.look, name);
    if (!drawing) return "";
    return clipped(
        frame.look,
        name,
        cornered(room, [0, 0, 0, 0]),
        placed(lookIn(frame, tone), drawing, room, { name, color }),
    );
};

/** All of a scene. */
function sceneIn(frame: Frame): Half {
    const { look, tones, wide } = frame;
    const [across, down] = sizeOf(drawingFor(look, "scene") ?? "");
    const high = Math.min(WIDE, (wide * down) / across);
    const room = { x: 0, y: 0, wide, high };
    return { drawn: groundIn(frame, high) + drawnIn(frame, tones.window, "scene", room), high };
}

/**
 * All of a head, with marks under it: what only wide windows have room for, where the name is, which makes it paler,
 * and what is as it was drawn: its end, and in a small window also its start where the name is in the middle.
 */
function headIn(frame: Frame): Half {
    const { look, tones, wide } = frame;
    const [across, down] = sizeOf(drawingFor(look, "head") ?? "");
    const foot = Math.min(400, (wide * down) / across);
    const room = { x: 0, y: 0, wide, high: foot };
    const tone = tones.head ?? tones.files;
    const { quiet, accent } = tone;
    const inWindow = { ...frame, ...WINDOW };
    const head = headOf(inWindow, layoutOf(inWindow).files).room;
    // The drawing is as high as the head there, and ends where that does.
    const shown = head.high > 0 ? Math.min(wide, (foot * head.wide) / head.high) : 0;
    const isMiddle = look.style.headAlign === "center";
    const strong = shown * (isMiddle ? 0.5 - WORDS.center : 1 - WORDS.start);
    const under = (from: number, to: number, color: string, words: string) =>
        path(`M${n(from + 1)} ${n(foot + 5)}v5H${n(to - 1)}v-5`, lined(color, 1.5)) +
        writeAt(look, words, from + 3, foot + 20, { size: 10, color, room: to - from - 6 });
    const [start, end] = [wide - shown, wide - strong];
    const first = isMiddle ? start + strong : start;
    return {
        drawn:
            box(0, 0, wide, foot + 34, 0, filled(tone.ground)) +
            drawnIn(frame, tone, "head", room) +
            (start > 60 ? under(0, start, quiet, "only in wider windows") : "") +
            (isMiddle ? under(start, first, accent, "in full") : "") +
            under(first, end, quiet, "paler, behind the name") +
            under(end, wide, accent, "in full"),
        high: foot + 34,
    };
}

/** A pattern as it is laid all over the window, with all of its color. */
function tilesIn(frame: Frame): Half {
    const { look, tones, wide } = frame;
    const [across, down] = sizeOf(drawingFor(look, "pattern") ?? "");
    const high = 360;
    const tile = drawnIn(
        frame,
        tones.window,
        "pattern",
        { x: 0, y: 0, wide: across, high: down },
        look.seen.patternColor,
    );
    const size = `width="${n(across)}" height="${n(down)}" patternUnits="userSpaceOnUse"`;
    look.defs.set("tile", `<pattern id="tile" ${size}>${tile}</pattern>`);
    return { drawn: groundIn(frame, high) + box(0, 0, wide, high, 0, 'fill="url(#tile)"'), high };
}

/** A small drawing in each size that it has somewhere. */
function smallIn(frame: Frame, name: string, { use, kind = "" }: Named): Half {
    const { look, tones, wide } = frame;
    const tone = use === "place" ? tones.rail : tones.files;
    const motif = { kind: "own", name } as const;
    const put = (x: number, y: number, size: number): string => {
        if (use === "folder") return folderAt(frame, tone, x, y, size, name);
        if (use === "file") return pageAt(frame, tone, x, y, size, kind);
        if (use === "place") return placeAt(frame, tone, x, y, size, kind);
        const spot = { x: x + wideOfMotif(frame, motif, size) / 2, y: y + size / 2, high: size, color: tone.accent };
        return motifAt(frame, tone, motif, spot);
    };
    const shape = use === "sticker" ? wideOfMotif(frame, motif, 1) : 1;
    // One that is much wider than high still leaves room for the small ones.
    const large = Math.min(LARGE, (wide * 0.5) / shape);
    const sizes = [large, ...SIZES[use === "folder" || use === "file" ? "file" : use === "place" ? "place" : "other"]];
    const high = LARGE + AIR * 2;
    let x = AIR;
    const all = sizes.map((size) => {
        const [from, top] = [x, AIR + LARGE - size];
        x += size * shape + AIR;
        if (x > wide) return "";
        const words =
            size === large ? "" : writeAt(look, String(size), from, high - 12, { size: 10, color: tone.quiet });
        return put(from, top, size) + words;
    });
    // Folders and files lie on the sheet, and all others on the window.
    const ground = use === "folder" || use === "file" ? tone.ground : tone.round;
    return { drawn: box(0, 0, wide, high, 0, filled(ground)) + all.join(""), high };
}
