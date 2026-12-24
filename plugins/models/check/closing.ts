// Closes holes with triangles between the edges around them.

import type { Numbers } from "../model/model.ts";
import { flatSize, surfacesOf } from "./area.ts";
import { fillFor } from "./filling.ts";
import { holesOf, openEdgesOf, type Hole } from "./holes.ts";
import { without, type Mesh } from "./mesh.ts";
import { shellsOf, type Groups } from "./shells.ts";

/** A hole with more edges than this isn't closed. It would take too long, and nobody could say what belongs there. */
const MOST_EDGES = 20_000;

/** A part that is open to more than so much of its surface has no inside. It is a sheet, as a landscape can be. */
const SHEET = 0.6;

/**
 * A sheet that is less than so much of all the surface is a scrap, as the last triangle of something that is gone. When
 * there are many, all of them together are the leaves of a tree, and stay.
 */
const [SCRAP, SCRAPS] = [0.01, 0.04];

/** Closes the holes of a mesh as far as that can be done, and takes out its scraps. */
export function withoutHoles(mesh: Mesh, rings: Numbers): Mesh {
    const { points, sources } = mesh;
    const open = openEdgesOf(rings);
    if (open.length === 0) return mesh;
    const shells = shellsOf(rings);
    const { isSheet, isScrap } = sheetsIn(mesh, shells, holesOf(mesh, open));
    const fill = fillFor(mesh);
    const [moreTriangles, moreSources]: [number[], number[]] = [[], []];
    for (const hole of holesOf(mesh, open)) {
        if (hole.isAlong.includes(false) || hole.edges.length > MOST_EDGES || isSheet(shellAt(shells, hole))) continue;
        // What closes it goes along each edge the other way than the triangle that is there.
        const [ring, edges] = [hole.points.toReversed(), hole.edges.toReversed()];
        for (const corner of fill(ring)) {
            moreTriangles.push(ring[corner]);
            moreSources.push(sources[edges[corner]]);
        }
    }
    const isOut = Uint8Array.from(shells.of, (shell) => (isScrap(shell) ? 1 : 0));
    const left = without(mesh, isOut);
    if (moreTriangles.length === 0) return left;
    return { points, triangles: added(left.triangles, moreTriangles), sources: added(left.sources, moreSources) };
}

const shellAt = (shells: Groups, { edges }: Hole): number => shells.of[Math.trunc(edges[0] / 3)];

/** Tells which shells have no inside, by how large their surface is and how large their holes are. */
function sheetsIn(mesh: Mesh, shells: Groups, holes: Iterable<Hole>) {
    const surfaces = surfacesOf(mesh, shells);
    const all = surfaces.reduce((sum, surface) => sum + surface, 0);
    const openness = new Float64Array(shells.count);
    for (const hole of holes) openness[shellAt(shells, hole)] += flatSize(mesh.points, hole.points);
    const isSheet = (shell: number) => openness[shell] > surfaces[shell] * SHEET;
    const isSmall = (shell: number) => isSheet(shell) && surfaces[shell] < all * SCRAP;
    const small = surfaces.reduce((sum, surface, shell) => sum + (isSmall(shell) ? surface : 0), 0);
    return { isSheet, isScrap: small < all * SCRAPS ? isSmall : () => false };
}

function added(numbers: Numbers, more: readonly number[]): Numbers {
    const all = new Uint32Array(numbers.length + more.length);
    all.set(numbers);
    all.set(more, numbers.length);
    return all;
}
