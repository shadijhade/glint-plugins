// Sashiko, as it is sewn in Japan: rows of even stitches in both directions. All that is chosen is whether a row begins
// with a stitch or with a gap, and that is enough for shapes.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { path, pen, type Point, short } from "./svg.ts";

export const stitches: Maker = {
    id: "stitches",
    label: "Sashiko stitches",
    detail: "Rows of stitches that form shapes",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Length of the stitches", 0, 100, 40),
        slider("order", "Regularity", 0, 100, 50),
        slider("tint", "Color in the shapes", 0, 100, 50),
        slider("thread", "Thickness of the thread", 0, 100, 40),
    ],
    draw(how) {
        const { use, values } = how;
        if (use === "pattern") {
            const long = 14 + Math.round(values.size * 0.18);
            return tiled(ROWS * long, ROWS * long, 0.5, "", cloth(how, long, ROWS, ROWS, true));
        }
        if (use === "head") {
            const long = HEAD.high / Math.round(8 - values.size * 0.04);
            return behindName("", cloth(how, long, HEAD.wide / long, HEAD.high / long, false));
        }
        const long = SCENE.wide / Math.round(64 - values.size * 0.4);
        return behindWindow("", cloth(how, long, SCENE.wide / long, SCENE.high / long, false));
    },
};

/** How many rows a tile has in each direction. It can be divided by each length that a motif has. */
const ROWS = 24;

/** The colors of the shapes. Each is for those that have no more than `most` squares. */
const SHAPES = [
    { most: 5, fill: "@second", much: 0.95 },
    { most: 24, fill: "@accent", much: 0.62 },
    { most: Infinity, fill: "@accent", much: 0.26 },
] as const;

/** So many squares, each `long` at a side, with the stitches between them. */
function cloth({ seed, values }: How, long: number, across: number, down: number, isTile: boolean): string {
    const throws = dice(`${seed} rows`);
    // Whether the thread at the left of a column, or that over a row, begins with a gap.
    const upright = beginningsOf(throws, Math.ceil(across), values.order, isTile);
    const level = beginningsOf(throws, Math.ceil(down), values.order, isTile);
    const colors = values.tint > 0 ? filled(shapesOf(upright, level, isTile), upright.length, long, values.tint) : "";
    return colors + threads(upright, level, long, long * (0.07 + values.thread * 0.0019), isTile);
}

/** The colors in the shapes, in one broad line for all squares of a shape that are side by side. */
function filled(shapes: readonly number[], columns: number, long: number, tint: number): string {
    const fills = SHAPES.map(() => pen());
    for (let from = 0, to = 0; from < shapes.length; from = to) {
        const [kind, column, y] = [shapes[from], from % columns, (Math.floor(from / columns) + 0.5) * long];
        for (to = from + 1; to % columns !== 0 && shapes[to] === kind;) to += 1;
        if (kind >= 0) fills[kind].move(column * long, y).line((column + to - from) * long, y);
    }
    return SHAPES.map(({ fill, much }, kind) =>
        path(fills[kind], { stroke: fill, "stroke-opacity": much * (tint / 100), "stroke-width": long }),
    ).join("");
}

/** The threads in both directions, each `thick`, as lines of dashes that begin with a stitch or with a gap. */
function threads(
    upright: readonly boolean[],
    level: readonly boolean[],
    long: number,
    thick: number,
    isTile: boolean,
): string {
    const [wide, high] = [upright.length * long, level.length * long];
    const [early, late] = [pen(), pen()];
    // The threads at the first edges are cut in two there, so their other halves are at the last ones.
    [...upright, upright[0]].forEach((isLate, nth) => {
        (isLate ? late : early).move(nth * long, 0).line(nth * long, high);
    });
    [...level, level[0]].forEach((isLate, nth) => {
        (isLate ? late : early).move(0, nth * long).line(wide, nth * long);
    });
    const stitch = long * 0.8 - thick;
    const look = {
        fill: "none",
        stroke: isTile ? "@text" : "@accent",
        "stroke-opacity": isTile ? 0.65 : undefined,
        "stroke-width": thick,
        "stroke-linecap": "round",
        "stroke-dasharray": `${short(stitch, 2)} ${short(2 * long - stitch, 2)}`,
    };
    const start = 2 * long - (long - stitch) / 2;
    return (
        path(early, { ...look, "stroke-dashoffset": start }) +
        path(late, { ...look, "stroke-dashoffset": start - long })
    );
}

/** Which rows begin with a gap: as a motif has it that comes again and again, and for the rest of them by chance. */
function beginningsOf(throws: Dice, count: number, order: number, isTile: boolean): boolean[] {
    const half = Array.from({ length: throws.one([3, 4, 6]) }, () => throws.does(0.5));
    const motif = [...half, ...[...half].reverse()];
    const all = Array.from({ length: count }, (_, at) => {
        const [chance, other] = [throws.next() * 100, throws.does(0.5)];
        return chance < order ? motif[at % motif.length] : other;
    });
    // Shapes go on over the edge of a tile only if so many rows begin with a gap that the number is even.
    if (isTile && all.filter(Boolean).length % 2 === 1) all[count - 1] = !all[count - 1];
    return all;
}

/** The squares beside one, as steps to the right and down. */
const BESIDE: readonly Point[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
];

/** For each square which of `SHAPES` it is in, or -1 where it is between them. */
function shapesOf(upright: readonly boolean[], level: readonly boolean[], isTile: boolean): number[] {
    const [columns, rows] = [upright.length, level.length];
    const isIn: boolean[] = [];
    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            // Over a stitch one goes out of a shape or into one.
            const at = row * columns + column;
            if (column > 0) isIn[at] = isIn[at - 1] !== ((row % 2 === 1) === upright[column]);
            else isIn[at] = row > 0 && isIn[at - columns] !== !level[row];
        }
    }
    const kinds = isIn.map(() => -1);
    const isSeen = isIn.map((isIn) => !isIn);
    for (let first = 0; first < isIn.length; first += 1) {
        if (isSeen[first]) continue;
        const shape = [first];
        isSeen[first] = true;
        for (const at of shape) {
            const [column, row] = [at % columns, Math.floor(at / columns)];
            for (const [aside, below] of BESIDE) {
                let [x, y] = [column + aside, row + below];
                if (isTile) [x, y] = [(x + columns) % columns, (y + rows) % rows];
                const next = y * columns + x;
                if (x < 0 || y < 0 || x >= columns || y >= rows || isSeen[next]) continue;
                isSeen[next] = true;
                shape.push(next);
            }
        }
        const kind = SHAPES.findIndex(({ most }) => shape.length <= most);
        for (const at of shape) kinds[at] = kind;
    }
    return kinds;
}
