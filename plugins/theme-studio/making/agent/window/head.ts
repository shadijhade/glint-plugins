// The head over the files: the folder's name and its picture, what is behind them, and how much there is of each kind.

import { drawingFor, placed, sizeOf } from "../../poster/drawings.ts";
import { box, clipped, cornered, disc, filled, painted, type Room, roundOf, shaded } from "../../poster/look.ts";
import { farFor, type Line, sceneIn, underLines, veiled, type Worded } from "./behind.ts";
import { type Frame, lookIn } from "./frame.ts";
import { kindOn } from "./hues.ts";
import { behindHead, hasBanner, pillOf, sheetRound, weightsOf, wideIn, writeAt } from "./layout.ts";
import { folderAt, signAt } from "./pictures.ts";
import { fillWith, lain, lineRound } from "./shapes.ts";
import { outOfHead, stuckIn } from "./stickers.ts";
import { type Tone, washIn } from "./tones.ts";

/** How large the parts of a head are: the picture, the name and its line, the facts, and the air round them. */
interface Size {
    readonly picture: number;
    readonly title: number;
    readonly line: number;
    readonly facts: number;
    readonly over: number;
    readonly under: number;
    readonly gap: number;
}
const SIZES: Readonly<Record<string, Size>> = {
    small: { picture: 24, title: 17, line: 24, facts: 12, over: 8, under: 6, gap: 6 },
    regular: { picture: 40, title: 22, line: 28, facts: 12, over: 14, under: 8, gap: 10 },
    large: { picture: 52, title: 30, line: 36, facts: 12, over: 18, under: 10, gap: 12 },
    huge: { picture: 72, title: 44, line: 52, facts: 14, over: 26, under: 12, gap: 16 },
    poster: { picture: 96, title: 72, line: 80, facts: 14, over: 26, under: 14, gap: 16 },
};
const HEFT: Readonly<Record<string, number>> = { thin: 300, regular: 400, semibold: 600, heavy: 900 };

/** The kinds that a head counts: what each is called, how many there are, and the kind that has its color. */
const FACTS = [
    ["Folders", 3, "folder"],
    ["Documents", 3, "document"],
    ["Images", 1, "image"],
    ["Videos", 1, "video"],
    ["Audio", 1, "audio"],
    ["Archives", 1, "archive"],
    ["Code and text", 1, "code"],
] as const;

/** How far down a scene its heart is, which a head shows that has the scene behind it. */
const HEARTS: Readonly<Record<string, number>> = { planets: 0.35, clouds: 0.35, own: 0.5, sunset: 0.5, rays: 0.5 };

/** The head at the top of a room, and where it ends. */
interface Head {
    drawn: string;
    /** What goes out over its top. */
    out: string;
    foot: number;
    room: Room;
}

