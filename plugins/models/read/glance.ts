// How large a model is and how many triangles it has, for folders full of them: as little of a file is read as says it.

import type { Item } from "glint";
import { boxOf, GrowingBox, type Box } from "../model/measure.ts";
import { moved, type Matrix } from "../model/matrix.ts";
import type { About } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { byItself } from "./beside.ts";
import { entryAt, FLOATS, openGltf, primitivesOf, weightsOf, type Gltf, type Node } from "./gltf-file.ts";
import { TRIANGLES } from "./gltf.ts";
import { placesIn } from "./gltf-nodes.ts";
import { readModel, reading } from "./open.ts";
import { headOf, type Head } from "./ply-head.ts";
import { Rows } from "./ply-rows.ts";
import { isText, RECORD, recordsOf, trianglesIn } from "./stl.ts";

export interface Glance {
    readonly triangles: number;
    /** The box around it. A file that is too large to go through has none. */
    readonly box?: Box;
    readonly about: Partial<About>;
}

/** The most bytes of a file that are gone through. The XML in a 3MF takes several times the room of the file. */
const [MOST, MOST_OF_3MF] = [64 << 20, 12 << 20];

/** What can be told without making a model of a file. */
const GLANCES: Record<string, (item: Item, pause: Pause) => Promise<Glance | undefined>> = {
    stl: glanceAtStl,
    ply: glanceAtPly,
    glb: glanceAtGltf,
    gltf: glanceAtGltf,
};

/** What a file has, or nothing when it would take too long to tell. */
export async function glanceAt(item: Item, pause: Pause): Promise<Glance | undefined> {
    const glance = await reading(item, async () => GLANCES[item.type]?.(item, pause));
    if (glance || item.size > (item.type === "3mf" ? MOST_OF_3MF : MOST)) return glance;
    const model = await oneByOne(() => readModel(byItself(item), pause));
    return { triangles: model.triangles.length / 3, box: boxOf(model), about: model.about };
}

/** The last work that has begun. */
let last: Promise<unknown> = Promise.resolve();

/** Begins with `work` once the one before has ended. Several models at once would take too much memory. */
function oneByOne<Of>(work: () => Promise<Of>): Promise<Of> {
    const next = last.then(work);
    last = next.catch(() => {});
    return next;
}

async function glanceAtStl(item: Item, pause: Pause): Promise<Glance | undefined> {
    const head = await item.bytes(0, 1 << 10);
    const triangles = isText(head) ? undefined : trianglesIn(head, item.size);
    if (triangles === undefined) return undefined;
    if (item.size > MOST) return { triangles, about: {} };
    const box = new GrowingBox();
    let broken = 0;
    for await (const view of recordsOf(item, triangles, pause)) {
        for (let at = 0; at + RECORD <= view.byteLength; at += RECORD) {
            if (!isSomewhere(view, at)) {
                broken += 1;
                continue;
            }
            // Which way it faces stands before its three points.
            for (let point = at + 12; point < at + 48; point += 12) {
                box.add(
                    view.getFloat32(point, true),
                    view.getFloat32(point + 4, true),
                    view.getFloat32(point + 8, true),
                );
            }
        }
    }
    return { triangles: triangles - broken, box, about: {} };
}

/** Whether the coordinates in a record are numbers. The model hasn't a triangle with one that isn't. */
function isSomewhere(record: DataView, from: number): boolean {
    let sum = 0;
    for (let at = from + 12; at < from + 48; at += 4) sum += record.getFloat32(at, true);
    return Number.isFinite(sum);
}

