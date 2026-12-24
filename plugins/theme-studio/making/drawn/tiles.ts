// Star tiles, as on a wall in Morocco. Under them is a net of regular shapes: from the middle of each side go two lines
// at one angle, and where they meet there are stars, with crosses and kites between them.

import { dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { along, field, inRound } from "./noise.ts";
import { drawing, path, pen, type Point } from "./svg.ts";

export const tiles: Maker = {
    id: "tiles",
    label: "Star tiles",
    detail: "Stars and crosses, as on a wall in Morocco",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Size of the tiles", 0, 100, 45),
        slider("points", "Sharpness of the stars", 0, 100, 60),
        slider("gap", "Gaps", 0, 100, 35),
        slider("colors", "Colors", 1, 5, 4),
    ],
    draw(how) {
        const { use, seed, values } = how;
        const net = dice(`${seed} net`).one(NETS);
        if (use === "pattern") {
            const long = net.scale * (22 + values.size * 0.3);
            const [across, down] = [net.wide, net.high].map((side) => Math.max(1, Math.round(300 / side / long)));
            const wide = 4 * Math.round((net.wide * long * across) / 4);
            const high = 4 * Math.round((net.high * long * down) / 4);
            const all = wall(how, net, { wide, high, across, down, isTile: true, there: () => 1 });
            return tiled(wide, high, 0.34, "", all);
        }
        if (use === "head") {
            const long = net.scale * (17 + values.size * 0.26);
            const [across, down] = [HEAD.wide / net.wide / long, HEAD.high / net.high / long];
            const clouds = field(dice(`${seed} clouds`));
            const there = (x: number, y: number) => along(x + clouds(x / 90, y / 90) * 260, 1050, 1750);
            return behindName("", wall(how, net, { ...HEAD, across, down, isTile: false, there }));
        }
        const long = net.scale * (58 + values.size * 0.62);
        const [across, down] = [SCENE.wide / net.wide / long, SCENE.high / net.high / long];
        const clouds = field(dice(`${seed} clouds`));
        const there = (x: number, y: number) => along(x * 0.62 + y * 0.78 + clouds(x / 260, y / 260) * 300, 520, 1250);
        return drawing(SCENE.wide, SCENE.high, wall(how, net, { ...SCENE, across, down, isTile: false, there }));
    },
};

/** Half a turn, as an angle. */
const HALF = Math.PI;

/** A shape of a net. All of its sides are 1 long. */
interface Shape {
    sides: number;
    x: number;
    y: number;
    /** Which way it is from its middle to that of its first side. */
    turn: number;
}

/** Shapes that cover all without a gap, and how far it is until they begin anew. */
interface Net {
    wide: number;
    high: number;
    all: readonly Shape[];
    /** How large its sides are drawn, so that the stars of all nets are about as large. */
    scale: number;
}

/** How far the middle of a side is from the middle of a shape, and how far a corner is. */
const besideOf = (sides: number): number => 0.5 / Math.tan(HALF / sides);
const cornerOf = (sides: number): number => 0.5 / Math.sin(HALF / sides);

/** A net with its largest shapes as the cells of a honeycomb stand, one `step` apart, and the others `around` each. */
function honeycomb(step: number, scale: number, around: readonly Shape[]): Net {
    const [wide, high] = [step, step * Math.sqrt(3)];
    const all = [
        [0, 0],
        [wide / 2, high / 2],
    ].flatMap(([toX, toY]) => around.map((shape) => ({ ...shape, x: shape.x + toX, y: shape.y + toY })));
    return { wide, high, all, scale };
}

/** A shape that is so `far` away in the direction `way`, in degrees as its `turn`. */
const shapeAt = (sides: number, far: number, way: number, turn: number): Shape => ({
    sides,
    x: Math.cos((way / 180) * HALF) * far,
    y: Math.sin((way / 180) * HALF) * far,
    turn: (turn / 180) * HALF,
});

/** Between three shapes that are a `step` from each other. */
const amid = (step: number): number => step / Math.sqrt(3);

