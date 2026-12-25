// Several stickers at once, put on the window as somebody with an eye for it would: along its foot, in a corner,
// scattered over it or beside the name of the folder. Chance deals out what a way leaves open.

import { type Dice, dice } from "../../making/chance.ts";
import { styleOf, type Theme, withStyle } from "../../making/theme.ts";
import { MOST_STICKERS } from "./uses.ts";

/** A sticker as a theme has it, but for what it is on. */
interface Sticker {
    readonly draw: string;
    readonly at: string;
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly turn?: number;
    readonly flip?: boolean;
    readonly color?: string;
    readonly strength?: number;
    /** Whether nothing of the sidebar is written over it. */
    readonly keepsClear?: boolean;
}

/** What is stuck on. */
export interface Signs {
    /** Those that stand on something, and how many times as wide as high each is. */
    readonly large: readonly (readonly [draw: string, wide: number])[];
    /** Those that are strewn about. */
    readonly small: readonly string[];
    /** What their size is a multiple of, so that no cell of a drawing is wider than another. */
    readonly cells?: number;
}

/** A few signs that go together: pictures of Glint, how wide each is for its height, and small signs. */
const TOGETHER: readonly { large: Readonly<Record<string, number>>; small: readonly string[] }[] = [
    {
        large: { monstera: 1.05, cactus: 0.83, bonsai: 1.16, fern: 1.11, poppies: 1.06 },
        small: ["leaf", "flower-2", "sprout", "clover", "flower"],
    },
    {
        large: { lighthouse: 1.2, sailboat: 1.25, whale: 1.68, turtle: 1.48, octopus: 1.81 },
        small: ["fish", "anchor", "shell", "sailboat", "waves-horizontal"],
    },
    {
        large: { rocket: 0.98, astronaut: 1.35, "ringed-planet": 1.73, robot: 1.04, moon: 0.93 },
        small: ["star", "rocket", "moon", "orbit", "sparkles"],
    },
    {
        large: { fox: 1.89, mushroom: 1.05, owl: 0.72, snail: 1.23, fern: 1.11 },
        small: ["leaf", "tree-pine", "squirrel", "feather", "clover"],
    },
    {
        large: { "cat-sitting": 0.9, teacup: 1.08, "cat-sleeping": 1.44, bookshelf: 1.24, monstera: 1.05 },
        small: ["cat", "paw-print", "heart", "fish", "coffee"],
    },
    {
        large: { "record-player": 1.35, cassette: 1.43, typewriter: 1.26, computer: 1.2, cactus: 0.83 },
        small: ["music", "headphones", "guitar", "disc-3", "coffee"],
    },
    {
        large: { "crane-origami": 1.28, lantern: 0.76, koi: 1.06, bonsai: 1.16, teacup: 1.08 },
        small: ["cherry", "flower", "bird", "cloud", "moon"],
    },
    {
        large: { "hot-air-balloon": 0.8, "paper-plane": 1.51, sailboat: 1.25, moon: 0.93, "crane-origami": 1.28 },
        small: ["cloud", "plane", "wind", "bird", "sun"],
    },
];

/** Signs that go together, by chance. */
export function signsByChance(seed: number): Signs {
    const { large, small } = dice(seed).one(TOGETHER);
    return { large: Object.entries(large).map(([name, wide]) => [`art:${name}`, wide]), small };
}

/** The ways to put them on, and what each puts them on: the sheet behind the files, the head over them, the sidebar. */
export const WAYS = [
    { id: "foot", label: "Along the bottom", on: "files", put: alongTheFoot },
    { id: "corner", label: "In a corner", on: "files", put: inACorner },
    { id: "scattered", label: "Scattered", on: "files", put: scattered },
    { id: "name", label: "Beside the name", on: "head", put: besideTheName },
    { id: "out", label: "Out of the header", on: "breakout", put: outOfTheHead },
    { id: "sidebar", label: "In the sidebar", on: "sidebar", put: inTheSidebar },
] as const;

export type Way = (typeof WAYS)[number];

/** `theme` with `signs` put on in this way, in the place of the stickers that were on the same ground. */
export function arranged(theme: Theme, way: Way, signs: Signs, seed: number): Theme {
    const made = way.put(dice(seed), signs).map((sticker) => ({ ...sticker, on: way.on }));
    const { head } = styleOf(theme);
    // A small head has no room for a sticker.
    const isInTheWay = ["head", "breakout"].includes(way.on) && ["small", "hidden"].includes(head);
    return withStyle(theme, {
        head: isInTheWay ? undefined : head,
        stickers: [...othersThan(theme, way), ...made].slice(0, MOST_STICKERS),
    });
}

