// Ways that wind over the whole drawing and never end: in each square there are two pieces of a way, turned by chance.

import { type Dice, dice } from "../chance.ts";
import { behindName, behindWindow, HEAD, type How, type Maker, SCENE, slider, tiled } from "./maker.ts";
import { inRound } from "./noise.ts";
import { path, type Pen, pen, short, tag } from "./svg.ts";

export const paths: Maker = {
    id: "paths",
    label: "Winding paths",
    detail: "Ways that turn, cross and come back",
    uses: ["scene", "pattern", "head"],
    sliders: [
        slider("size", "Size of the bends", 0, 100, 40),
        slider("lines", "Lines side by side", 1, 6, 3),
        slider("cross", "Crossings", 0, 100, 25),
        slider("colored", "Colored paths", 0, 100, 40),
    ],
    draw(how) {
        const { use, values } = how;
        if (use === "pattern") {
            const size = 4 * Math.round(10 + values.size * 0.15);
            const across = 2 * Math.round(220 / size);
            const { defs, drawn } = network(how, size, across, across);
            return tiled(across * size, across * size, 0.55, defs, drawn);
        }
        if (use === "head") {
            const size = HEAD.high / (values.size < 25 ? 3 : values.size < 75 ? 2 : 1);
            const { defs, drawn } = network(how, size, Math.round(HEAD.wide / size), Math.round(HEAD.high / size));
            return behindName(defs, drawn);
        }
        const across = Math.round(1600 / (80 + values.size * 1.6));
        const size = SCENE.wide / across;
        const { defs, drawn } = network(how, size, across, Math.ceil(SCENE.high / size));
        return behindWindow(defs, drawn);
    },
};

/** How many nets are thrown. The one whose longest way is the shortest is taken, for it shows the most colors. */
const TRIES = 8;

/** The sides of a square, in the order of a clock. */
const [TOP, RIGHT, FOOT, LEFT] = [0, 1, 2, 3];

/** The two sides of a square that each piece of a way joins. The last two go under those before them. */
const PIECES = [
    [TOP, LEFT],
    [TOP, RIGHT],
    [RIGHT, FOOT],
    [FOOT, LEFT],
    [TOP, FOOT],
    [LEFT, RIGHT],
    [TOP, FOOT],
    [LEFT, RIGHT],
] as const;

/** The two pieces in a square: two bends, or one way over the other. */
const BENDS = [
    [0, 2],
    [1, 3],
] as const;

const CROSSES = [
    [4, 7],
    [5, 6],
] as const;

/** What a way looks like. The first look is for those without a color of their own. */
const LOOKS = [
    { stroke: "@accent", much: 0.28 },
    { stroke: "@accent", much: 0.85 },
    { stroke: "@second", much: 0.9 },
    { stroke: "@folder", much: 0.85 },
] as const;

/** The number of a side of a square. Two squares have a side in common, and so its number. */
function sideOf(square: number, side: number, across: number, down: number): number {
    const [column, row] = [square % across, Math.floor(square / across)];
    const [toColumn, toRow] = [column + (side === RIGHT ? 1 : 0), row + (side === FOOT ? 1 : 0)];
    const at = inRound(toRow, down) * across + inRound(toColumn, across);
    return at * 2 + (side === TOP || side === FOOT ? 0 : 1);
}

/** The two pieces of each square, and for each piece the number of the way that it is a part of. */
interface Net {
    squares: readonly (readonly number[])[];
    ways: readonly (readonly number[])[];
}

/** A net thrown by chance: `cross` is how many of a hundred squares have a crossing. */
function netOf(throws: Dice, across: number, down: number, cross: number): Net {
    const squares = Array.from({ length: across * down }, () => {
        const [chance, turn] = [throws.next() * 100, throws.whole(0, 1)];
        return chance < cross ? CROSSES[turn] : BENDS[turn];
    });
    const sides = squares.map((pieces, square) => {
        return pieces.map((piece) => PIECES[piece].map((side) => sideOf(square, side, across, down)));
    });
    const ways = joined(across * down * 2, sides.flat());
    return { squares, ways: sides.map((pieces) => pieces.map(([first]) => ways[first])) };
}