async function glanceAtPly(item: Item, pause: Pause): Promise<Glance | undefined> {
    const head = await headOf(item);
    const triangles = trianglesBy(head, item.size);
    if (triangles === undefined) return undefined;
    const points = head.elements.at(0);
    if (points?.name !== "vertex" || points.count * rowOf(points) > MOST) return { triangles, about: {} };
    const isUsed = triangles > 0 && item.size <= MOST ? await usedPoints(item, head, pause) : undefined;
    const box = new GrowingBox();
    const [x, y, z] = ["x", "y", "z"].map((axis) => points.properties.findIndex(({ name }) => name === axis));
    let number = 0;
    await new Rows(item, head, pause).each(points, ({ values }) => {
        if (isUsed?.[number] !== 0) box.add(values[x], values[y], values[z]);
        number += 1;
    });
    return { triangles, box, about: {} };
}

/** 1 for each point that a face has. Those that a scan has besides are no part of the model. */
async function usedPoints(item: Item, head: Head, pause: Pause): Promise<Uint8Array | undefined> {
    const [points, faces] = head.elements;
    const corners = faces.properties.findIndex(({ name }) => name === "vertex_indices" || name === "vertex_index");
    if (corners < 0) return undefined;
    const isUsed = new Uint8Array(points.count);
    const rows = new Rows(item, { ...head, size: head.size + points.count * rowOf(points) }, pause);
    await rows.each(faces, ({ lists }) => {
        for (const point of lists[corners]) isUsed[point] = 1;
    });
    return isUsed;
}

/** How many triangles there are, if each face is one. With bytes, a file has just the right size then. */
function trianglesBy({ written, elements, size }: Head, whole: number): number | undefined {
    const hasStrips = elements.some(({ name, count }) => name === "tristrips" && count > 0);
    if (written === "ascii" || hasStrips) return undefined;
    const bytes = elements.reduce((sum, element) => sum + element.count * rowOf(element), size);
    return bytes === whole ? (elements.find(({ name }) => name === "face")?.count ?? 0) : undefined;
}

/** How many bytes a row has when all lists in it are of three. */
const rowOf = ({ properties }: Head["elements"][number]): number =>
    properties.reduce((sum, { kind, length }) => sum + (length ? length.size + 3 * kind.size : kind.size), 0);

/** A glTF says for all of its numbers how many there are, and the lowest and the highest of them. */
async function glanceAtGltf(item: Item): Promise<Glance | undefined> {
    if (item.type === "gltf" && item.size > MOST) return undefined;
    const { json } = await openGltf(item);
    const box = new GrowingBox();
    let triangles = 0;
    for (const [number, matrix] of placesIn(json)) {
        const node = entryAt(json.nodes, number);
        const primitives = primitivesOf(json, node);
        // A box that is turned by an angle is larger than what is in it.
        if (primitives.length > 0 && (isChanged(json, node) || isOblique(matrix))) return undefined;
        for (const { attributes = {}, indices, mode = TRIANGLES } of primitives) {
            if (mode < TRIANGLES || attributes.POSITION === undefined) continue;
            const { count, componentType, min, max } = entryAt(json.accessors, attributes.POSITION);
            if (mode !== TRIANGLES || componentType !== FLOATS || !min || !max) return undefined;
            triangles += Math.trunc((indices === undefined ? count : entryAt(json.accessors, indices).count) / 3);
            box.add(...moved(min, 0, matrix));
            box.add(...moved(max, 0, matrix));
        }
    }
    return triangles > 0 ? { triangles, box, about: { unit: 1000, up: "y" } } : undefined;
}

/** Whether more is done with the mesh of a node than to put it in one place. */
const isChanged = (json: Gltf, node: Node): boolean =>
    node.skin !== undefined ||
    node.extensions?.EXT_mesh_gpu_instancing !== undefined ||
    weightsOf(json, node).some(Boolean);

/** Whether something is turned so that its sides aren't along x, y and z any more. */
const isOblique = (matrix: Matrix): boolean =>
    [0, 3, 6].some((from) => {
        const [least, middle, most] = matrix
            .slice(from, from + 3)
            .map(Math.abs)
            .sort((one, other) => one - other);
        return least + middle > most * 1e-5;
    });
