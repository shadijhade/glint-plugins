// Little creatures by chance: a body with marks on it, a face, and what else can grow on a creature. The parts are
// drawn as rows of letters, and of each only the left half is there: the right one is the same in a mirror.

import type { Dice } from "../chance.ts";
import { type Ink, type Pad, padOf } from "./pad.ts";

/** What a sign by chance is painted in. */
export interface Dyes {
    /** The eyes and the mouth. */
    line: Ink;
    /** Most of it. */
    skin: Ink;
    /** What is on the skin. */
    mark: Ink;
    /** The small things that catch the eye. */
    spark: Ink;
}

/** The dye that a letter stands for. A dot stands for none. */
const LETTERS: Readonly<Record<string, keyof Dyes>> = { "#": "line", s: "skin", m: "mark", p: "spark" };

/** The left half of something in rows of letters. What is on their right end is nearest to the middle. */
type Part = readonly string[];

const SIDE = 16;
const HALF = SIDE / 2;

/** A body: how many cells it goes to the side in each of its rows, and in which of them the eyes and the arms are. */
interface Body {
    rows: readonly number[];
    eyes: number;
    arms: number;
}

const BODIES: readonly Body[] = [
    { rows: [3, 5, 6, 6, 6, 6, 6, 5, 3], eyes: 3, arms: 5 },
    { rows: [3, 4, 5, 5, 5, 5, 5, 4, 3], eyes: 3, arms: 5 },
    { rows: [2, 4, 5, 5, 5, 5, 5, 5, 5, 5], eyes: 3, arms: 6 },
    { rows: [4, 5, 5, 5, 5, 5, 5, 4], eyes: 2, arms: 5 },
    { rows: [5, 6, 6, 6, 6, 6, 5], eyes: 1, arms: 4 },
    { rows: [2, 3, 4, 4, 5, 6, 6, 6, 5], eyes: 3, arms: 4 },
    { rows: [3, 5, 5, 5, 5, 4, 3, 4, 4, 3], eyes: 2, arms: 7 },
    { rows: [4, 6, 6, 6, 5, 3, 3, 4, 3], eyes: 1, arms: 7 },
    { rows: [1, 2, 4, 5, 6, 6, 6, 6, 5], eyes: 3, arms: 3 },
    { rows: [2, 4, 5, 6, 6, 4, 4, 3], eyes: 2, arms: 6 },
];

/** What grows at the sides of a head: ears, round ones, long ones, feelers and horns. */
const EARS: readonly Part[] = [
    ["ss.", "sss"],
    ["ss", "sm"],
    ["ss", "sm", "sm", "ss"],
    ["p.", "s.", ".s"],
    ["pp", ".p"],
];

/** What grows on top of a head: nothing, a sprout and a crest. */
const CRESTS: readonly Part[] = [[], ["pp.", "..p", "..p"], [".p", "pp"]];

/** What is at the sides of a body: short arms, arms that go up, arms that hang down, and wings. */
const ARMS: readonly Part[] = [
    ["s", "s"],
    ["s.", "ss"],
    ["ss", "s."],
    ["p.", "pp", "pp", ".p"],
];

/** Eyes of all kinds, the last of them cross. */
const EYES: readonly Part[] = [["#", "#"], ["##", "##"], ["ppp", "p#p", "ppp"], ["##"], ["#.", ".#"]];

/** One large eye in the middle. */
const ONE_EYE: Part = [".pp", "pp#", ".p#"];

/** A smile, a small mouth, a straight one, one with teeth, one with the tongue out, and a beak. */
const MOUTHS: readonly Part[] = [["#.", ".#"], ["#"], ["##"], ["###", ".p."], ["##", ".p"], ["pp", ".p"]];

/** Where feet are below a body that goes `wide` cells to the side: large ones, thin ones, many, and a hem. */
const FEET: readonly ((aside: number, wide: number) => boolean)[] = [
    (aside, wide) => aside >= wide - 2,
    (aside, wide) => aside === wide - 1,
    (aside) => aside % 2 === 0,
    (aside) => aside % 3 > 0,
];

/** A cell of a body: how far it is from the middle, from the edge at its side, below the eyes and from the last row. */
interface Spot {
    aside: number;
    fromEdge: number;
    belowEyes: number;
    fromFoot: number;
}

