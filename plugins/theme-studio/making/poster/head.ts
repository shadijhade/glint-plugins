// The head of the window on a poster: the folder's name as the theme writes it, its picture, and what is behind them.

import { colorsOf } from "../color.ts";
import { drawingFor, placed } from "./drawings.ts";
import { folder, toned } from "./folders.ts";
import {
    box,
    card,
    clipped,
    cornered,
    type Corners,
    disc,
    edgeOf,
    filled,
    inkOf,
    type Look,
    painted,
    path,
    type Room,
    roundOf,
    shaded,
} from "./look.ts";
import { bar, NAME } from "./parts.ts";
import { outOfHead, stickersOn } from "./stickers.ts";
import { say, wideOf } from "./words.ts";

/** How large the name is, how large the picture, and how high the head, for each size that it can have. */
interface Size {
    title: number;
    picture: number;
    high: number;
}

const SIZES: Readonly<Record<string, Size>> = {
    small: { title: 17, picture: 24, high: 40 },
    regular: { title: 24, picture: 42, high: 68 },
    large: { title: 32, picture: 54, high: 84 },
    huge: { title: 46, picture: 72, high: 108 },
    poster: { title: 64, picture: 90, high: 134 },
};

/** How much smaller than in a window a head is that has the picture and the name one under the other. */
const STACKED = 0.82;

/** The head at the top of a room with these corners, and where it ends. */
export function headOf(look: Look, room: Room, corners: Corners): { drawn: string; foot: number } {
    const { seen, style } = look;
    if (style.head === "hidden") return { drawn: "", foot: room.y };
    const size = SIZES[style.head];
    const isMiddle = style.headAlign === "center";
    const isCard = style.headCover === "card";
    const high = size.high + (isMiddle && style.headPicture ? size.title : 0);
    const own = isCard ? { x: room.x + 8, y: room.y + 8, wide: room.wide - 16, high } : { ...room, high };
    const art = style.headCover === "scene" ? drawingFor(look, "head") : undefined;
    const ground = isCard || style.headCover === "block" || art ? seen.head : seen.sheet;
    const ink = inkOf(look, ground);
    const isStuck = (style.stickers ?? []).some(({ on }: { on: string }) => on === "head" || on === "breakout");
    const isFree = !isMiddle && !art && !isStuck;
    const scale = isMiddle && style.headPicture ? STACKED : 1;
    const drawn = [
        behind(look, own, corners, ground, art),
        stickersOn(look, "head", own, ground, scale),
        (isMiddle ? namedInMiddle : namedAtStart)(look, own, ink, size),
        style.headChips && isFree ? chipsOf(look, own, ink, size) : "",
        style.headBand && style.headCover !== "block" ? bandOf(look, own) : "",
        outOfHead(look, own, ground, scale),
    ];
    return { drawn: drawn.join(""), foot: own.y + high + (isCard ? 6 : 2) };
}

/** What is behind the head: a color, a card, some of the accent, or the theme's own drawing at its end. */
function behind(look: Look, room: Room, corners: Corners, ground: string, art?: string): string {
    const { seen, style } = look;
    const accent = colorsOf(seen.accent)[0];
    const way = cornered(room, corners);
    if (style.headCover === "card") return card(look, room, roundOf(look, "Sheet", 10, 20), painted(look, ground));
    if (style.headCover === "wash") {
        const wash = shaded(look, [
            [0, accent, 0.28],
            [1, accent, 0],
        ]);
        return path(way, wash);
    }
    const fill = ground === seen.sheet ? "" : path(way, painted(look, ground));
    if (!art) return fill;
    const drawn = placed(look, art, room, { name: "head", color: accent, fit: "xMaxYMid slice" });
    if (style.headAlign === "center") return fill + clipped(look, "head", way, drawn);
    // It gives way to the name.
    const under = colorsOf(ground)[0];
    const veil = shaded(
        look,
        [
            [0, under, 0.92],
            [0.36, under, 0.8],
            [0.62, under, 0],
        ],
        90,
    );
    return fill + clipped(look, "head", way, drawn + path(way, veil));
}

// ---------------------------------------------------------------------------------------------------- Name

/** How the theme writes the name of a folder: in large letters, in small ones, or as it is. */
export function cased({ style }: Look, text: string): string {
    if (style.headCase === "upper") return text.toLocaleUpperCase("en");
    return style.headCase === "lower" ? text.toLocaleLowerCase("en") : text;
}