const longestOf = ({ ways }: Net): number => Math.max(...lengthsOf(ways.flat()).values());

function network({ seed, values }: How, size: number, across: number, down: number): { defs: string; drawn: string } {
    const nets = Array.from({ length: TRIES }, (_, nth) => {
        return netOf(dice(`${seed} squares ${nth}`), across, down, values.cross * 0.6);
    });
    const { squares, ways } = nets.reduce((best, one) => (longestOf(one) < longestOf(best) ? one : best));
    const looks = looksOf(ways.flat(), values.colored / 100, dice(`${seed} colors`));
    const uses = LOOKS.map(() => "");
    squares.forEach((pieces, square) => {
        const [x, y] = [short((square % across) * size), short(Math.floor(square / across) * size)];
        pieces.forEach((piece, at) => {
            uses[looks.get(ways[square][at]) ?? 0] += `<use href='#p${piece}' x='${x}' y='${y}'/>`;
        });
    });
    const thin = (size * 0.4) / (2 * values.lines - 1);
    const defs = PIECES.map((_, piece) => path(pieceOf(piece, size, values.lines, thin), { id: `p${piece}` })).join("");
    const drawn = LOOKS.map(({ stroke, much }, at) => {
        return uses[at] ? tag("g", { stroke, opacity: much }, uses[at]) : "";
    });
    return { defs, drawn: tag("g", { fill: "none", "stroke-width": thin }, drawn.join("")) };
}

/** For each side the number of the way that goes over it, where each of the `pieces` joins two sides. */
function joined(sides: number, pieces: readonly (readonly number[])[]): number[] {
    const ways = Array.from({ length: sides }, (_, side) => side);
    const endOf = (side: number): number => {
        while (ways[side] !== side) side = ways[side] = ways[ways[side]];
        return side;
    };
    for (const [from, to] of pieces) ways[endOf(from)] = endOf(to);
    return ways.map((_, side) => endOf(side));
}

/** How many pieces each way has. */
function lengthsOf(ways: readonly number[]): Map<number, number> {
    const long = new Map<number, number>();
    for (const way of ways) long.set(way, (long.get(way) ?? 0) + 1);
    return long;
}

/** Which of `LOOKS` each way has. So `much` of them have a color, as often among the long ones as among the short. */
function looksOf(ways: readonly number[], much: number, throws: Dice): Map<number, number> {
    const order = [...lengthsOf(ways)].sort((one, other) => other[1] - one[1]);
    const colors = throws.mixed([1, 2, 3]);
    return new Map(
        order.map(([way], nth) => {
            const [count, next] = [nth, nth + 1].map((nth) => Math.floor(0.5 + nth * much));
            return [way, next > count ? colors[count % colors.length] : 0];
        }),
    );
}

/** The lines of one piece of a way. Each begins and ends a little beyond the square, or a seam would be seen there. */
function pieceOf(piece: number, size: number, lines: number, thin: number): Pen {
    const drawn = pen();
    const middle = size / 2;
    const [from, to] = [-1, size + 1];
    for (let nth = 0; nth < lines; nth += 1) {
        const aside = (2 * nth - lines + 1) * thin;
        const [near, far] = [middle + aside, middle - aside];
        if (piece === 0) drawn.move(near, from).line(near, 0).arc(near, 0, near).line(from, near);
        if (piece === 1) drawn.move(far, from).line(far, 0).arc(near, size, near, false).line(to, near);
        if (piece === 2) drawn.move(to, far).line(size, far).arc(near, far, size, false).line(far, to);
        if (piece === 3) drawn.move(near, to).line(near, size).arc(near, 0, far, false).line(from, far);
        if (piece === 4) drawn.move(near, from).line(near, to);
        if (piece === 5) drawn.move(from, near).line(to, near);
        // What goes under is not there where the other one is, and a little around it.
        const gap = size * 0.27;
        if (piece === 6)
            drawn
                .move(near, from)
                .line(near, middle - gap)
                .move(near, middle + gap)
                .line(near, to);
        if (piece === 7)
            drawn
                .move(from, near)
                .line(middle - gap, near)
                .move(middle + gap, near)
                .line(to, near);
    }
    return drawn;
}
