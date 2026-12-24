// Ribbons that all follow one wind: broad ones first, then narrower ones where there is still room between them.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, oftenOf, SCENE, slider, tiled } from "./maker.ts";
import { type Field, field, inRound } from "./noise.ts";
import { path, pen, type Point } from "./svg.ts";

export const flow: Maker = {
    id: "flow",
    label: "Ribbons in the wind",
    detail: "Colored bands that all follow one wind",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Width of the ribbons", 0, 100, 45),
        slider("turns", "Turns of the wind", 0, 100, 50),
        slider("long", "Length of the ribbons", 5, 100, 55),
        slider("many", "How many ribbons", 10, 100, 80),
    ],
    draw(how) {
        const { size } = how.values;
        if (how.use === "pattern") {
            const side = 600;
            return tiled(side, side, 0.36, "", ribbons(how, [side, side], 0.34 + size * 0.004, true));
        }
        if (how.use === "head") {
            return behindName("", ribbons(how, [HEAD.wide, HEAD.high], 0.22 + size * 0.003, false));
        }
        return behindWindow("", ribbons(how, [SCENE.wide, SCENE.high], 0.6 + size * 0.013, false));
    },
};

/** Where the ribbons are. */
interface Room {
    wide: number;
    high: number;
    /** Whether a ribbon that leaves the room comes in again at the other side. */
    isTile: boolean;
}

/** How broad the ribbons are, from the first to the last, and how many there are to be of each. */
const BREADTHS = [
    { broad: 42, tries: 26 },
    { broad: 26, tries: 60 },
    { broad: 14, tries: 160 },
    { broad: 6, tries: 420 },
] as const;

const COLORS = [
    { stroke: "@accent", much: 0.9, often: 8 },
    { stroke: "@accent", much: 0.45, often: 9 },
    { stroke: "@second", much: 0.85, often: 6 },
    { stroke: "@folder", much: 0.85, often: 4 },
    { stroke: "@text", much: 0.3, often: 4 },
] as const;

/** How large a square of the ground is that is taken or free. */
const SQUARE = 4;

/** A tile and the eight round it, as steps to the right and down. */
const AROUND = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((right): Point => [right, down]));

/** The ribbons in a room. `scale` is how broad they are, where 1 is as in a scene. */
function ribbons({ seed, values }: How, [wide, high]: Point, scale: number, isTile: boolean): string {
    const room: Room = { wide, high, isTile };
    const wind = windOf(dice(`${seed} wind`), values.turns / 100, room);
    const throws = dice(`${seed} ribbons`);
    const ground = groundOf(room);
    const step = 14 * Math.min(1, scale + 0.2);
    // A longer one would go round a tile and lie on its own beginning.
    const most = isTile ? wide * 0.8 : Infinity;
    const all = BREADTHS.map(() => COLORS.map(() => pen()));
    BREADTHS.forEach(({ broad, tries }, size) => {
        const [thick, gap] = [broad * scale, 5 * scale + 1];
        const area = (wide * high) / (1600 * 1000) / scale ** 1.6;
        for (let nth = 0; nth < tries * area * (values.many / 100) * 1.6; nth += 1) {
            const start: Point = [throws.next() * wide, throws.next() * high];
            const [color, part] = [oftenOf(throws, COLORS), throws.between(0.4, 1.3) * (broad > 20 ? 1 : 0.7)];
            const long = Math.min(most, part * (60 + values.long * 11) * scale ** 0.5);
            const isFree = (place: Point) => ground.isFree(place, wind(...place), thick / 2 + gap);
            const line = lineOf(start, wind, isFree, step, long / step);
            if (line.length < 4) continue;
            for (const place of line) ground.take(place, thick / 2 + gap);
            const isSeen = ([x, y]: Point) => x > -thick && y > -thick && x < wide + thick && y < high + thick;
            for (const [right, down] of isTile ? AROUND : [[0, 0]]) {
                const moved = line.map(([x, y]): Point => [x + right * wide, y + down * high]);
                const some = moved.filter((_, at) => at % 3 === 0 || at === moved.length - 1);
                if (moved.some(isSeen)) all[size][color].soft(some);
            }
        }
    });
    const paths = all.flatMap((colors, size) =>
        colors.map((lines, color) => {
            const { stroke, much } = COLORS[color];
            const thick = BREADTHS[size].broad * scale;
            return path(lines, { fill: "none", stroke, "stroke-opacity": much, "stroke-width": thick });
        }),
    );
    return paths.join("");
}

/** Which way the wind goes at a place, as an angle. */
function windOf(throws: Dice, turns: number, { wide, high, isTile }: Room): Field {
    if (isTile) {
        const land = field(throws, 2, 2);
        return (x, y) => land((x / wide) * 2, (y / high) * 2) * turns * 3.4;
    }
    const base = throws.between(-0.5, 0.2);
    const land = field(throws);
    const long = Math.min(620, high * 2.6);
    return (x, y) => base + land(x / long + 3, y / long + 5) * turns * 3.6;
}

/** The way with the wind through a place, to both sides, as long as there is room. */
function lineOf(start: Point, wind: Field, isFree: (place: Point) => boolean, step: number, most: number): Point[] {
    if (!isFree(start)) return [];
    const half = (toward: number) => {
        const line: Point[] = [];
        let [x, y] = start;
        while (line.length < most / 2) {
            const way = wind(x, y);
            [x, y] = [x + Math.cos(way) * step * toward, y + Math.sin(way) * step * toward];
            if (!isFree([x, y])) break;
            line.push([x, y]);
        }
        return line;
    };
    return [...half(-1).reverse(), start, ...half(1)];
}

/** The ground that the ribbons lie on: it knows where there is one already. */
function groundOf({ wide, high, isTile }: Room) {
    const border = isTile ? 0 : 30;
    const [across, down] = [Math.ceil(wide / SQUARE) + 2 * border, Math.ceil(high / SQUARE) + 2 * border];
    const taken = new Uint8Array(across * down);
    const at = (x: number, y: number): number => {
        const [column, row] = [Math.floor(x / SQUARE) + border, Math.floor(y / SQUARE) + border];
        if (isTile) return inRound(row, down) * across + inRound(column, across);
        return column < 0 || row < 0 || column >= across || row >= down ? -1 : row * across + column;
    };
    return {
        /** Whether a ribbon can be at a place, `half` to each side of its middle. */
        isFree([x, y]: Point, way: number, half: number): boolean {
            for (const aside of [-1, -0.5, 0, 0.5, 1]) {
                const place = at(x - Math.sin(way) * half * aside, y + Math.cos(way) * half * aside);
                if (place < 0 || taken[place] === 1) return false;
            }
            return true;
        },
        take([x, y]: Point, half: number) {
            for (let down = -half; down <= half; down += SQUARE) {
                const reach = Math.sqrt(half * half - down * down);
                for (let across = -reach; across <= reach; across += SQUARE) {
                    const place = at(x + across, y + down);
                    if (place >= 0) taken[place] = 1;
                }
            }
        },
    };
}