const NETS: readonly Net[] = [
    // Octagons and squares.
    {
        wide: 1 + Math.SQRT2,
        high: 1 + Math.SQRT2,
        all: [shapeAt(8, 0, 0, 0), shapeAt(4, 1 + Math.SQRT1_2, 45, 45)],
        scale: 1.45,
    },
    // Dodecagons, hexagons and squares.
    honeycomb(3 + Math.sqrt(3), 0.95, [
        shapeAt(12, 0, 0, 0),
        ...[0, 60, 120].map((way) => shapeAt(4, (3 + Math.sqrt(3)) / 2, way, way)),
        ...[30, 90].map((way) => shapeAt(6, amid(3 + Math.sqrt(3)), way, 30)),
    ]),
    // Dodecagons and triangles.
    honeycomb(2 + Math.sqrt(3), 1.05, [
        shapeAt(12, 0, 0, 0),
        shapeAt(3, amid(2 + Math.sqrt(3)), 30, 90),
        shapeAt(3, amid(2 + Math.sqrt(3)), 90, 30),
    ]),
    // Hexagons, squares and triangles.
    honeycomb(1 + Math.sqrt(3), 1.4, [
        shapeAt(6, 0, 0, 0),
        ...[0, 60, 120].map((way) => shapeAt(4, (1 + Math.sqrt(3)) / 2, way, way)),
        shapeAt(3, amid(1 + Math.sqrt(3)), 30, 30),
        shapeAt(3, amid(1 + Math.sqrt(3)), 90, 90),
    ]),
];

/** The colors, which are given to the kinds of pieces by chance. */
const COLORS = [
    { fill: "@accent", much: 0.9 },
    { fill: "@second", much: 0.9 },
    { fill: "@accent", much: 0.42 },
    { fill: "@folder", much: 0.85 },
    { fill: "@text", much: 0.7 },
] as const;

/** Where a wall is, and how many times its net is on it. */
interface Wall {
    wide: number;
    high: number;
    across: number;
    down: number;
    isTile: boolean;
    /** How many of the tiles are at a place, from 0 to 1. What is at the edge of them has come loose. */
    there(x: number, y: number): number;
}

function wall({ seed, values }: How, net: Net, { wide, high, across, down, isTile, there }: Wall): string {
    const [unitX, unitY] = [wide / across / net.wide, high / down / net.high];
    const colors = dice(`${seed} colors`).mixed(COLORS.slice(0, values.colors));
    const lines = colors.map(() => pen());
    const throws = dice(`${seed} loose`);
    for (const { kind, x: atX, y: atY, outlines } of piecesOf(net, Math.ceil(across), Math.ceil(down), values)) {
        const [x, y] = [atX * unitX, atY * unitY];
        const [chance, way, far, turn] = [throws.next(), throws.next(), throws.next(), throws.between(-1, 1)];
        const here = there(x, y);
        if (chance > here * 1.6 || isOut(x, wide, unitX) || isOut(y, high, unitY)) continue;
        const loose = isTile ? 0 : (1 - here) ** 2;
        const toX = x + Math.cos(way * 2 * HALF) * far * loose * unitX;
        const toY = y + Math.sin(way * 2 * HALF) * far * loose * unitY;
        const [cos, sin] = [Math.cos(turn * loose * 1.5), Math.sin(turn * loose * 1.5)];
        for (const corners of outlines) {
            const placed = corners.map(([x, y]): Point => {
                return [toX + (x * cos - y * sin) * unitX, toY + (x * sin + y * cos) * unitY];
            });
            lines[kind % colors.length].straight(placed, true);
        }
    }
    return colors
        .map(({ fill, much }, at) => path(lines[at], { fill, "fill-opacity": much, "fill-rule": "evenodd" }))
        .join("");
}

/** Whether a place is so far out that no piece there is seen. */
const isOut = (place: number, side: number, unit: number): boolean => place < -2 * unit || place > side + 2 * unit;

/** A piece of a wall. */
interface Piece {
    /** Which of the colors it has. */
    kind: number;
    x: number;
    y: number;
    /** Its outlines, from its middle. One in another is a hole. */
    outlines: readonly (readonly Point[])[];
}

/** A corner of a net, and the shapes that meet there: which way each is from it, and how many sides it has. */
interface Corner {
    x: number;
    y: number;
    around: { way: number; sides: number }[];
}

