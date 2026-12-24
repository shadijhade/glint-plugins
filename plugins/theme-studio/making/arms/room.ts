// How much room a charge has on a shield. Wherever it lies, it keeps away from the edge.

import type { Point } from "../drawn/svg.ts";
import { type Charge, pathOf, sizeOf } from "./charges.ts";
import type { Place, Shield } from "./shields.ts";

/** How far a charge is from the edge of the shield, so that the rim is clear of it, and from what it lies beside. */
const [RIM, GAP] = [13, 5];

/** How many numbers each step of a path has. */
const STEPS: Readonly<Record<string, number>> = { m: 2, l: 2, h: 1, v: 1, c: 6, z: 0 };

/** Where the steps of a path end, from the middle of its square. */
function cornersOf(path: string): Point[] {
    const corners: Point[] = [];
    let [x, y, startX, startY] = [-50, -50, -50, -50];
    for (const [, letter, said] of path.matchAll(/([mlhvcz])([^mlhvcz]*)/g)) {
        if (letter === "z") [x, y] = [startX, startY];
        const numbers = (said.match(/-?(?:\d*\.\d+|\d+)/g) ?? []).map(Number);
        for (let at = STEPS[letter]; at > 0 && at <= numbers.length; at += STEPS[letter]) {
            if (letter !== "v") x += numbers[letter === "h" ? at - 1 : at - 2];
            if (letter !== "h") y += numbers[at - 1];
            if (letter === "m" && at === 2) [startX, startY] = [x, y];
            corners.push([x, y]);
        }
    }
    return corners;
}

/** Points along the right side of a shield, close to each other, from the middle of its top to that of its foot. */
function sideOf({ sides }: Shield): Point[] {
    const all: readonly Point[] = [[0, sides[0][0]], ...sides.map(([down, half]): Point => [half, down])];
    return all.slice(1).flatMap(([x, y], nth) => {
        const [fromX, fromY] = all[nth];
        const count = Math.ceil(Math.hypot(x - fromX, y - fromY) / 2);
        return Array.from({ length: count + 1 }, (_, step): Point => {
            const far = step / Math.max(1, count);
            return [fromX + (x - fromX) * far, fromY + (y - fromY) * far];
        });
    });
}

/** How far from the middle line there is room, at each height from the top of a shield on. */
function reachOf(shield: Shield): number[] {
    const side = sideOf(shield);
    return Array.from({ length: shield.high + 1 }, (_, down) => {
        const near = side.filter(([, y]) => Math.abs(y - down) <= RIM);
        return Math.min(...near.map(([x, y]) => x - Math.sqrt(RIM ** 2 - (y - down) ** 2)));
    });
}

const reaches = new Map<Shield, readonly number[]>();
const corners = new Map<Charge, readonly Point[]>();

/** What `make` gives for `key`, which it is only asked for once. */
function kept<Key, Value>(all: Map<Key, Value>, key: Key, make: (key: Key) => Value): Value {
    const value = all.get(key) ?? make(key);
    all.set(key, value);
    return value;
}

/** How far from the middle line of a shield there is room for a charge, at the height `down`. */
export const reachAt = (shield: Shield, down: number): number =>
    kept(reaches, shield, reachOf)[Math.round(down)] ?? -RIM;

/**
 * A charge in some `places`, as large as it is said there, or as much smaller as it has to be for all of them to be
 * clear of the edge, and of what is `away` from a point.
 */
export function fitted(
    charge: Charge,
    shield: Shield,
    places: readonly Place[],
    away: (point: Point) => number = () => GAP,
): readonly Place[] {
    const drawn = kept(corners, charge, (one) => cornersOf(pathOf(one)));
    const fits = ({ at, size, turn = 0 }: Place) => {
        const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)].map(
            (n) => (n * size) / 50,
        );
        return drawn.every(([x, y]) => {
            const [across, down] = [at[0] + x * cos - y * sin, at[1] + x * sin + y * cos];
            return Math.abs(across - 100) <= reachAt(shield, down) && away([across, down]) >= GAP;
        });
    };
    const sized = (much: number) => places.map((place) => ({ ...place, size: place.size * sizeOf(charge) * much }));
    if (sized(1).every(fits)) return sized(1);
    let [least, over] = [0, 1];
    for (let step = 0; step < 8; step += 1) {
        const much = (least + over) / 2;
        if (sized(much).every(fits)) least = much;
        else over = much;
    }
    return sized(least);
}
