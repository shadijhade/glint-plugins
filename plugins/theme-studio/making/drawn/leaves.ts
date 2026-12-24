// Branches with leaves, each leaf with a bright half and a dark one, as a herbarium or an old wallpaper has them.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, repeated, SCENE, slider, tiled } from "./maker.ts";
import { within } from "./noise.ts";
import { drawing, path, type Pen, pen, type Point } from "./svg.ts";

export const leaves: Maker = {
    id: "leaves",
    label: "Leaves",
    detail: "Branches that grow in from the edges",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("branches", "Branches", 1, 9, 6),
        slider("size", "Size of the leaves", 0, 100, 50),
        slider("slim", "Slim leaves", 0, 100, 50),
        slider("bend", "Bend", 0, 100, 50),
        slider("berries", "Berries", 0, 100, 30),
    ],
    draw(how) {
        if (how.use === "pattern") return tile(how);
        return how.use === "head" ? head(how) : scene(how);
    },
};

/** Where the branches of a scene come in, the first ones first, and how each turns on its way. */
const PLACES = [
    { from: [1650, 880], way: -2.86, turn: 0.75, long: 1010, leaf: 1, color: 0 },
    { from: [1560, 1040], way: -1.7, turn: -0.85, long: 900, leaf: 1.25, color: 1 },
    { from: [1640, 30], way: 2.85, turn: -0.95, long: 540, leaf: 0.9, color: 0 },
    { from: [330, 1040], way: -1.95, turn: 0.9, long: 470, leaf: 0.8, color: 2 },
    { from: [1000, 1040], way: -1.95, turn: -0.5, long: 480, leaf: 0.75, color: 3 },
    { from: [1650, 560], way: -2.75, turn: -0.4, long: 430, leaf: 0.7, color: 2 },
    { from: [130, 1040], way: -1.2, turn: -0.7, long: 330, leaf: 0.65, color: 1 },
    { from: [1180, -40], way: 1.95, turn: 0.6, long: 330, leaf: 0.7, color: 2 },
    { from: [690, 1040], way: -1.3, turn: 0.5, long: 330, leaf: 0.65, color: 0 },
] as const;

/** The two halves of a leaf, its branch and its berries. */
const COLORS = [
    { bright: "@accent-62", dark: "@accent-44", stem: "@accent-50", berry: "@second" },
    { bright: "@second-62", dark: "@second-44", stem: "@second-50", berry: "@accent" },
    { bright: "@accent-32", dark: "@accent-21", stem: "@accent-26", berry: "@second-70" },
    { bright: "@folder-62", dark: "@folder-44", stem: "@folder-50", berry: "@accent" },
] as const;

/** A branch that has no leaves yet. */
interface Branch {
    /** The places where they are, from the first to the last, and which way the branch goes there. */
    places: readonly Point[];
    ways: readonly number[];
    /** How long a leaf is. */
    leaf: number;
    /** From 0 for round leaves to 1 for slim ones. */
    slim: number;
    /** How broad the branch is. */
    thick: number;
    /** Whether it goes on without an end. Then all its leaves are as large. */
    isEndless: boolean;
}

function scene({ seed, values }: How): string {
    const all = PLACES.slice(0, values.branches).map(({ from: [x, y], way, turn, long, leaf, color }, nth) => {
        const throws = dice(`${seed} branch ${nth}`);
        const aside = throws.between(-60, 60);
        const from: Point = x > 1600 ? [x, y + aside] : [x + aside, y];
        const size = (66 + values.size * 1.15) * leaf * throws.between(0.85, 1.15);
        const slim = slimOf(values.slim, throws);
        const count = countOf(long * throws.between(0.9, 1.1), size, slim);
        const bend = turn * (values.bend / 50) * throws.between(0.75, 1.25);
        const start = way + throws.between(-0.12, 0.12) + (turn - bend) / 2;
        const branch = { ...bough(from, start, bend, long, count), leaf: size, slim, thick: 3.4, isEndless: false };
        return { color, drawn: grown(branch, throws, values.berries, COLORS[color]) };
    });
    // What is pale is behind the others.
    const behind = all.filter(({ color }) => color === 2);
    const before = all.filter(({ color }) => color !== 2).reverse();
    return drawing(SCENE.wide, SCENE.high, ...[...behind, ...before].map(({ drawn }) => drawn));
}

