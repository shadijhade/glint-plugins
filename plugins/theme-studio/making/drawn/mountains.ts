// Ranges of mountains, one behind the other, each with mist at its foot. What is far away has less color.

import { type Dice, dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { type Field, field } from "./noise.ts";
import { blend, drawing, glow, graded, path, type Pen, pen, type Point, tag } from "./svg.ts";

export const mountains: Maker = {
    id: "mountains",
    label: "Mountains in mist",
    detail: "Ranges one behind the other, and a low sun",
    uses: ["scene", "head"],
    sliders: [
        slider("ranges", "Mountain ranges", 2, 9, 6),
        slider("height", "Height", 10, 100, 58),
        slider("rough", "Roughness", 0, 100, 50),
        slider("mist", "Mist", 0, 100, 60),
        slider("trees", "Trees", 0, 100, 45),
    ],
    draw: (how) => (how.use === "head" ? head(how) : scene(how)),
};

function scene({ seed, values }: How): string {
    const { wide, high } = SCENE;
    const land = field(dice(`${seed} land`));
    const ranges = rangesOf(values.ranges, (near, nth) => ({
        ridge: ridgeOf(land, nth, values.rough, {
            from: 0,
            wide,
            step: 18 - values.rough / 14,
            long: 420 - near * 160,
            tall: (90 + values.height * 2.9) * (1 - near * 0.6),
            foot: high * (0.56 + near * 0.36),
            peak: [1180 + (nth % 2 ? -150 : 130), 430],
        }),
        tree: 26 + near * 30,
        mist: 180 - values.mist,
    }));
    const { defs, shapes } = drawn(ranges, high, seed, values);
    return drawing(wide, high, tag("defs", {}, defs), sky(ranges, [860, 1330], 74, seed), shapes);
}

function head({ seed, values }: How): string {
    const { from, wide, high } = HEAD;
    const land = field(dice(`${seed} land`));
    const ranges = rangesOf(Math.ceil(values.ranges / 2), (near, nth) => ({
        ridge: ridgeOf(land, nth, values.rough, {
            from,
            wide,
            step: 9 - values.rough / 25,
            long: 230 - near * 70,
            tall: (16 + values.height * 0.53) * (1 - near * 0.5),
            foot: high * (0.72 + near * 0.26),
            peak: [1880 + (nth % 2 ? -190 : 40), 150],
        }),
        tree: 9 + near * 8,
        mist: 40 - values.mist * 0.2,
    }));
    const { defs, shapes } = drawn(ranges, high, seed, values);
    return behindName(defs, sky(ranges, [1640, 1880], 20, seed), shapes);
}

/** A low sun with its light and a few birds. It stands over the ridge where that leaves it the most room. */
function sky(ranges: readonly Range[], [from, to]: readonly [number, number], size: number, seed: number): string {
    // All ridges have their places at the same distances, so the highest line of all is the highest at each of them.
    const line = ranges[0].ridge.map(([x], at): Point => [x, Math.min(...ranges.map(({ ridge }) => ridge[at][1]))]);
    const tops = line
        .filter(([x]) => x >= from && x <= to)
        .map(([x]): Point => [x, Math.min(...line.filter(([at]) => Math.abs(at - x) < size).map(([, y]) => y))]);
    const [x, top] = tops.reduce((lowest, one) => (one[1] > lowest[1] ? one : lowest));
    const y = Math.max(size * 1.4, top - size * 1.2);
    return (
        tag("circle", { cx: x, cy: y, r: size * 5, fill: "url(#sun)" }) +
        tag("circle", { cx: x, cy: y, r: size, fill: "@second" }) +
        birds(dice(`${seed} birds`), [x, y], size / 57)
    );
}

/** Mountains side by side, as they are drawn. */
interface Range {
    /** How near it is: 0 for the farthest and 1 for the nearest. */
    near: number;
    ridge: readonly Point[];
    /** How high a tree on it is. */
    tree: number;
    /** How far under its foot its color has gone into the mist. */
    mist: number;
}

/** So many ranges from the farthest to the nearest, each as `one` makes it. */
const rangesOf = (count: number, one: (near: number, nth: number) => Omit<Range, "near">): Range[] =>
    Array.from({ length: count }, (_, nth) => {
        const near = count === 1 ? 1 : nth / (count - 1);
        return { near, ...one(near, nth) };
    });

/** What a ridge is like. */
interface Lie {
    /** Where it begins, and where it ends. */
    from: number;
    wide: number;
    /** How far it is from one of its points to the next. */
    step: number;
    /** How long and how high its mountains are. */
    long: number;
    tall: number;
    foot: number;
    /** Where the highest ones are, and how far they reach to each side. */
    peak: readonly [at: number, reach: number];
}

function ridgeOf(land: Field, nth: number, rough: number, lie: Lie): Point[] {
    const { from, wide, step, long, tall, foot, peak } = lie;
    const much = 0.25 + rough / 260;
    const ridge: Point[] = [];
    for (let x = from; x < wide + step; x += step) {
        let [sum, share, times] = [0, 1, 1];
        for (let layer = 0; layer < 5; layer += 1) {
            // Where soft land goes through its middle there is an edge, and that is a summit.
            sum += (0.5 - Math.abs(land((x / long) * times + nth * 5.3, nth * 7.7 + layer * 3.1))) * share;
            share *= much;
            times *= 2.1;
        }
        const main = Math.exp(-(((x - peak[0]) / peak[1]) ** 2));
        ridge.push([x, foot - tall * (0.2 + sum * 1.1 + main * 0.6)]);
    }
    return ridge;
}

/** The ranges as shapes, and the mist that each goes into. */
function drawn(ranges: readonly Range[], high: number, seed: number, { mist, trees }: How["values"]) {
    const mists = [glow("sun", "@second", 0.55)];
    const shapes = ranges.map(({ near, ridge, tree, mist: under }, nth) => {
        const top = Math.min(...ridge.map(([, y]) => y));
        const foot = Math.max(...ridge.map(([, y]) => y));
        const strong = Math.round(14 + near * 38);
        const weak = Math.max(2, Math.round(strong * (1 - mist / 105)));
        mists.push(graded(`r${nth}`, blend(`@accent-${strong}`, `@accent-${weak}`), [0, top], [0, foot + under]));
        const lines = pen().straight([...ridge, [ridge[ridge.length - 1][0], high], [ridge[0][0], high]], true);
        if (near > 0.55 && trees > 0) forest(lines, ridge, dice(`${seed} trees ${nth}`), trees / 100, tree);
        return path(lines, { fill: `url(#r${nth})` });
    });
    return { defs: mists.join(""), shapes: shapes.join("") };
}

/** Firs along a ridge, in groups. */
function forest(lines: Pen, ridge: readonly Point[], throws: Dice, much: number, tall: number) {
    const groups = field(throws, 32, 1);
    ridge.forEach(([x, y], at) => {
        const [high, aside] = [tall * throws.between(0.6, 1.25), throws.between(-4, 4)];
        if (groups(at / 9, 0.5) * 0.65 + 0.5 < much) fir(lines, x + aside, y + tall * 0.2, high);
    });
}

function fir(lines: Pen, x: number, y: number, high: number) {
    const half = high * 0.2;
    const [waist, low] = [y - high * 0.6, y];
    lines.straight(
        [
            [x, y - high],
            [x + half * 0.6, waist],
            [x + half * 0.3, waist],
            [x + half, low],
            [x - half, low],
            [x - half * 0.3, waist],
            [x - half * 0.6, waist],
        ],
        true,
    );
}

/** A few birds beside the sun. */
function birds(throws: Dice, [sunX, sunY]: Point, size: number): string {
    const lines = pen();
    const [flockX, high] = [sunX - throws.between(170, 280) * size, sunY - throws.between(0, 110) * size];
    const flockY = Math.max(high, 64 * size);
    for (let nth = throws.whole(3, 6); nth > 0; nth -= 1) {
        const [x, y] = [flockX + throws.between(-90, 90) * size, flockY + throws.between(-40, 40) * size];
        const wing = throws.between(8, 14) * size;
        lines
            .move(x - wing, y - wing * 0.35)
            .bend([x - wing * 0.4, y - wing * 0.6], x, y)
            .bend([x + wing * 0.4, y - wing * 0.6], x + wing, y - wing * 0.35);
    }
    return path(lines, {
        fill: "none",
        stroke: "@text",
        "stroke-opacity": 0.6,
        "stroke-width": 2 * size,
        "stroke-linecap": "round",
    });
}
