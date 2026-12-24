// What is wrong with a model that is to be printed.

import { boxOf, contentOf, middleOf, sizeOf } from "../model/measure.ts";
import type { Floats, Model, Numbers } from "../model/model.ts";
import { within, type Pause } from "../pause.ts";
import { say } from "../words.ts";
import { cleaned } from "./doubles.ts";
import { isCrowded, nextOf } from "./edges.ts";
import { holesOf, openEdgesOf } from "./holes.ts";
import { countOf, meshOf, type Mesh } from "./mesh.ts";
import { shellsOf } from "./shells.ts";
import { wrongSidesOf } from "./sides.ts";
import { sliversIn, thinnest } from "./slivers.ts";

/** How many faults of each kind there are. */
export interface Counts {
    readonly holes: number;
    /** How many triangles face the wrong way. */
    readonly turned: number;
    /** How many edges more than two triangles share. */
    readonly crowded: number;
    readonly doubles: number;
    /** How many triangles have no area. */
    readonly empty: number;
    /** How many parts there are that don't hang together. That is no fault. */
    readonly loose: number;
}

/** The faults, where they are, and what is measured without the triangles that aren't needed. */
export interface Faults {
    readonly counts: Counts;
    readonly surface: number;
    readonly volume: number;
    /** 1 for each triangle of the model that faces the wrong way. */
    readonly isTurned: Numbers;
    /** Where the edges of the holes begin and end, and the crowded ones: six numbers for each. */
    readonly openEdges: Floats;
    readonly crowdedEdges: Floats;
    /** The middle of each hole, and how far it reaches from there: four numbers for each. */
    readonly holesAt: Floats;
}

/** The most triangles that are checked. To mend more of them takes more memory than a plugin has. */
const MOST = 6_000_000;

/** The most holes whose places are kept, and the most edges. Nobody can tell more apart in a picture. */
const [MOST_PLACES, MOST_EDGES] = [1000, 50_000];

/** Whether a printer can make something of it: a slicer has to know what is inside. */
export const isSound = ({ holes, turned, crowded }: Counts): boolean => holes + turned + crowded === 0;

/** Whether there is anything that can be mended. */
export const isMendable = ({ holes, turned, doubles, empty }: Counts): boolean => holes + turned + doubles + empty > 0;

export async function faultsOf(model: Model, pause: Pause): Promise<Faults> {
    if (model.triangles.length > MOST * 3) {
        throw new Error(say("It can't be checked for holes, as it has more than {n} triangles", { n: MOST }));
    }
    const { mesh, rings, empty, doubles, hadBack } = cleaned(meshOf(model));
    const box = boxOf(model);
    const slivers = sliversIn(mesh, thinnest(Math.max(...sizeOf(box)))).length;
    if (slivers === mesh.triangles.length / 3) {
        throw new Error(say("None of its triangles has an area, so there is no surface that could be printed"));
    }
    await pause(1, 4);
    const isWrong = await wrongSidesOf(mesh, rings, within(pause, 0.25, 0.5));
    await pause(2, 4);
    const open = openEdgesOf(rings);
    const crowded = crowdedIn(rings);
    const holesAt: number[] = [];
    let holes = 0;
    for (const { points } of holesOf(mesh, open)) {
        holes += 1;
        if (holes <= MOST_PLACES) holesAt.push(...placeOf(mesh.points, points));
    }
    await pause(3, 4);
    const isTurned = new Uint32Array(model.triangles.length / 3);
    for (let number = 0; number < isWrong.length; number += 1) {
        isTurned[Math.trunc(mesh.sources[number * 3] / 3)] = isWrong[number];
    }
    return {
        counts: {
            holes,
            // Of two sides at one place, one faces inwards.
            turned: countOf(isWrong.map((is, number) => is | hadBack[number])),
            crowded: crowded.length,
            doubles,
            empty: empty + slivers,
            loose: shellsOf(rings).count,
        },
        ...contentOf(mesh, middleOf(box), isWrong),
        isTurned,
        openEdges: endsOf(mesh, open),
        crowdedEdges: endsOf(mesh, crowded),
        holesAt: Float32Array.from(holesAt),
    };
}

/** One edge of each ring of more than two. */
function crowdedIn(rings: Numbers): Numbers {
    const crowded: number[] = [];
    for (let edge = 0; edge < rings.length; edge += 1) {
        if (!isCrowded(rings, edge)) continue;
        let lowest = edge;
        for (let other = rings[edge]; other !== edge; other = rings[other]) lowest = Math.min(lowest, other);
        if (lowest === edge) crowded.push(edge);
    }
    return Uint32Array.from(crowded);
}

function endsOf({ points, triangles }: Mesh, edges: Numbers): Floats {
    const step = Math.max(Math.ceil(edges.length / MOST_EDGES), 1);
    const ends = new Float32Array(Math.ceil(edges.length / step) * 6);
    for (let at = 0; at < ends.length / 6; at += 1) {
        const edge = edges[at * step];
        const [from, to] = [triangles[edge] * 3, triangles[nextOf(edge)] * 3];
        for (let axis = 0; axis < 3; axis += 1) {
            ends[at * 6 + axis] = points[from + axis];
            ends[at * 6 + 3 + axis] = points[to + axis];
        }
    }
    return ends;
}

/** The middle of the points around a hole, and how far the furthest is from there. */
function placeOf(points: Floats, ring: readonly number[]): number[] {
    const middle = [0, 1, 2].map(
        (axis) => ring.reduce((sum, point) => sum + points[point * 3 + axis], 0) / ring.length,
    );
    const far = (point: number) => Math.hypot(...middle.map((place, axis) => points[point * 3 + axis] - place));
    return [...middle, ring.reduce((most, point) => Math.max(most, far(point)), 0)];
}