/** The branches of a head, the first ones first. All of them come in from its end, and each grows in three steps. */
const ACROSS = [
    { size: 1, swing: 0.26, y: 54, color: 0 },
    { size: 0.8, swing: -0.26, y: 44, color: 2 },
    { size: 0.62, swing: 0.4, y: 50, color: 3 },
] as const;

function head({ seed, values }: How): string {
    const branches = ACROSS.slice(0, Math.ceil(values.branches / 3)).map(({ size, swing, y, color }, nth) => {
        const throws = dice(`${seed} branch ${nth}`);
        const leaf = (38 + values.size * 0.3) * size;
        const slim = slimOf(values.slim, throws);
        const [start, step] = [throws.between(0, 6), stepOf(leaf, slim) * AIRY];
        const far = within((values.branches - nth * 3) / 3);
        const places = Array.from({ length: Math.round(((HEAD.wide - HEAD.from) * far) / step) }, (_, at): Point => {
            const x = HEAD.wide + 30 - at * step;
            return [x, y + Math.sin(x / 105 + start) * swing * values.bend];
        });
        const branch = { places, ways: waysOf(places), leaf, slim, thick: 1.8, isEndless: far === 1 };
        return grown(branch, throws, values.berries, COLORS[color]);
    });
    return behindName("", ...branches.reverse());
}

/** Branches that go from the foot to the top without an end, side by side. */
function tile({ seed, values }: How): string {
    const apart = 190 - values.branches * 9;
    const [wide, high] = [COLORS.length * apart, 480];
    const colors = dice(`${seed} colors`).mixed(COLORS);
    const branches = colors.map((color, nth) => {
        const throws = dice(`${seed} branch ${nth}`);
        const leaf = 34 + values.size * 0.5;
        const slim = slimOf(values.slim, throws);
        const start = throws.between(0, 1);
        const turns = throws.whole(1, 2);
        const steps = 2 * Math.round(high / stepOf(leaf, slim) / AIRY / 2);
        const places = Array.from({ length: steps + 1 }, (_, at): Point => {
            const far = at / steps;
            const swing = (values.bend * 0.5) / turns;
            return [(nth + 0.5) * apart + Math.sin((far * turns + start) * 2 * Math.PI) * swing, high * (1 - far)];
        });
        const branch = { places, ways: waysOf(places), leaf, slim, thick: 1.8, isEndless: true };
        return grown(branch, throws, values.berries, color, [wide, high]);
    });
    return tiled(wide, high, 0.52, "", ...branches);
}

/** How slim the leaves of one branch are: not all are as the slider says. */
const slimOf = (slim: number, throws: Dice): number => within(slim + throws.between(-25, 25), 0, 100) / 100;

/** How much farther the leaves are from each other where a branch has no end. */
const AIRY = 1.25;

/** Half the breadth of a leaf. */
const broadOf = (leaf: number, slim: number): number => leaf * (0.36 - slim * 0.24);

/** How far it is from one leaf to the next, so that they don't cover each other. */
const stepOf = (leaf: number, slim: number): number => Math.max(leaf * 0.29, broadOf(leaf, slim) * 1.3);

const countOf = (long: number, leaf: number, slim: number): number =>
    Math.max(4, Math.round(long / stepOf(leaf, slim)));

/** Places on a branch that turns more and more on its way. */
function bough(from: Point, way: number, turn: number, long: number, count: number) {
    const [places, ways] = [[from], [way]];
    for (let nth = 1; nth <= count; nth += 1) {
        const [x, y] = places[nth - 1];
        const next = way + turn * (nth / count) ** 1.2;
        places.push([x + (Math.cos(next) * long) / count, y + (Math.sin(next) * long) / count]);
        ways.push(next);
    }
    return { places, ways };
}

/** Which way a branch goes at each of its places. */
const waysOf = (places: readonly Point[]): number[] =>
    places.map((_, at) => {
        const [from, to] = [places[Math.max(0, at - 1)], places[Math.min(places.length - 1, at + 1)]];
        return Math.atan2(to[1] - from[1], to[0] - from[0]);
    });