/** All pieces of a net that is there so many times, and once more on each side. */
function piecesOf(net: Net, across: number, down: number, { points, gap }: How["values"]): Piece[] {
    const angle = ((46 + points * 0.32) / 180) * HALF;
    const joint = 0.012 + gap * 0.0011;
    const largest = Math.max(...net.all.map(({ sides }) => sides));
    const pieces: Piece[] = [];
    const corners = new Map<string, Corner>();
    for (let row = -1; row <= down; row += 1) {
        for (let column = -1; column <= across; column += 1) {
            for (const { sides, turn, x, y } of net.all) {
                const shape = { sides, turn, x: x + column * net.wide, y: y + row * net.high };
                pieces.push(...starsOf(shape, angle, joint, sides === largest));
                meet(corners, shape);
            }
        }
    }
    for (const { x, y, around } of corners.values()) {
        // At the edge of the wall there are corners that not all of their shapes are at.
        const all = around.reduce((sum, { sides }) => sum + HALF - (2 * HALF) / sides, 0);
        if (all > 2 * HALF - 0.01) pieces.push({ kind: 2, x, y, outlines: [betweenOf(around, angle, joint)] });
    }
    return pieces;
}

/** Adds a shape to each of the `corners` that it has, and those that aren't there yet. */
function meet(corners: Map<string, Corner>, { sides, turn, x, y }: Shape) {
    for (let nth = 0; nth < sides; nth += 1) {
        const way = turn + ((2 * nth + 1) * HALF) / sides;
        const [atX, atY] = [x + Math.cos(way) * cornerOf(sides), y + Math.sin(way) * cornerOf(sides)];
        const name = `${Math.round(atX * 100)} ${Math.round(atY * 100)}`;
        const corner = corners.get(name) ?? { x: atX, y: atY, around: [] };
        corner.around.push({ way: inRound(way + HALF, 2 * HALF), sides });
        corners.set(name, corner);
    }
}

/** How far the hollows of a star are from the corner of the net that each points to. */
const hollowOf = (sides: number, angle: number): number => (0.5 * Math.sin(angle)) / Math.cos(angle - HALF / sides);

/** The star in a shape of the net. One of the largest has a smaller star in it. */
function starsOf({ sides, turn, x, y }: Shape, angle: number, joint: number, isLargest: boolean): Piece[] {
    const far = besideOf(sides) - joint / Math.cos(angle);
    const near = cornerOf(sides) - hollowOf(sides, angle) - joint / Math.cos(angle - HALF / sides);
    if (far < 0.08) return [];
    const star = starOf(sides, far, Math.max(0.02, near), turn);
    if (!isLargest) return [{ kind: sides === 4 ? 1 : 3, x, y, outlines: [star] }];
    const inner = turn + HALF / sides;
    const hole = starOf(sides, near * 0.86, near * 0.62, inner);
    const heart = starOf(sides, near * 0.86 - joint * 3, near * 0.62 - joint * 3, inner);
    return [
        { kind: 0, x, y, outlines: [star, hole] },
        { kind: 1, x, y, outlines: [heart] },
    ];
}

/** A star with its points so `far` and its hollows so `near`. */
const starOf = (sides: number, far: number, near: number, turn: number): Point[] =>
    Array.from({ length: sides * 2 }, (_, at): Point => {
        const [way, long] = [turn + (at * HALF) / sides, at % 2 === 0 ? far : near];
        return [Math.cos(way) * long, Math.sin(way) * long];
    });

/** What is left at a corner of the net between the stars `around` it. */
function betweenOf(around: Corner["around"], angle: number, joint: number): Point[] {
    return [...around]
        .sort((one, other) => one.way - other.way)
        .flatMap(({ way, sides }): Point[] => {
            const hollow = hollowOf(sides, angle) - joint / Math.cos(angle - HALF / sides);
            const [side, beside] = [way + HALF / 2 - HALF / sides, 0.5 - joint / Math.sin(angle)];
            return [
                [Math.cos(way) * hollow, Math.sin(way) * hollow],
                [Math.cos(side) * beside, Math.sin(side) * beside],
            ];
        });
}
