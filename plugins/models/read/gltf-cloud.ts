// A glTF that has only points: what a scanner saw, or what a program has found out from photos.

import { Cloud } from "../model/cloud.ts";
import { colorOfMaterial } from "../model/colors.ts";
import { facing, moved } from "../model/matrix.ts";
import type { Model } from "../model/model.ts";
import { packedNormal } from "../model/normals.ts";
import { EVERY, type Pause } from "../pause.ts";
import { aboutOf, entryAt, primitivesOf, type Gltf, type GltfFile } from "./gltf-file.ts";
import { colorsOn, GltfLooks } from "./gltf-looks.ts";
import { placesIn } from "./gltf-nodes.ts";

/** The kind of a primitive whose points are to be seen by themselves. */
const POINTS = 0;

export function hasOnlyPoints({ meshes = [] }: Gltf): boolean {
    const primitives = meshes.flatMap(({ primitives = [] }) => primitives);
    return primitives.length > 0 && primitives.every(({ mode }) => mode === POINTS);
}

export async function readPoints(file: GltfFile, pause: Pause): Promise<Model> {
    const { json } = file;
    const looks = new GltfLooks(file);
    const all = Array.from(placesIn(json)).flatMap(([node, matrix]) =>
        primitivesOf(json, entryAt(json.nodes, node)).map(({ attributes = {}, material }) => {
            return { attributes, material, matrix, count: entryAt(json.accessors, attributes.POSITION).count };
        }),
    );
    const total = all.reduce((sum, { count }) => sum + count, 0);
    const cloud = new Cloud(total);
    let done = 0;
    for (const { attributes, material, matrix, count } of all) {
        const places = await file.entries(attributes.POSITION);
        const normals = attributes.NORMAL === undefined ? undefined : await file.entries(attributes.NORMAL);
        const brightnesses = attributes.COLOR_0 === undefined ? undefined : await file.entries(attributes.COLOR_0);
        const look = (await looks.of(material)).material;
        const colors = brightnesses && colorsOn(look, brightnesses);
        const own = material === undefined ? 0 : colorOfMaterial(look);
        const way = facing(matrix);
        for (let point = 0; point < count; point += 1) {
            if (point % EVERY === 0) await pause(done + point, total);
            const normal = normals ? packedNormal(...moved(normals.values, point * 3, way)) : 0;
            cloud.add(...moved(places.values, point * 3, matrix), colors ? colors[point] : own, normal);
        }
        done += count;
    }
    return cloud.finish(aboutOf(json));
}