/** Draws the head at the top of a room. */
export function headIn(frame: Frame, { x: from, y, wide }: Room): Head {
    const { look, tones } = frame;
    const { style, theme } = look;
    if (style.head === "hidden") return { drawn: "", out: "", foot: y, room: { x: from, y, wide, high: 0 } };
    const cover = behindHead(look);
    const tone = tones.head ?? tones.files;
    const isSmall = style.head === "small";
    const { picture, title: most, line, facts, over, under, gap } = SIZES[style.head] ?? SIZES.regular;
    const isMiddle = style.headAlign === "center";
    // In the middle all of it is one under the other, but for the smallest, which stays on its line.
    const isStacked = isMiddle && !isSmall;
    const block = isSmall ? line : line + facts + 4;
    const chips = style.headChips ? 40 : 0;
    const tall = isStacked
        ? (style.headPicture ? picture + 8 : 0) + block + chips
        : Math.max(style.headPicture ? picture + 4 : 0, block, 32);
    // A card has some of the sheet round it.
    const [side, above, below] = cover === "card" ? [8, 8, 4] : [0, 0, 0];
    const high = over + tall + (style.headBand ? gap + 2 : 0) + under;
    const room = { x: from + side, y: y + above, wide: wide - side * 2, high };

    const name = { upper: "STUDIO", lower: "studio" }[style.headCase as string] ?? "Studio";
    const said = "3 folders \u00b7 8 files \u00b7 70.2 MB";
    const [weight] = weightsOf(look);
    const heft = Math.max(HEFT[style.headWeight], Math.min(700, HEFT[style.headWeight] + weight - 400));
    const font = theme.headFont ?? theme.font;
    // As large as such a head has it, or as there is room for all of it.
    const portion = isMiddle ? (cover === "scene" ? 0.58 : 0.8) : 0.62;
    const space = (wide - (style.headPicture ? picture + 40 : 24)) * portion;
    const size = most <= 22 ? most : Math.max(22, most * Math.min(1, space / wideIn(look, name, most, heft, font)));
    const nameWide = wideIn(look, name, size, heft, font);
    const factsWide = wideIn(look, said, facts);
    const words = isSmall ? nameWide + 10 + factsWide : Math.max(nameWide, factsWide);
    const before = style.headPicture ? picture + 27 : 0;
    // A head that is one line has words all over it.
    const share = isStacked ? words / 2 : 12 + before + words;
    const head = { ...room, far: isSmall ? 2 : farFor(isStacked, share / room.wide) };
    const [start, end, top] = [room.x + 12, room.x + room.wide - 12, room.y + over];
    const middle = isStacked ? (start + end) / 2 : top + tall / 2;
    const left = isMiddle && !isStacked ? Math.max(start, start + (end - start - before - words) / 2 - 12) : start;
    // Where the name is written: its line is as high for all of them, whatever there is room for.
    const at = isStacked ? middle - words / 2 : left + before;
    const nameTop = isStacked ? top + (style.headPicture ? picture + 8 : 0) : middle - block / 2;
    const letters = size * 0.9;
    const lines = [
        { x: at, y: nameTop + (line - letters) / 2, wide: words, high: letters, color: tone.text },
        { x: at, y: nameTop + line, wide: words, high: facts + 4, color: tone.quiet },
    ];
    const written = { size, color: tone.text, weight: heft, font };
    const quiet = { size: facts, color: tone.quiet };
    const pictured = (left: number, center: number) =>
        folderAt(frame, tone, left, center - picture / 2, picture) +
        signAt(frame, "chevron-down", left + picture + 9, center, tone.quiet, 12, 0.7);

    const drawn = [behind(frame, cover, head, tone), isSmall ? "" : stuckUnder(frame, room, tone, lines)];
    const second = nameTop + line + facts / 2 + 2;
    if (isStacked) {
        drawn.push(
            style.headPicture ? pictured(middle - picture / 2, top + picture / 2 + 2) : "",
            writeAt(look, name, middle, nameTop + line / 2, { ...written, at: "middle" }),
            writeAt(look, said, middle, second, { ...quiet, at: "middle" }),
            style.headChips ? chipsIn(frame, start, end, nameTop + block + 24, tone, true) : "",
        );
    } else {
        drawn.push(
            style.headPicture ? pictured(left, middle) : "",
            writeAt(look, name, at, nameTop + line / 2, written),
            isSmall
                ? writeAt(look, said, at + nameWide + 10, middle + 1.5, quiet)
                : writeAt(look, said, at, second, quiet),
            style.headChips ? chipsIn(frame, at + words + 24, end, middle, tone, false) : "",
        );
    }
    if (style.headBand) drawn.push(bandIn(frame, start, end, top + tall + gap, tone));
    const out = isSmall ? "" : outOfHead(frame, room, tone);
    return { drawn: drawn.join(""), out, foot: room.y + high + below, room };
}

/** What is stuck on the head, which gives way to the `lines` that are written there. What goes by stays as it is. */
function stuckUnder(frame: Frame, room: Room, tone: Tone, lines: readonly Line[]): string {
    const stays = stuckIn(frame, "head", room, tone, ({ moves }) => moves !== "passes");
    const passes = stuckIn(frame, "head", room, tone, ({ moves }) => moves === "passes");
    return (stays && underLines(frame, stays, tone, room, lines)) + passes;
}

