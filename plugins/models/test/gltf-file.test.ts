// Where a glTF and a GLB have their data, and what is said when they aren't there.

import assert from "node:assert/strict";
import { test } from "node:test";
import { box, glbOf, joined, read, viewsOf } from "./making.ts";

/** A GLB with a box in it, whose data are in the buffer with this number. Its text is longer than they are. */
function boxIn(buffer: number, buffers?: readonly object[]): Uint8Array<ArrayBuffer> {
    const { bufferViews, data } = viewsOf(new Float32Array(box([1, 2, 3]).flat(2)));
    const json = {
        asset: { version: "2.0", generator: "Somebody's Exporter ".repeat(100) },
        bufferViews: bufferViews.map((view) => ({ ...view, buffer })),
        accessors: [{ bufferView: 0, componentType: 5126, count: 36, type: "VEC3" }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        nodes: [{ mesh: 0 }],
    };
    return glbOf(buffers ? { ...json, buffers } : json, data);
}

test("a file without its data is broken, and nothing else in it is taken for them", async () => {
    const whole = boxIn(0);
    const end = 20 + new DataView(whole.buffer).getUint32(12, true);
    assert.equal((await read("a.glb", whole)).triangles.length / 3, 12);
    await assert.rejects(read("a.glb", whole.subarray(0, end)), { message: "It is cut off" });
    for (const [name, file] of [
        ["a.gltf", new TextDecoder().decode(whole.subarray(20, end))],
        // Only the first buffer can be the data of a GLB, and only when those say that they are that.
        ["a.glb", boxIn(1, [{}, {}])],
        ["a.glb", joined(whole.subarray(0, end + 4), new Uint8Array([1]), whole.subarray(end + 5))],
    ] as const) {
        const message = "It is broken, as a part is missing that another one needs";
        await assert.rejects(read(name, file), { message });
    }
});
