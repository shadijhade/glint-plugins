// "Repair": what is mended, and what has to stay as it is.

import assert from "node:assert/strict";
import { test } from "node:test";
import { faultsOf, isSound } from "../check/faults.ts";
import { repaired } from "../check/repair.ts";
import type { Model, Vector } from "../model/model.ts";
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

test("a triangle without area stays where four triangles would share an edge without it", async () => {
    // The third point is in the middle of the first edge, and has an edge to the far corner already.
    const [a, b, c, d, e, f]: Vector[] = [
        [0, 0, 0],
        [10, 0, 0],
        [5, 0, 0],
        [5, 10, 0],
        [2, 5, 6],
        [8, 5, 6],
    ];
    const [left, right]: Triangle[][] = [
        [
            [a, c, e],
            [c, d, e],
            [d, a, e],
        ],
        [
            [c, b, f],
            [b, d, f],
            [d, c, f],
        ],
    ];
    const peaks: Triangle[] = [[a, b, c], [b, a, d], ...left, ...right];
    // The two sides of a flat body, where two of them would get the same edge.
    const [g, h]: Vector[] = [
        [0, 10, 0],
        [0, 5, 0],
    ];
    const flat: Triangle[] = [
        [a, c, g],
        [a, b, c],
        [a, h, b],
        [g, h, a],
        [g, c, h],
        [c, b, h],
    ];
    for (const triangles of [peaks, flat]) {
        assert.ok(isSound((await faultsOf(modelOf(triangles), noPause)).counts));
        const { counts } = await faultsOf(await mended(triangles), noPause);
        assert.deepEqual(counts, { holes: 0, turned: 0, crowded: 0, doubles: 0, empty: 1, loose: 1 });
    }
});

test("a flat spike goes together with the triangle without area at its foot", async () => {
    const [a, b, c] = BOX[0];
    const tip: Vector = [c[0] * 2 - b[0], c[1] * 2 - b[1], c[2] * 2 - b[2]];
    const model = await mended([...without(BOX, 0), [tip, b, c], [b, tip, a], [tip, c, a]]);
    await assertSound(model, 1000);
    assert.equal(model.triangles.length / 3, 12);
});

test("two holes that meet at two points don't both get the edge between those", async () => {
    // A tunnel from the top to the bottom. Its two walls meet in a point on the left and in one on the right.
    const [left, right]: Vector[] = [
        [-1, 0, 0],
        [1, 0, 0],
    ];
    const [front, back, low, deep]: Vector[] = [
        [0, -3, 4],
        [0, 3, 4],
        [0, -3, -4],
        [0, 3, -4],
    ];
    const model = await mended([
        [left, back, deep],
        [low, right, front],
        [back, right, deep],
        [left, low, front],
    ]);
    await assertSound(model, 24);
    assert.equal(model.triangles.length / 3, 8);
});

test("of a surface that a program has written from both sides, one stays", async () => {
    const backs = BOX.map(turned);
    for (const missing of [[], [0], [0, 5, 6]]) {
        await assertSound(await mended([...BOX, ...without(backs, ...missing)]), 1000);
        await assertSound(await mended([...without(BOX, ...missing), ...backs]), 1000);
        await assertSound(await mended([...without(BOX, ...missing), ...without(backs, ...missing)]), 1000);
    }
});

/** A cube whose corners a program has rounded in two ways, so that there are cracks at them. */
const CRACKED = BOX.map(([a, b, c], number): Triangle =>
    number % 2 === 0 ? [[a[0] + 1e-5, a[1], a[2] - 1e-5], b, c] : [a, b, c],
);

test("points that a program has rounded in two ways become one again", async () => {
    assert.ok((await faultsOf(modelOf(CRACKED), noPause)).counts.holes > 0);
    const model = await mended(CRACKED);
    const { counts } = await faultsOf(model, noPause);
    assert.deepEqual([counts.holes, counts.empty, counts.loose, model.triangles.length / 3], [0, 0, 1, 12]);
});

test("a crack is closed where another part touches it too, and the two parts stay two", async () => {
    // The first cube has no side where the second one stands, so its open edges meet the cracks there.
    const open = without(box([10, 10, 10], [-10, 0, 0]), 10, 11);
    const source = await read("a.obj", `o open\n${objLines(open)}\no cracked\n${objLines(CRACKED)}`);
    const model = await repaired(source, noPause);
    const { counts } = await faultsOf(model, noPause);
    assert.deepEqual([counts.holes, counts.empty, counts.loose], [0, 0, 2]);
    assert.deepEqual(model.parts, [
        { name: "open", from: 0, to: 12 },
        { name: "cracked", from: 12, to: 24 },
    ]);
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
