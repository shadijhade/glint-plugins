// A garden of raked sand: long lines, stones in groups, rings in the sand round them, and a few petals that fell on it.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, repeated, SCENE, slider, tiled } from "./maker.ts";
import { type Field, field } from "./noise.ts";
import { heightsOf, roundsAt } from "./rounds.ts";
import { blend, graded, path, pen, type Point } from "./svg.ts";

export const sand: Maker = {
    id: "sand",
    label: "Raked sand",
    detail: "A stone garden with lines in the sand",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("stones", "Stones", 0, 9, 6),
        slider("gap", "Distance between the lines", 0, 100, 40),
        slider("rings", "Rings round the stones", 1, 9, 5),
        slider("waves", "Waves", 0, 100, 40),
    ],
    draw(how) {
        if (how.use === "pattern") return tile(how);
        return how.use === "head" ? head(how) : scene(how);
    },
};

function scene(how: How): string {
    const { seed, values } = how;
    const land = field(dice(`${seed} waves`));
    const wave: Field = (x, y) => land(x / 640, y / 1500) * values.waves * 2.6;
    const room = { ...SCENE, gap: 14 + values.gap * 0.18, isTile: false, from: 0, scale: 1 };
    return behindWindow(STONE, garden(how, room, IN_SCENE, wave));
}

function head(how: How): string {
    const { seed, values } = how;
    const land = field(dice(`${seed} waves`));
    const wave: Field = (x, y) => land(x / 260, y / 300) * values.waves * 0.4;
    const room = { ...HEAD, gap: 6.5 + values.gap * 0.06, isTile: false, scale: 0.34 };
    return behindName(STONE, garden(how, room, IN_HEAD, wave));
}

function tile(how: How): string {
    const { seed, values } = how;
    const side = 480;
    const land = field(dice(`${seed} waves`), 2, 1);
    const wave: Field = (x) => land((x / side) * 2, 0.5) * values.waves * 0.9;
    const gap = side / Math.round(side / (10 + values.gap * 0.12));
    const room = { wide: side, high: side, gap, isTile: true, from: 0, scale: 0.42 };
    return tiled(side, side, 0.58, STONE, garden(how, room, IN_TILE, wave));
}

/** Where stones can be, the first ones first: two groups and one alone. */
const IN_SCENE: readonly Point[] = [
    [1180, 660],
    [1305, 730],
    [1110, 760],
    [480, 760],
    [1450, 280],
    [575, 815],
    [1360, 345],
    [860, 330],
    [1235, 590],
];

const IN_HEAD: readonly Point[] = [
    [1850, 52],
    [1896, 64],
    [1560, 42],
    [1600, 56],
    [1812, 66],
    [1330, 60],
    [1700, 20],
    [1980, 30],
    [1440, 84],
];

const IN_TILE: readonly Point[] = [
    [140, 150],
    [190, 178],
    [360, 380],
    [120, 192],
    [405, 352],
    [330, 60],
    [60, 400],
    [440, 220],
    [240, 300],
];

/** The light on a stone, which comes from above. */
const STONE = graded("s", blend("@text-62", "@text-24"));

/** Where a garden is, and what it is like. */
interface Room {
    wide: number;
    high: number;
    /** How far it is from one line to the next. */
    gap: number;
    isTile: boolean;
    /** How far from the left the lines begin. */
    from: number;
    /** How large the stones are, where 1 is as in a scene. */
    scale: number;
}

interface Stone {
    x: number;
    y: number;
    /** Half its length and half its breadth. */
    long: number;
    broad: number;
    /** Which way it is turned, as a step in the direction of its length. */
    cos: number;
    sin: number;
    /** Its corners, and where petals lie round it, both from its middle. */
    corners: readonly Point[];
    petals: readonly Point[];
}

/** Sand with stones at the first of the `places`. `wave` is how far up or down a line goes at a place. */
function garden({ seed, values }: How, room: Room, places: readonly Point[], wave: Field): string {
    const { wide, high, gap, isTile, from, scale } = room;
    const reach = (values.rings + 1) * gap;
    const stones = places.slice(0, values.stones).flatMap((place, nth) => {
        const stone = stoneOf(dice(`${seed} stone ${nth}`), place, scale);
        if (!isTile) return [stone];
        const far = Math.max(stone.long + reach + gap * 2.5, 230 * scale);
        return repeated(stone.x, stone.y, far, wide, high).map(([x, y]) => ({ ...stone, x, y }));
    });
    const away: Field = (x, y) => awayFrom(stones, x, y, gap * 2.5);
    const lines = pen();
    for (let y = -6.5 * gap; y < high + 7 * gap; y += gap) {
        const placeOf = (x: number): Point => [x, y + wave(x, y)];
        const isFree = (x: number) => away(...placeOf(x)) > reach;
        for (const [start, end] of stretches(from - 40, wide + 40, gap * 2.5, isFree)) {
            const count = Math.max(2, Math.ceil((end - start) / 60));
            lines.soft(Array.from({ length: count + 1 }, (_, at) => placeOf(start + ((end - start) * at) / count)));
        }
    }
    const rings = pen();
    const heights = heightsOf((x, y) => -away(x, y), wide, high, Math.max(8, gap));
    for (let ring = 1; ring <= values.rings && stones.length > 0; ring += 1) {
        for (const round of roundsAt(heights, (0.35 - ring) * gap)) rings.soft(round, true);
    }
    const line = {
        fill: "none",
        stroke: "@accent",
        "stroke-width": Math.max(1, gap * 0.13),
        "stroke-linecap": "round",
    };
    return (
        path(lines, { ...line, "stroke-opacity": 0.45 }) +
        path(rings, { ...line, "stroke-opacity": 0.7 }) +
        stones.map((stone) => drawnStone(stone, scale)).join("") +
        petals(stones, away, scale)
    );
}

