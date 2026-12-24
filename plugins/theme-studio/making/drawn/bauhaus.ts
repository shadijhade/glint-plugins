// Squares with circles, halves and quarters of circles, triangles and stripes, as they were taught at the Bauhaus.

import { dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { along } from "./noise.ts";
import { drawing, path, type Pen, pen, type Point } from "./svg.ts";

export const bauhaus: Maker = {
    id: "bauhaus",
    label: "Bauhaus shapes",
    detail: "Circles, triangles and stripes in squares",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Size of the squares", 0, 100, 45),
        slider("many", "How many shapes", 10, 100, 75),
        slider("round", "Round shapes", 0, 100, 65),
        slider("colors", "Colors", 1, 5, 4),
    ],
    draw(how) {
        const { use, values } = how;
        if (use === "pattern") {
            const size = 4 * Math.round(9 + values.size * 0.13);
            const count = Math.max(3, Math.round(440 / size));
            const all = squares(how, size, count, count, () => 1);
            return tiled(count * size, count * size, 0.3, "", all);
        }
        if (use === "head") {
            const size = HEAD.high / (values.size < 30 ? 3 : values.size < 80 ? 2 : 1);
            const there = (x: number) => along(x, 900, 1800);
            return behindName("", squares(how, size, HEAD.wide / size, HEAD.high / size, there));
        }
        const size = SCENE.wide / Math.round(22 - values.size * 0.14);
        const there = (x: number, y: number) => along(x * 0.5 + y * 0.85, 500, 1300);
        return drawing(SCENE.wide, SCENE.high, squares(how, size, SCENE.wide / size, SCENE.high / size, there));
    },
};

const COLORS = [
    { fill: "@accent", much: 0.9 },
    { fill: "@second", much: 0.9 },
    { fill: "@text", much: 0.75 },
    { fill: "@folder", much: 0.9 },
    { fill: "@accent", much: 0.45 },
] as const;

/** Squares of one `size`, so many side by side. `there` is how many of them there are at a place, from 0 to 1. */
function squares(
    { seed, values }: How,
    size: number,
    across: number,
    down: number,
    there: (x: number, y: number) => number,
): string {
    const throws = dice(`${seed} squares`);
    const [pale, all] = [pen(), COLORS.map(() => pen())];
    const [columns, rows] = [Math.ceil(across), Math.ceil(down)];
    // The squares begin at the foot, where all of them are seen whole.
    const top = (down - rows) * size;
    for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
            const [x, y] = [column * size, top + row * size];
            const [chance, kind, color, ground] = [throws.next(), throws.next() * 100, throws.next(), throws.next()];
            const [which, turn] = [throws.next(), throws.whole(0, 3)];
            // The last square is always there, or there could be nothing at all.
            const isLast = row === rows - 1 && column === columns - 1;
            if (chance * 100 > values.many * there(x + size / 2, y + size / 2) && !isLast) continue;
            const shapes = kind < values.round ? ROUND : STRAIGHT;
            const lines = all[Math.floor(color * values.colors)];
            const place = placeOf(x, y, size, turn);
            // A shape alone, on a pale square, or cut out of a square.
            if (ground < 0.3) square(pale, place);
            else if (ground > 0.72) square(lines, place);
            shapes[Math.floor(which * shapes.length)](lines, place);
        }
    }
    const shapes = COLORS.map(({ fill, much }, at) => {
        return path(all[at], { fill, "fill-opacity": much, "fill-rule": "evenodd" });
    });
    return path(pale, { fill: "@accent", "fill-opacity": 0.16 }) + shapes.join("");
}

/** Finds the places in a square: from 0 to 1 to the right and down, as if it weren't turned. */
interface Place {
    size: number;
    at(right: number, down: number): Point;
}

function placeOf(x: number, y: number, size: number, turn: number): Place {
    const at = (right: number, down: number): Point => {
        let [toX, toY] = [right, down];
        for (let nth = 0; nth < turn; nth += 1) [toX, toY] = [1 - toY, toX];
        return [x + toX * size, y + toY * size];
    };
    return { size, at };
}

/** Draws one shape in a square. */
type Shape = (lines: Pen, place: Place) => void;

const square: Shape = (lines, { at }) => lines.straight([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], true);

/** A quarter of a circle round the first corner, so `far` out. One in another is a hole. */
function quarter(lines: Pen, { size, at }: Place, far: number) {
    lines
        .move(...at(0, 0))
        .line(...at(far, 0))
        .arc(far * size, ...at(0, far))
        .close();
}

const ROUND: readonly Shape[] = [
    (lines, place) => quarter(lines, place, 1),
    (lines, place) => [1, 0.75, 0.5, 0.25].forEach((far) => quarter(lines, place, far)),
    (lines, { size, at }) => lines.circle(...at(0.5, 0.5), size / 2),
    (lines, { size, at }) => lines.circle(...at(0.5, 0.5), size / 2).circle(...at(0.5, 0.5), size / 4),
    // Two halves of a circle, one over the other.
    (lines, { size, at }) =>
        [0, 0.5].forEach((down) =>
            lines
                .move(...at(0, down))
                .arc(size / 2, ...at(1, down), false)
                .close(),
        ),
    // A leaf.
    (lines, { size, at }) =>
        lines
            .move(...at(0, 0))
            .arc(size, ...at(1, 1))
            .arc(size, ...at(0, 0))
            .close(),
    (lines, { size, at }) =>
        [0.25, 0.75].forEach((x) => [0.25, 0.75].forEach((y) => lines.circle(...at(x, y), size * 0.15))),
];

const STRAIGHT: readonly Shape[] = [
    (lines, { at }) => lines.straight([at(0, 0), at(1, 0), at(0, 1)], true),
    (lines, { at }) => lines.straight([at(0, 1), at(0.5, 0), at(1, 1)], true),
    // Two triangles that meet in the middle.
    (lines, { at }) =>
        lines.straight([at(0, 0), at(1, 0), at(0.5, 0.5)], true).straight([at(0, 1), at(0.5, 0.5), at(1, 1)], true),
    (lines, { at }) =>
        [0, 0.25, 0.5, 0.75].forEach((from) =>
            lines.straight([at(from, 0), at(from + 0.125, 0), at(from + 0.125, 1), at(from, 1)], true),
        ),
    (lines, { at }) => lines.straight([at(0.25, 0.25), at(0.75, 0.25), at(0.75, 0.75), at(0.25, 0.75)], true),
];
