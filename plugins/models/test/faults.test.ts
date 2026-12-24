// What a printer would have trouble with: how it is found, and what isn't taken for a fault.

import assert from "node:assert/strict";
import { test } from "node:test";
import { faultsOf, type Counts } from "../check/faults.ts";
import { fitOf, lengthOf, plasticIn, weightOf } from "../check/printer.ts";
import { box, boxWithSliver, modelOf, rounded, turned, without, type Triangle } from "./making.ts";

const BOX = box([10, 10, 10]);

const SOUND: Counts = { holes: 0, turned: 0, crowded: 0, doubles: 0, empty: 0, loose: 1 };

const faultsIn = (triangles: readonly Triangle[]) => faultsOf(modelOf(triangles), async () => {});

/** Checks what is found in some triangles. What isn't named has to be as in a sound body. */
async function assertFound(triangles: readonly Triangle[], expected: Partial<Counts>): Promise<void> {
    assert.deepEqual((await faultsIn(triangles)).counts, { ...SOUND, ...expected });
}

test("a closed body has no faults, and neither has one that is around a hollow", async () => {
    await assertFound(BOX, {});
    await assertFound([...BOX, ...box([2, 2, 2], [4, 4, 4]).map(turned)], { loose: 2 });
});

test("bodies that don't hang together are counted, and that isn't a fault", async () => {
    await assertFound([...BOX, ...box([1, 1, 1], [20, 0, 0]), ...box([1, 1, 1], [4, 4, 4])], { loose: 3 });
});

test("triangles that are missing next to each other are one hole", async () => {
    await assertFound(without(BOX, 2), { holes: 1 });
    await assertFound(without(BOX, 2, 3), { holes: 1 });
    // One of the lower side, and one of the upper.
    await assertFound(without(BOX, 0, 2), { holes: 2 });
});

test("a hole is shown where it is, with the edges around it", async () => {
    const { holesAt, openEdges } = await faultsIn(without(BOX, 2, 3));
    assert.deepEqual([...holesAt].map(rounded), [5, 5, 10, rounded(Math.hypot(5, 5))]);
    assert.deepEqual(
        [openEdges.length / 6, openEdges.filter((_, at) => at % 3 === 2)],
        [4, new Float32Array(8).fill(10)],
    );
});

test("triangles that face inwards are found one by one, and also when all of them do", async () => {
    for (const wrong of [[0], [3, 7], [1, 2, 5, 8, 11], [...BOX.keys()]]) {
        const { counts, isTurned } = await faultsIn(
            BOX.map((one, number) => (wrong.includes(number) ? turned(one) : one)),
        );
        assert.deepEqual(counts, { ...SOUND, turned: wrong.length });
        assert.deepEqual(
            [...isTurned.keys()].filter((number) => isTurned[number] === 1),
            wrong,
        );
    }
});

test("a body in another one is taken for a hollow only where most of it faces inwards", async () => {
    const inner = box([2, 2, 2], [4, 4, 4]);
    await assertFound([...BOX, ...inner], { loose: 2 });
    await assertFound([...BOX, turned(inner[0]), ...inner.slice(1)], { loose: 2, turned: 1 });
    await assertFound([...BOX, inner[0], ...inner.slice(1).map(turned)], { loose: 2, turned: 1 });
});

test("among many bodies, each hollow is right in its own one, and each that is inside out is found", async () => {
    const bodies = Array.from({ length: 60 }, (_, number) => {
        const [x, y, z] = [(number % 5) * 20, (Math.trunc(number / 5) % 4) * 20, Math.trunc(number / 20) * 20];
        const body = box([10, 10, 10], [x, y, z]);
        if (number % 3 === 0) return [...body, ...box([2, 2, 2], [x + 4, y + 4, z + 4]).map(turned)];
        return number % 3 === 1 ? body.map(turned) : body;
    });
    await assertFound(bodies.flat(), { turned: 20 * 12, loose: 80 });
});

test("a body that is inside out is so with all that is in it, as when a program has mirrored it", async () => {
    const [hollow, island] = [box([6, 6, 6], [2, 2, 2]).map(turned), box([2, 2, 2], [4, 4, 4])];
    await assertFound([...BOX, ...hollow].map(turned), { loose: 2, turned: 24 });
    await assertFound([...BOX, ...hollow, ...island].map(turned), { loose: 3, turned: 36 });
    await assertFound([...BOX, ...island].map(turned), { loose: 2, turned: 24 });
});