function stoneOf(throws: Dice, [x, y]: Point, scale: number): Stone {
    const [size, slim, turn] = [throws.between(34, 74) * scale, throws.between(0.6, 0.85), throws.between(-0.5, 0.5)];
    const [cos, sin, broad] = [Math.cos(turn), Math.sin(turn), size * slim];
    const corners = Array.from({ length: 8 }, (_, at): Point => {
        const way = ((at + throws.between(-0.3, 0.3)) / 8) * 2 * Math.PI;
        const [across, down] = [Math.cos(way) * size * 1.06, Math.sin(way) * broad * 1.06];
        const far = throws.between(0.9, 1.12);
        return [(across * cos - down * sin) * far, (across * sin + down * cos) * far];
    });
    const aside = 14 * scale;
    const [atX, atY] = [x + throws.between(-aside, aside), y + throws.between(-aside, aside)];
    const petals = Array.from({ length: 4 }, (): Point => {
        const [way, far] = [throws.between(0, 2 * Math.PI), throws.between(1.2, 3) * size];
        return [Math.cos(way) * far, Math.sin(way) * far * 0.8];
    });
    return { x: atX, y: atY, long: size, broad, cos, sin, corners, petals };
}

/** How far a place is from the nearest stone. Between two that are close it is a little less, so no ring has a kink. */
function awayFrom(stones: readonly Stone[], x: number, y: number, soft: number): number {
    let away = 9999;
    for (const { x: atX, y: atY, long, broad, cos, sin } of stones) {
        const [toX, toY] = [x - atX, y - atY];
        const [along, across] = [(toX * cos + toY * sin) / long, (toY * cos - toX * sin) / broad];
        const parts = Math.sqrt(along * along + across * across) || 0.001;
        const one = Math.sqrt(toX * toX + toY * toY) * (1 - 1 / parts);
        const both = Math.max(0, soft - Math.abs(one - away)) / soft;
        away = Math.min(one, away) - both * both * soft * 0.25;
    }
    return away;
}

/** A stone with its shadow and with light on it. */
function drawnStone({ x, y, corners }: Stone, scale: number): string {
    const shape = (aside: number, down: number, size: number) =>
        pen().soft(
            corners.map(([toX, toY]) => [x + toX * size + aside, y + toY * size + down]),
            true,
        );
    return (
        path(shape(5 * scale, 8 * scale, 1.03), { fill: "#000000", "fill-opacity": 0.25 }) +
        path(shape(0, 0, 1), { fill: "url(#s)" }) +
        path(shape(-5 * scale, -7 * scale, 0.62), { fill: "#ffffff", "fill-opacity": 0.09 })
    );
}

/** The petals round the stones, but none on a stone. */
function petals(stones: readonly Stone[], away: Field, scale: number): string {
    const drawn = pen();
    for (const { x, y, petals } of stones) {
        for (const [across, down] of petals) {
            const [atX, atY] = [x + across, y + down];
            if (away(atX, atY) < 20 * scale) continue;
            // Which way it points is left to where it is: that looks like chance too.
            const [turn, size] = [across * 0.7 + down, (10 + (Math.abs(across) % 6)) * scale];
            const [toX, toY] = [Math.cos(turn) * size, Math.sin(turn) * size];
            drawn
                .move(atX - toX, atY - toY)
                .bend([atX - toY * 0.95, atY + toX * 0.95], atX + toX, atY + toY)
                .bend([atX + toY * 0.75, atY - toX * 0.75], atX - toX, atY - toY)
                .close();
        }
    }
    return path(drawn, { fill: "@second", "fill-opacity": 0.95 });
}

/** The parts of the way from one place to another that are free. */
function stretches(from: number, to: number, step: number, isFree: (at: number) => boolean): [number, number][] {
    const all: [number, number][] = [];
    const edgeOf = (free: number, taken: number): number => {
        for (let nth = 0; nth < 6; nth += 1) {
            const middle = (free + taken) / 2;
            if (isFree(middle)) free = middle;
            else taken = middle;
        }
        return free;
    };
    let start = isFree(from) ? from : undefined;
    for (let at = from + step; at < to + step; at += step) {
        if (isFree(at)) start ??= edgeOf(at, at - step);
        else if (start !== undefined) {
            all.push([start, edgeOf(at - step, at)]);
            start = undefined;
        }
    }
    if (start !== undefined) all.push([start, to]);
    return all;
}