/** `theme` without the stickers on the ground of this way. */
export function cleared(theme: Theme, way: Way): Theme {
    const left = othersThan(theme, way);
    return withStyle(theme, { stickers: left.length > 0 ? left : undefined });
}

function othersThan(theme: Theme, way: Way): readonly { on?: string }[] {
    const all: { on?: string }[] = styleOf(theme).stickers ?? [];
    return all.filter(({ on = "files" }) => on !== way.on);
}

/** The next of `all` with each call, in an order by chance, and from the beginning again after the last. */
function inTurn<Of>(chance: Dice, all: readonly Of[]): () => Of {
    const order = chance.mixed(all);
    let next = 0;
    return () => order[next++ % order.length];
}

/** The size that is nearest to `size` for these signs. */
const whole = (size: number, { cells = 1 }: Signs): number => Math.max(12, Math.round(size / cells) * cells);

/** Signs that stand side by side, from a side of the window inwards. `sizes` says how high each is. */
function row(
    from: { at: string; x: number },
    sizes: readonly number[],
    next: () => readonly [draw: string, wide: number],
    signs: Signs,
    chance: Dice,
): Sticker[] {
    let { x } = from;
    return sizes.map((high) => {
        const [draw, wide] = next();
        const size = whole(high, signs);
        const sticker = { draw, at: from.at, x: Math.round(x), y: 0, size, flip: chance.does(0.5) };
        x += size * wide + chance.between(4, 22);
        return sticker;
    });
}

/** Two on the one side and three on the other, so that there is room for them in a narrow window. */
function alongTheFoot(chance: Dice, signs: Signs): Sticker[] {
    const next = inTurn(chance, signs.large);
    const sizes = (many: number) => Array.from({ length: many }, () => chance.between(64, 116));
    return [
        ...row({ at: "bottom-start", x: 16 }, sizes(2), next, signs, chance),
        ...row({ at: "bottom-end", x: 16 }, sizes(3), next, signs, chance),
    ];
}

/** A large one with two small ones at its feet. */
function inACorner(chance: Dice, signs: Signs): Sticker[] {
    const sizes = [chance.between(190, 240), chance.between(90, 120), chance.between(56, 80)];
    return row({ at: "bottom-end", x: 12 }, sizes, inTurn(chance, signs.large), signs, chance);
}

/** Small ones all over the sheet, faint, as they are behind the names of the files. */
function scattered(chance: Dice, signs: Signs): Sticker[] {
    const next = inTurn(chance, signs.small);
    const ways = ["start", "", "end"];
    const spots = ["top", "middle", "bottom"].flatMap((down) =>
        ways.map((across) => (down === "middle" ? across || "middle" : [down, across].filter(Boolean).join("-"))),
    );
    return [0, 1].flatMap((round) =>
        spots.map((at): Sticker => {
            const isMiddle = at === "top" || at === "middle" || at === "bottom";
            const across = chance.between(12, 90) + round * 110;
            const down = chance.between(10, 70) + round * 90;
            const isBetween = at === "start" || at === "middle" || at === "end";
            return {
                draw: next(),
                at,
                x: Math.round(isMiddle && chance.does(0.5) ? -across : across),
                y: Math.round(isBetween && chance.does(0.5) ? -down : down),
                size: whole(chance.between(24, 52), signs),
                turn: chance.whole(-28, 28),
                strength: chance.whole(16, 30),
            };
        }),
    );
}

/** A few in the middle of the head: the name is on the one side of them, and what it says of the files on the other. */
function besideTheName(chance: Dice, signs: Signs): Sticker[] {
    const sizes = [chance.between(50, 64), chance.between(38, 50), chance.between(28, 38)];
    const all = row({ at: "bottom", x: 0 }, sizes, inTurn(chance, signs.large), signs, chance);
    // From the middle it goes to the right only, and by the middle of each.
    const { x: last, size } = all[all.length - 1];
    return all.map((sticker) => ({ ...sticker, x: Math.round(sticker.x + sticker.size / 2 - (last + size) / 2) }));
}

/** A large one that stands in the head and goes out over its top, left of the window's buttons, and one at its feet. */
function outOfTheHead(chance: Dice, signs: Signs): Sticker[] {
    const sizes = [chance.between(104, 122), chance.between(40, 54)];
    return row({ at: "bottom-end", x: 164 }, sizes, inTurn(chance, signs.large), signs, chance);
}

/** One that stands at the foot of the sidebar, in its middle, with Settings over it. */
function inTheSidebar(chance: Dice, signs: Signs): Sticker[] {
    const [[draw, wide]] = chance.mixed(signs.large);
    const size = whole(Math.min(chance.between(120, 150), 200 / wide), signs);
    return [{ draw, at: "bottom", x: 0, y: 0, size, flip: chance.does(0.5), strength: 90, keepsClear: true }];
}