/** A branch with its leaves and berries. With the `sides` of a tile, what goes over one is at the other side too. */
function grown(
    { places, ways, leaf, slim, thick, isEndless }: Branch,
    throws: Dice,
    berries: number,
    { bright, dark, stem, berry }: (typeof COLORS)[number],
    sides?: Point,
): string {
    const [lines, fruits] = [pen().soft(places), pen()];
    const halves = [pen(), pen()] as const;
    const last = places.length - 1;
    places.forEach((place, nth) => {
        const [size, aside, chance, turn] = [
            throws.between(0.84, 1.12),
            throws.between(-0.12, 0.12),
            throws.next(),
            throws.next(),
        ];
        if (nth === 0) return;
        const far = nth / last;
        const isEnd = nth === last && !isEndless;
        // The leaves in the middle are the largest, and those at the end stand closer to the branch.
        const long = leaf * size * (isEndless ? 0.95 : 0.5 + 0.62 * Math.sin(Math.PI * Math.min(1, 0.12 + far * 0.8)));
        const open = isEnd ? 0 : isEndless ? 0.82 : 1.05 - far * 0.5;
        const hand = nth % 2 ? 1 : -1;
        const [toLeaf, toBerries] = [ways[nth] + hand * open + aside, ways[nth] - hand * (0.5 + turn * 0.5)];
        for (const at of copiesOf(place, toLeaf, long, sides)) {
            leafOf(halves, at, toLeaf, long, slim, hand * 0.12);
        }
        if (chance * 100 > berries * 0.5 || isEnd) return;
        for (const at of copiesOf(place, toBerries, leaf * 0.4, sides)) {
            stalks(lines, fruits, at, toBerries, leaf * 0.36);
        }
    });
    return (
        path(lines, { fill: "none", stroke: stem, "stroke-width": thick, "stroke-linecap": "round" }) +
        path(halves[0], { fill: bright }) +
        path(halves[1], { fill: dark }) +
        path(fruits, { fill: "none", stroke: berry, "stroke-width": leaf * 0.1 + 1.6, "stroke-linecap": "round" })
    );
}

/** Where something begins that goes `long` toward `way`: there, and in a tile beyond each edge that it goes over. */
function copiesOf([x, y]: Point, way: number, long: number, sides?: Point): readonly Point[] {
    if (!sides) return [[x, y]];
    const [toX, toY] = [(Math.cos(way) * long) / 2, (Math.sin(way) * long) / 2];
    return repeated(x + toX, y + toY, long * 0.62, ...sides).map(([atX, atY]) => [atX - toX, atY - toY]);
}

/** The two halves of a leaf from a place toward `way`. */
function leafOf(
    [one, other]: readonly [Pen, Pen],
    [x, y]: Point,
    way: number,
    long: number,
    slim: number,
    bend: number,
) {
    const [cos, sin, broad] = [Math.cos(way), Math.sin(way), broadOf(long, slim)];
    const at = (along: number, aside: number): Point => {
        const off = aside * broad + bend * long * along * along;
        return [x + cos * along * long - sin * off, y + sin * along * long + cos * off];
    };
    const [tip, shoulder, round] = [at(1, 0), 0.62 + 0.36 * (1 - slim), 1.35 - 0.6 * slim];
    one.move(x, y)
        .curve(at(0.16, 1.3), at(shoulder, round), ...tip)
        .bend(at(0.5, 0.03), x, y)
        .close();
    other
        .move(x, y)
        .curve(at(0.16, -1.3), at(shoulder, -round), ...tip)
        .bend(at(0.5, -0.1), x, y)
        .close();
}

/** Three berries on their stalks. */
function stalks(lines: Pen, fruits: Pen, [x, y]: Point, way: number, long: number) {
    for (const aside of [-0.5, 0, 0.45]) {
        const far = long * (1 - Math.abs(aside) * 0.4);
        const [toX, toY] = [x + Math.cos(way + aside) * far, y + Math.sin(way + aside) * far];
        lines.move(x, y).bend([x + Math.cos(way) * long * 0.5, y + Math.sin(way) * long * 0.5], toX, toY);
        fruits.dot(toX, toY);
    }
}
