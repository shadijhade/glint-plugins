// Mends a model for printing: closes cracks and holes, turns triangles outwards and takes out those that are none.

import { longestOf } from "../model/measure.ts";
import type { Model, Numbers } from "../model/model.ts";
import { partOfEach } from "../model/parts.ts";
import { sortedBy } from "../model/sorted.ts";
import { used } from "../model/used.ts";
import { within, type Pause } from "../pause.ts";
import { withoutHoles } from "./closing.ts";
import { withoutCracks } from "./cracks.ts";
import { cleaned } from "./doubles.ts";
import { meshOf, type Mesh } from "./mesh.ts";
import { wrongSidesOf } from "./sides.ts";
import { thinnest, withoutLines, withoutSlivers } from "./slivers.ts";
import { withoutWalls } from "./walls.ts";

/** How far the two sides of a crack are from each other at most, as a part of the model's longest side. */
const CRACK = 5e-5;

/** What is mended can bring up something else, so it is gone over again, up to so many times. */
const ROUNDS = 6;

/** The mended `model`. What is still wrong with it, `faultsOf` says. */
export async function repaired(model: Model, pause: Pause): Promise<Model> {
    const size = longestOf(model);
    const partOf = partOfEach(model);
    let { mesh, rings } = cleaned(meshOf(model));
    /** Goes on with the `next` mesh, and says whether that is another one. */
    const goOn = (next: Mesh): boolean => {
        if (next === mesh) return false;
        ({ mesh, rings } = cleaned(next));
        return true;
    };
    goOn(await withoutCracks(mesh, rings, partOf, size * CRACK, within(pause, 0.1, 0.3)));
    goOn(withoutLines(mesh, rings, thinnest(size)));
    goOn(withoutWalls(mesh, rings));
    // Only once it is closed, it is sure what is inside. So it is looked at again after that.
    for (let round = 0, hasChanged = true; round < ROUNDS && hasChanged; round += 1) {
        const step = within(pause, 0.4 + round / 20, 0.45 + round / 20);
        goOn(await turnedOutwards(mesh, rings, step));
        await step(1, 2);
        hasChanged = goOn(withoutHoles(mesh, rings));
    }
    for (let round = 0, hasChanged = true; round < ROUNDS && hasChanged; round += 1) {
        await pause(0.7 + round / 20, 1);
        hasChanged = goOn(withoutSlivers(mesh, rings, thinnest(size)));
    }
    return remade(model, mesh, partOf);
}

async function turnedOutwards(mesh: Mesh, rings: Numbers, pause: Pause): Promise<Mesh> {
    const isWrong = await wrongSidesOf(mesh, rings, within(pause, 0, 0.5));
    if (!isWrong.includes(1)) return mesh;
    const [triangles, sources] = [mesh.triangles.slice(), mesh.sources.slice()];
    for (let number = 0; number < isWrong.length; number += 1) {
        if (isWrong[number] === 0) continue;
        const [second, third] = [number * 3 + 1, number * 3 + 2];
        [triangles[second], triangles[third]] = [triangles[third], triangles[second]];
        [sources[second], sources[third]] = [sources[third], sources[second]];
    }
    return { points: mesh.points, triangles, sources };
}

/** The `model` with the triangles of the `mesh`, part by part. Each looks as the one its first corner comes from. */
function remade(model: Model, { points, triangles, sources }: Mesh, partOf: Numbers): Model {
    const { colors, uvs } = model.corners;
    const owners = Uint32Array.from({ length: triangles.length / 3 }, (_, number) =>
        Math.trunc(sources[number * 3] / 3),
    );
    const members = new Uint32Array(model.parts.length);
    for (const owner of owners) members[partOf[owner]] += 1;
    const order = sortedBy(
        owners.map((owner) => partOf[owner]),
        undefined,
        model.parts.length,
    );
    const corners = Uint32Array.from({ length: triangles.length }, (_, at) => order[Math.trunc(at / 3)] * 3 + (at % 3));
    let to = 0;
    const parts = model.parts.map(({ name }, number) => ({ name, from: to, to: (to += members[number]) }));
    return {
        ...model,
        ...used({ points, triangles: corners.map((corner) => triangles[corner]) }),
        parts: parts.filter(({ from, to }) => to > from),
        materialOf: model.materialOf && order.map((number) => model.materialOf?.[owners[number]] ?? 0),
        corners: {
            colors: colors && corners.map((corner) => colors[sources[corner]]),
            uvs:
                uvs &&
                Float32Array.from(
                    { length: corners.length * 2 },
                    (_, at) => uvs[sources[corners[at >> 1]] * 2 + (at % 2)],
                ),
        },
    };
}