/** How heavy the theme writes the name of a folder. */
export const weightOf = ({ style }: Look): number =>
    ({ thin: 300, regular: 400, semibold: 600, heavy: 900 })[style.headWeight as string] ?? 600;

/** What the name of a folder is written with. */
const wordsOf = (look: Look, size: number, color: string) => ({
    size,
    color,
    font: look.theme.headFont ?? look.theme.font,
    weight: weightOf(look),
});

/** What is said under a name. */
const under = (x: number, y: number, ink: string): string => bar(x, y, 58, ink, 0.45) + bar(x + 64, y, 40, ink, 0.3);

/** The folder's picture and its name in the middle of the head, one under the other. */
function namedInMiddle(look: Look, room: Room, ink: string, { title, picture }: Size): string {
    const hasPicture = look.style.headPicture;
    const middle = room.x + room.wide / 2;
    const base = room.y + (hasPicture ? picture + 10 + title * 0.94 : room.high / 2 + title * 0.2);
    return (
        (hasPicture ? folder(look, middle - picture / 2, room.y + 8, picture) : "") +
        say(cased(look, NAME), middle, base, { ...wordsOf(look, title, ink), at: "middle" }) +
        under(middle - 52, base + 13, ink)
    );
}

/** The folder's picture and its name at the start of the head, side by side. */
function namedAtStart(look: Look, room: Room, ink: string, size: Size): string {
    const { title, picture } = size;
    const [name, words] = [cased(look, NAME), wordsOf(look, title, ink)];
    const middle = room.y + room.high / 2;
    const [x, end] = endsOf(look, room, size);
    const drawn = look.style.headPicture ? folder(look, room.x + 14, middle - picture / 2, picture) : "";
    if (look.style.head !== "small") {
        const base = middle + title * 0.18;
        return drawn + say(name, x, base, words) + under(x + 1, base + 15, ink);
    }
    return drawn + say(name, x, middle + title * 0.36, words) + under(end + 14, middle, ink);
}

/** Where the name at the start of the head begins, and where it ends. */
function endsOf(look: Look, room: Room, { title, picture }: Size): [start: number, end: number] {
    const { font, weight } = wordsOf(look, title, "");
    const start = room.x + 14 + (look.style.headPicture ? picture + 14 : 0);
    return [start, start + wideOf(cased(look, NAME), font, weight) * title];
}

// ---------------------------------------------------------------------------------------------------- What is counted

/** The kinds that are counted in the head: the color of each, how much of it there is, and how long its name is. */
const KINDS: readonly (readonly [key: string, much: number, long: number])[] = [
    ["folder", 3, 34],
    ["blue", 2, 44],
    ["green", 1, 32],
    ["purple", 1, 30],
    ["orange", 1, 38],
];

const kindIn = (look: Look, key: string): string => (key === "folder" ? look.seen.folder : toned(look, key));

/** The first kinds, each in a chip of its own, from the end of the head on and as far as there is room. */
function chipsOf(look: Look, room: Room, ink: string, size: Size): string {
    const [round, middle] = [roundOf(look, "Controls", 14, 14), room.y + room.high / 2];
    const least = endsOf(look, room, size)[1] + (look.style.head === "small" ? 132 : 24);
    let x = room.x + room.wide - 14;
    const chips = KINDS.slice(0, 3).map(([key, , long]) => {
        x -= long + 40;
        if (x < least) return "";
        return (
            box(x, middle - 14, long + 34, 28, round, `${filled(ink, 0.05)} ${edgeOf(look)}`) +
            disc(x + 14, middle, 4, filled(kindIn(look, key))) +
            bar(x + 24, middle, long, ink, 0.4)
        );
    });
    return chips.join("");
}

/** A thin line under the head with as much of each kind's color as there is of the kind. */
function bandOf(look: Look, room: Room): string {
    const all = KINDS.reduce((sum, [, much]) => sum + much, 0);
    const long = room.wide - 28 - (KINDS.length - 1) * 3;
    let x = room.x + 14;
    const parts = KINDS.map(([key, much]) => {
        const start = x;
        x += (long * much) / all + 3;
        return box(start, room.y + room.high - 3, x - start - 3, 2.5, 1.25, filled(kindIn(look, key), 0.75));
    });
    return parts.join("");
}
