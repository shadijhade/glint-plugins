// A floor of terrazzo: chips of colored stone in all sizes, with crumbs where there is room between them.

import { type Dice, dice } from "../chance.ts";
import { cellsOf, cut } from "./cells.ts";
import { behindName, HEAD, type How, type Maker, oftenOf, repeated, slider, tiled } from "./maker.ts";
import { along } from "./noise.ts";
import { path, pen, type Point } from "./svg.ts";

export const terrazzo: Maker = {
    id: "terrazzo",
    label: "Terrazzo",
    detail: "Chips of colored stone",
    uses: ["pattern", "head"],
    sliders: [
        slider("size", "Size of the stones", 0, 100, 45),
        slider("many", "How close the stones are", 0, 100, 55),
        slider("crumbs", "Crumbs", 0, 100, 50),
        slider("colors", "Colors", 1, 6, 5),
    ],
    draw(how) {
        const { size } = how.values;
        if (how.use === "pattern") {
            const side = 520;
            const room: Room = {
                wide: side,
                high: side,
                size: 33 + size * 0.62,
                much: () => 1,
                placesOf: (x, y, reach) => repeated(x, y, reach, side),
            };
            return tiled(side, side, 0.36, "", floor(how, room));
        }
        // The floor goes on beyond the edges by one stone, and toward the folder's name all stones get smaller.
        const beyond = 24 + size * 0.45;
        const room: Room = {
            wide: HEAD.wide + 2 * beyond,
            high: HEAD.high + 2 * beyond,
            size: beyond,
            much: (x) => along(x, 800, 1750),
            placesOf: (x, y) => [[x - beyond, y - beyond]],
        };
        return behindName("", floor(how, room));
    },
};

/** The colors of the stones, and how often each is thrown. */
const STONES = [
    { fill: "@accent", much: 0.85, often: 10 },
    { fill: "@text", much: 0.4, often: 8 },
    { fill: "@second", much: 0.85, often: 6 },
    { fill: "@folder", much: 0.8, often: 5 },
    { fill: "@accent", much: 0.4, often: 6 },
    { fill: "@text", much: 0.8, often: 3 },
] as const;

/** Where a floor is. */
interface Room {
    wide: number;
    high: number;
    /** How large the stones are. */
    size: number;
    /** How much of a stone there is so far from the left, from 0 to 1. */
    much(x: number): number;
    /** Where in the drawing a stone is that reaches so far from its middle. */
    placesOf(x: number, y: number, reach: number): readonly Point[];
}

function floor({ seed, values }: How, { wide, high, size, much, placesOf }: Room): string {
    const stones = STONES.slice(0, values.colors);
    const all = stones.map(() => pen());
    const throws = dice(`${seed} stones`);
    const cells = cellsOf(dice(`${seed} floor`), {
        wide,
        high,
        across: Math.max(3, Math.round(wide / size)),
        down: 2 * Math.max(1, Math.round(high / size / 1.732)),
        loose: 1,
        gap: 0,
    });
    const put = (color: number, corners: readonly Point[], x: number, y: number, reach: number) => {
        for (const [atX, atY] of placesOf(x, y, reach)) all[color].straight(moved(corners, atX, atY), true);
    };
    for (const { x, y, corners } of cells) {
        const [here, kind] = [much(x), oftenOf(throws, stones)];
        const stone = chipped(sized(corners, throws.between(0.25, 0.7) + values.many * 0.0025), size, throws);
        if (here > 0.04) put(kind, sized(stone, here), x, y, size * 1.4);
        // Where three stones meet is the highest corner of one or the lowest of another, so no place has two crumbs.
        const byHeight = [...corners].sort((one, other) => one[1] - other[1]);
        for (const [toX, toY] of [byHeight[0], byHeight[byHeight.length - 1]]) {
            const [chance, color] = [throws.next() * 110, oftenOf(throws, stones)];
            const small = size * throws.between(0.05, 0.13);
            const crumb = crumbOf(small, throws);
            if (chance < values.crumbs * much(x + toX)) put(color, crumb, x + toX, y + toY, small * 2);
        }
    }
    return all.map((lines, at) => path(lines, { fill: stones[at].fill, "fill-opacity": stones[at].much })).join("");
}

const sized = (corners: readonly Point[], size: number): Point[] => corners.map(([x, y]) => [x * size, y * size]);
const moved = (corners: readonly Point[], x: number, y: number): Point[] =>
    corners.map(([toX, toY]) => [x + toX, y + toY]);

/** A stone with a corner or two broken off. */
function chipped(corners: readonly Point[], size: number, throws: Dice): Point[] {
    let left = [...corners];
    for (let nth = 0; nth < 3; nth += 1) {
        const way = throws.between(0, 2 * Math.PI);
        left = cut(left, Math.cos(way), Math.sin(way), size * throws.between(0.16, 0.4));
    }
    return left;
}

function crumbOf(size: number, throws: Dice): Point[] {
    const [corners, turn] = [throws.whole(3, 5), throws.between(0, 6)];
    return Array.from({ length: corners }, (_, nth): Point => {
        const [way, far] = [turn + (nth * 2 * Math.PI) / corners, size * throws.between(0.7, 1.2)];
        return [Math.cos(way) * far, Math.sin(way) * far];
    });
}
