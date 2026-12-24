// Ornaments by chance: flowers, stars and tiles, in rings of a few inks round their middle. They are the same from all
// four sides, and in a mirror.

import type { Dice } from "../chance.ts";
import type { Dyes } from "./creature.ts";
import { type Ink, type Pad, padOf } from "./pad.ts";

const SIDE = 16;

/** How far it is from the middle to the edge of the last cell that isn't kept for the outline. */
const REACH = SIDE / 2 - 1;

/** The inks of each ring from the middle on: what its petals are painted in, and what is between them. */
function ringsOf(chance: Dice, { skin, mark, spark }: Dyes, petals: number): (readonly [petal: Ink, between: Ink])[] {
    const rings: [Ink, Ink][] = [[spark, spark]];
    for (let ring = 1; ring < 4; ring += 1) {
        const [last] = rings[ring - 1];
        const others = [...new Set([skin, mark, spark])].filter((ink) => ink !== last);
        const [petal = last, between = petal] = chance.mixed(others);
        // Only the last ring is long enough for twelve petals.
        const hasPetals = chance.does(0.6) && (petals < 12 || ring === 3);
        rings.push([petal, hasPetals ? between : petal]);
    }
    return rings;
}

/** An ornament without its outline. */
export function ornament(chance: Dice, dyes: Dyes): Pad {
    const petals = chance.one([4, 4, 8, 8, 12]);
    const rings = ringsOf(chance, dyes, petals);
    const bounds = [chance.between(0.17, 0.28), chance.between(0.36, 0.52), chance.between(0.6, 0.78)];
    const isStraight = chance.does(0.5);
    const deep = chance.between(0.05, 0.22);
    // How far the ornament goes at a turn, and whether a petal is there: 1 in the middle of one, and -1 between two.
    const petalAt = (turn: number) => Math.cos(petals * turn) * (isStraight ? 1 : -1);
    const rimAt = (turn: number) => 1 - deep + deep * petalAt(turn);
    const turns = Array.from({ length: 46 }, (_, degrees) => (degrees * Math.PI) / 180);
    const widest = Math.max(...turns.map((turn) => rimAt(turn) * Math.cos(turn)));
    return padOf(SIDE, (x, y) => {
        const aside = [x, y].map((at) => Math.abs(at + 0.5 - SIDE / 2));
        const [near, far] = [Math.min(...aside), Math.max(...aside)];
        const turn = Math.atan2(near, far);
        const out = Math.hypot(near, far) / REACH;
        if (out * widest > rimAt(turn)) return undefined;
        const [petal, between] = rings[bounds.filter((bound) => out > bound).length];
        return petalAt(turn) > 0 ? petal : between;
    });
}