/** What is behind the head, over all of its room. */
function behind(frame: Frame, cover: string, room: Worded, tone: Tone): string {
    const { look } = frame;
    const { x, y, wide, high } = room;
    if (cover === "block") return box(x, y, wide, high, 0, painted(look, tone.fill));
    if (cover === "card") return lain(look, room, sheetRound(look), painted(look, tone.fill));
    if (cover === "wash") {
        const wash = shaded(look, [
            [0, tone.accent, washIn(tone)],
            [1, tone.accent, 0],
        ]);
        return box(x, y, wide, high, 0, wash);
    }
    if (cover !== "scene") return "";
    const own = drawingFor(look, "head");
    if (!own) {
        const scene = sceneIn(frame, { ...tone, id: "head" }, room, HEARTS[look.style.scene] ?? 0.68, room);
        return clipped(look, "banner", cornered(room, [0, 0, 0, 0]), scene);
    }
    // As high as the head and kept at its end: what there is no room for is gone at its start.
    const [across, down] = sizeOf(own);
    const long = (across * high) / down;
    const place = { x: x + wide - long, y, wide: long, high };
    const drawn = placed(lookIn(frame, tone), own, place, { name: "head-drawing", color: tone.accent });
    return clipped(
        look,
        "banner",
        cornered(room, [0, 0, 0, 0]),
        veiled(frame, drawn, "banner", tone.ground, tone, room),
    );
}

/** As many chips as there is room for between `from` and `to`, and one for the others: at the end, or in the middle. */
function chipsIn(frame: Frame, from: number, to: number, middle: number, tone: Tone, isMiddle: boolean): string {
    const { look } = frame;
    const wide = (name: string, count: number) =>
        26 + wideIn(look, name, 12) + 6 + wideIn(look, String(count), 12) + 12;
    const [rest, high] = [40, 32];
    const all = (many: number) =>
        FACTS.slice(0, many).reduce((sum, [name, count]) => sum + wide(name, count) + 6, rest);
    const shown = [6, 5, 4, 3, 2, 1].find((many) => all(many) <= to - from);
    if (!shown) return "";
    const round = pillOf(look, "Controls");
    // Over a picture they have the ground of the files under them.
    const isOnPicture = behindHead(look) === "scene" && hasBanner(look);
    const chip = (x: number, across: number) => {
        const room = { x, y: middle - high / 2, wide: across, high };
        const under = isOnPicture ? box(x, room.y, across, high, round, filled(tone.ground)) : "";
        const fill = box(x, room.y, across, high, round, fillWith([tone.hover[0], tone.hover[1] * 0.6]));
        return under + fill + lineRound(room, round, tone.line);
    };
    let x = isMiddle ? (from + to - all(shown)) / 2 : to - all(shown);
    const drawn = FACTS.slice(0, shown).map(([name, count, kind]) => {
        const across = wide(name, count);
        const one = [
            chip(x, across),
            disc(x + 16, middle, 4, filled(kindOn(frame, tone, kind))),
            writeAt(look, name, x + 26, middle, { size: 12, color: tone.quiet }),
            writeAt(look, String(count), x + across - 12, middle, { size: 12, color: tone.quiet, at: "right" }),
        ];
        x += across + 6;
        return one.join("");
    });
    const more = { size: 12, color: tone.quiet, at: "middle" } as const;
    return drawn.join("") + chip(x, rest) + writeAt(look, `+${FACTS.length - shown}`, x + rest / 2, middle, more);
}

/** The line under the head: how much there is of each kind. */
function bandIn(frame: Frame, from: number, to: number, y: number, tone: Tone): string {
    const all = FACTS.reduce((sum, [, count]) => sum + count, 0);
    const room = to - from - (FACTS.length - 1) * 2;
    let x = from;
    const parts = FACTS.map(([, count, kind]) => {
        const wide = (room * count) / all;
        const part = box(x, y, wide, 2, roundOf(frame.look, "Controls", 1), filled(kindOn(frame, tone, kind), 0.6));
        x += wide + 2;
        return part;
    });
    return parts.join("");
}