test("a hollow is right up to the outside, and a body that is inside out isn't one where it reaches out", async () => {
    const pipe = box([4, 4, 10], [3, 3, 0]).map(turned);
    const arm = box([10, 2, 2], [5, 4, 4]).map(turned);
    // Whichever of the triangles comes first.
    for (let first = 0; first < 12; first += 1) {
        await assertFound([...BOX, ...pipe.slice(first), ...pipe.slice(0, first)], { loose: 2 });
        await assertFound([...BOX, ...arm.slice(first), ...arm.slice(0, first)], { loose: 2, turned: 12 });
    }
});

test("a hole in what is around a hollow doesn't make that a body", async () => {
    const hollow = box([2, 2, 2], [4, 4, 4]).map(turned);
    for (let hole = 0; hole < 12; hole += 1) {
        await assertFound([...without(BOX, hole), ...hollow], { loose: 2, holes: 1 });
    }
});

test("a triangle that faces inwards is found though there is a hole", async () => {
    await assertFound([turned(BOX[0]), ...without(BOX, 0, 7)], { turned: 1, holes: 1 });
});

test("an edge that two bodies touch each other with is shared by four triangles", async () => {
    const { counts, crowdedEdges } = await faultsIn([...BOX, ...box([5, 5, 10], [10, 10, 0])]);
    assert.deepEqual(counts, { ...SOUND, crowded: 1 });
    assert.deepEqual([...crowdedEdges.subarray(0, 2), ...crowdedEdges.subarray(3, 5)], [10, 10, 10, 10]);
});

test("a triangle that is there again, or that has no area, is counted", async () => {
    const [a, b, c] = BOX[0];
    await assertFound([...BOX, [b, c, a], [a, b, c]], { doubles: 2 });
    await assertFound([...BOX, [a, a, b], [c, c, c]], { empty: 2 });
    await assertFound(boxWithSliver(), { empty: 1 });
});

test("where a surface is there from both sides, one of them faces inwards", async () => {
    const all = [...BOX.keys()];
    for (const both of [[0], [0, 1, 7], all.slice(1), all]) {
        const backs = both.map((number) => turned(BOX[number]));
        for (const triangles of [
            [...BOX, ...backs],
            [...backs, ...BOX],
        ]) {
            const { counts, surface, volume } = await faultsIn(triangles);
            assert.deepEqual(counts, { ...SOUND, turned: both.length });
            assert.deepEqual([rounded(surface), rounded(volume)], [600, 1000]);
        }
    }
});

test("a sheet that is there from both sides is still open", async () => {
    const sheet = BOX.slice(0, 2);
    await assertFound([...sheet, ...sheet.map(turned)], { holes: 1, turned: 2 });
});

test("what is there twice, and a wall in a model, are no more surface and no more volume", async () => {
    for (const [triangles, doubles, surfaceOnce, volumeOnce] of [
        [[...BOX, ...BOX], 12, 600, 1000],
        [[...BOX, ...box([10, 10, 10], [10, 0, 0])], 4, 1000, 2000],
    ] as const) {
        const { counts, surface, volume } = await faultsIn(triangles);
        assert.deepEqual(counts, { ...SOUND, doubles });
        assert.deepEqual([rounded(surface), rounded(volume)], [surfaceOnce, volumeOnce]);
    }
});

test("a model with more triangles than there is memory for says so", async () => {
    const model = { ...modelOf(BOX), triangles: new Uint32Array(18_000_003) };
    await assert.rejects(
        faultsOf(model, async () => {}),
        {
            message: "It can't be checked for holes, as it has more than 6,000,000 triangles",
        },
    );
});

test("a model fits as it stands, turned by a quarter, on another side, or only when it is smaller", () => {
    const room = { width: 100, depth: 200, height: 50 };
    assert.equal(fitOf([100, 200, 50], room), "standing");
    assert.equal(fitOf([200, 100, 50], room), "standing");
    assert.equal(fitOf([50, 100, 200], room), "lying");
    assert.equal(fitOf([400, 100, 10], room), 0.5);
});

test("a thin model is plastic altogether, and a thick one only at its walls and as far as it is filled", () => {
    assert.equal(plasticIn(2 * 100 * 100, 100 * 100 * 1, 0.15), 10_000);
    const [surface, volume] = [6 * 20 * 20, 20 ** 3];
    assert.equal(plasticIn(surface, volume, 0), surface * 0.85);
    assert.equal(plasticIn(surface, volume, 1), volume);
    // A roll with a kilogram of PLA has about 335 meters.
    const kilogram = 1_000_000 / 1.24;
    assert.deepEqual([rounded(weightOf(kilogram, "PLA")), Math.round(lengthOf(kilogram))], [1000, 335]);
});
