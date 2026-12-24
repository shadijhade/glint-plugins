// Writes STL: 50 bytes for each triangle, and nothing about colors, parts or units.

import type { Model } from "../model/model.ts";
import { facesOf } from "../model/normals.ts";
import type { Pause } from "../pause.ts";

const [HEAD, RECORD] = [84, 50];

/** How many triangles are written at once. */
const AT_ONCE = 20_000;

/** How much a point can be off, in the unit of the file. */
const MOST_OFF = 1 / 1000;

/**
 * Whether a model can stay where it is once it is so many `times` as large. Far from zero, 32 bits can be too few for
 * its shape.
 */
export function canStay({ points, origin }: Model, times = 1): boolean {
    if (!origin.some(Boolean)) return true;
    return points.every((point, at) => {
        const place = (point + origin[at % 3]) * times;
        return Math.abs(Math.fround(place) - place) <= MOST_OFF;
    });
}

export async function* stlOf(model: Model, pause: Pause): AsyncGenerator<Uint8Array> {
    const { points, triangles } = model;
    const origin = canStay(model) ? model.origin : [0, 0, 0];
    const count = triangles.length / 3;
    const head = new Uint8Array(HEAD);
    // It must not begin with "solid", as that is for the ones that are a text.
    new TextEncoder().encodeInto("Written by Models for Glint", head);
    new DataView(head.buffer).setUint32(HEAD - 4, count, true);
    yield head;
    const bytes = new Uint8Array(AT_ONCE * RECORD);
    const view = new DataView(bytes.buffer);
    for (let first = 0; first < count; first += AT_ONCE) {
        const some = triangles.subarray(first * 3, (first + AT_ONCE) * 3);
        const faces = facesOf(points, some);
        for (let corner = 0, at = 0; corner < some.length; corner += 3, at += RECORD) {
            const size = Math.hypot(faces[corner], faces[corner + 1], faces[corner + 2]) || 1;
            for (let axis = 0; axis < 3; axis += 1) {
                view.setFloat32(at + axis * 4, faces[corner + axis] / size, true);
                view.setFloat32(at + 12 + axis * 4, points[some[corner] * 3 + axis] + origin[axis], true);
                view.setFloat32(at + 24 + axis * 4, points[some[corner + 1] * 3 + axis] + origin[axis], true);
                view.setFloat32(at + 36 + axis * 4, points[some[corner + 2] * 3 + axis] + origin[axis], true);
            }
        }
        yield bytes.subarray(0, (some.length / 3) * RECORD);
        await pause(first + some.length / 3, count);
    }
}