/** What a skin has: nothing, a belly, cheeks, stripes, spots, a cap, trousers, and a rim. */
const MARKS: readonly ((spot: Spot) => boolean)[] = [
    () => false,
    ({ belowEyes, fromEdge }) => belowEyes > 1 && fromEdge > 1,
    ({ belowEyes, fromEdge }) => belowEyes === 2 && fromEdge < 2,
    ({ belowEyes, fromEdge }) => belowEyes > 1 && belowEyes % 2 === 0 && fromEdge < 3,
    ({ belowEyes, aside }) => (belowEyes < 0 || belowEyes > 1) && aside > 1 && (aside + 2 * belowEyes + 11) % 5 === 0,
    ({ belowEyes }) => belowEyes < 0,
    ({ fromFoot }) => fromFoot < 2,
    ({ fromEdge, fromFoot }) => fromEdge === 0 || fromFoot === 0,
];

/** Draws on the left half of a sign. Places are counted from the middle to the side, and from the top of the body. */
interface Pencil {
    put(letter: string, aside: number, down: number): void;
    /** Puts a part down with its right end and its first row at this place. */
    stamp(part: Part, aside: number, down: number): void;
    /** All that has been drawn, with the right half. */
    pad(): Pad;
}

function pencilWith(dyes: Dyes, top: number): Pencil {
    const cells: (Ink | undefined)[] = [];
    const put = (letter: string, aside: number, down: number) => {
        const y = top + down;
        // The outermost cells are kept for the outline.
        const isInside = aside < HALF - 1 && y > 0 && y < SIDE - 1;
        if (isInside && letter !== ".") cells[y * HALF + aside] = dyes[LETTERS[letter]];
    };
    return {
        put,
        stamp: (part, aside, down) =>
            part.forEach((row, nth) => {
                [...row].reverse().forEach((letter, more) => put(letter, aside + more, down + nth));
            }),
        pad: () => padOf(SIDE, (x, y) => cells[y * HALF + (x < HALF ? HALF - 1 - x : x - HALF)]),
    };
}

function drawSkin({ put }: Pencil, chance: Dice, { rows, eyes }: Body): void {
    const isMarked = chance.one(MARKS);
    rows.forEach((wide, down) => {
        for (let aside = 0; aside < wide; aside += 1) {
            const spot = {
                aside,
                fromEdge: wide - 1 - aside,
                belowEyes: down - eyes,
                fromFoot: rows.length - 1 - down,
            };
            put(isMarked(spot) ? "m" : "s", aside, down);
        }
    });
}

function drawFace({ stamp }: Pencil, chance: Dice, body: Body): void {
    const eyes = chance.does(0.15) ? ONE_EYE : chance.one(EYES);
    const row = body.eyes - (eyes.length > 2 ? 1 : 0);
    // There is skin all round the eyes, so that they never run into the outline.
    const room = Math.min(...body.rows.slice(body.eyes - 1, row + eyes.length + 1)) - 1 - eyes[0].length;
    const least = eyes[0].length > 2 ? 0 : 1;
    const apart = eyes === ONE_EYE ? 0 : chance.whole(least, Math.max(least, Math.min(3, room)));
    stamp(eyes, apart, row);
    if (chance.does(0.85)) stamp(chance.one(MOUTHS), 0, body.eyes + 3);
}

function drawLimbs({ put, stamp }: Pencil, chance: Dice, { rows, arms }: Body, legs: number): void {
    if (chance.does(0.75)) {
        const part = chance.one(ARMS);
        stamp(part, rows[arms], arms - Math.floor(part.length / 2));
    }
    const wide = rows[rows.length - 1];
    const isFoot = chance.one(FEET);
    const letter = chance.one(["s", "s", "p"]);
    for (let at = 0; at < wide * legs; at += 1) {
        const aside = at % wide;
        if (isFoot(aside, wide)) put(letter, aside, rows.length + Math.floor(at / wide));
    }
}

/** A creature, without its outline. */
export function creature(chance: Dice, dyes: Dyes): Pad {
    const body = chance.one(BODIES);
    const { rows } = body;
    const hasEars = chance.does(0.6);
    const crown = chance.one(hasEars ? EARS : CRESTS);
    const room = SIDE - 2 - rows.length - crown.length;
    const legs = Math.min(room, chance.whole(0, 2));
    const pencil = pencilWith(dyes, 1 + crown.length + Math.floor((room - legs) / 2));

    drawSkin(pencil, chance, body);
    // Ears are at the sides of the head, and never so near to each other that the outline fills what is between them.
    const aside = hasEars ? Math.max(2, Math.min(5, rows[1]) - 2) : 0;
    pencil.stamp(crown, aside, rows.findIndex((wide) => wide > aside) - crown.length);
    drawLimbs(pencil, chance, body, legs);
    drawFace(pencil, chance, body);
    return pencil.pad();
}
