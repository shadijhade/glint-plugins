// "Repair": what is mended, and what has to stay as it is.

import assert from "node:assert/strict";
import { test } from "node:test";
import { faultsOf } from "../check/faults.ts";
import { repaired } from "../check/repair.ts";
import type { Model } from "../model/model.ts";
import {
    box,
    boxWithSliver,
    LINE,
    modelOf,
    objLines,
    partsOf,
    read,
    turned,
    volumeOf,
    wallsAround,
    without,
    type Triangle,
} from "./making.ts";

const BOX = box([10, 10, 10]);

const noPause = async () => {};

const mended = (triangles: readonly Triangle[]): Promise<Model> => repaired(modelOf(triangles), noPause);

/** Checks that nothing at all is wrong with a model, which has so much in it. */
async function assertSound(model: Model, volume: number, loose = 1): Promise<void> {
    const { counts } = await faultsOf(model, noPause);
    assert.deepEqual(
        [counts, volumeOf(model)],
        [{ holes: 0, turned: 0, crowded: 0, doubles: 0, empty: 0, loose }, volume],
    );
}

test("a hole is closed as flat as it was, also around an edge", async () => {
    await assertSound(await mended(without(BOX, 2)), 1000);
    await assertSound(await mended(without(BOX, 2, 3)), 1000);
    // The upper side and the front, with the edge between them.
    await assertSound(await mended(without(BOX, 2, 3, 4, 5)), 1000);
});

test("a hole that goes in on one side is closed inside of its outline", async () => {
    await assertSound(
        await mended(
            wallsAround([
                [0, 0],
                [10, 0],
                [10, 2],
                [2, 2],
                [2, 10],
                [0, 10],
            ]),
        ),
        360,
    );
});

test("a hole with hundreds of edges is closed too", async () => {
    const around = Array.from({ length: 500 }, (_, at) => {
        const [angle, far] = [(at / 500) * Math.PI * 2, at % 2 === 0 ? 10 : 7];
        return [Math.cos(angle) * far, Math.sin(angle) * far] as const;
    });
    const model = await mended(wallsAround(around));
    const { counts } = await faultsOf(model, noPause);
    assert.deepEqual(
        [counts.holes, counts.turned, counts.crowded, model.triangles.length / 3],
        [0, 0, 0, 1000 + 2 * 498],
    );
    const star = 250 * 10 * 7 * Math.sin((2 * Math.PI) / 500);
    assert.ok(Math.abs(volumeOf(model) / (star * 10) - 1) < 1e-4);
});

test("triangles that face inwards are turned, those next to a hole too", async () => {
    await assertSound(await mended(BOX.map((one, number) => (number % 3 === 0 ? turned(one) : one))), 1000);
    await assertSound(await mended(BOX.map(turned)), 1000);
    await assertSound(await mended([turned(BOX[0]), ...without(BOX, 0, 7)]), 1000);
});

test("a hollow is still there in a mended copy, also when the whole model was inside out", async () => {
    const hollow = box([4, 4, 4], [3, 3, 3]).map(turned);
    await assertSound(await mended([...BOX, ...hollow].map(turned)), 1000 - 64, 2);
    for (let hole = 0; hole < 12; hole += 1) {
        await assertSound(await mended([...without(BOX, hole), ...hollow]), 1000 - 64, 2);
    }
});

test("triangles that are there twice or have no area go, and leave no gap", async () => {
    const [a, b] = BOX[0];
    await assertSound(await mended([...BOX, BOX[3], BOX[3], [a, a, b]]), 1000);
    const model = await mended(boxWithSliver());
    await assertSound(model, 1000);
    assert.equal(model.triangles.length / 3, 14);
});

test("of a surface that a program has written from both sides, one stays", async () => {
    const backs = BOX.map(turned);
    for (const missing of [[], [0], [0, 5, 6]]) {
        await assertSound(await mended([...BOX, ...without(backs, ...missing)]), 1000);
        await assertSound(await mended([...without(BOX, ...missing), ...backs]), 1000);
        await assertSound(await mended([...without(BOX, ...missing), ...without(backs, ...missing)]), 1000);
    }
});

test("points that a program has rounded in two ways become one again", async () => {
    const moved = BOX.map(([a, b, c], number): Triangle =>
        number % 2 === 0 ? [[a[0] + 1e-5, a[1], a[2] - 1e-5], b, c] : [a, b, c],
    );
    assert.ok((await faultsOf(modelOf(moved), noPause)).counts.holes > 0);
    const model = await mended(moved);
    const { counts } = await faultsOf(model, noPause);
    assert.deepEqual([counts.holes, counts.empty, counts.loose, model.triangles.length / 3], [0, 0, 1, 12]);
});

test("a wall between two bodies that share it goes, so that they are one", async () => {
    await assertSound(await mended([...BOX, ...box([10, 10, 10], [10, 0, 0])]), 2000);
});

test("what has no inside stays as it is, as nobody knows how thick it should be", async () => {
    const sheet = without(BOX, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11);
    const model = await mended(sheet);
    assert.deepEqual([model.triangles.length / 3, (await faultsOf(model, noPause)).counts.holes], [2, 1]);
});

test("a triangle that is left over from something that is gone goes too", async () => {
    await assertSound(
        await mended([
            ...box([100, 100, 100]),
            [
                [200, 0, 0],
                [201, 0, 0],
                [200, 1, 0],
            ],
        ]),
        1_000_000,
    );
});

test("a loose triangle without an area goes, and with it a part that has nothing else", async () => {
    const source = await read("a.obj", `o box\n${objLines(without(BOX, 2))}\no line\n${objLines([LINE])}`);
    const model = await repaired(source, noPause);
    await assertSound(model, 1000);
    assert.deepEqual(model.parts, [{ name: "box", from: 0, to: 12 }]);
});

test("everything keeps its part and its look, and what is new looks like what is around it", async () => {
    const lines = (name: string, at: number, color: string) =>
        `o ${name}\nusemtl ${name}\n${objLines(without(box([10, 10, 10], [at, 0, 0]), 2, 3), color)}`;
    const source = await read("a.obj", `${lines("blue", 0, "0 0 1")}\n${lines("red", 20, "1 0 0")}`);
    const model = await repaired(source, noPause);
    await assertSound(model, 2000, 2);
    assert.deepEqual(model.parts, [
        { name: "blue", from: 0, to: 12 },
        { name: "red", from: 12, to: 24 },
    ]);
    assert.deepEqual([...(model.materialOf ?? [])], [...Array(12).fill(0), ...Array(12).fill(1)]);
    const colors = [...(model.corners.colors ?? [])].map(partsOf);
    assert.deepEqual(colors, [...Array(36).fill([0, 0, 255, 255]), ...Array(36).fill([255, 0, 0, 255])]);
});
