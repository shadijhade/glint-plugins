// Reads STL: binary ones and texts, as programs really write them, and files that only have the name.

import assert from "node:assert/strict";
import { test } from "node:test";
import { box, partsOf, placesIn, read, sidesIn, stlOf, type Triangle } from "./making.ts";

const ONE: Triangle = [
    [0, 0, 0],
    [10, 0, 0],
    [0, 20, 5],
];

const TEXT = `solid one
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 10 0 0
      vertex 0 20 5
    endloop
  endfacet
endsolid one
`;

test("equal corners of a binary STL are one point, so its triangles hang together", async () => {
    const model = await read("box.stl", stlOf(box([10, 20, 30])));
    assert.deepEqual([model.points.length / 3, model.triangles.length / 3], [8, 12]);
    assert.deepEqual(sidesIn(model), [10, 20, 30]);
    assert.deepEqual(placesIn(model).slice(0, 3), box([10, 20, 30])[0]);
});

test("a binary STL whose head begins with “solid” is no text", async () => {
    const model = await read("one.stl", stlOf([ONE], { head: "solid bracket" }));
    assert.deepEqual(placesIn(model), ONE);
    assert.equal(model.about.title, "bracket");
});

test("what a head says of the program that made it is known, and nothing is made up from other bytes", async () => {
    const madeWith = async (head: string) => (await read("one.stl", stlOf([ONE], { head }))).about.madeWith;
    assert.equal(await madeWith("Exported from Blender-2.80 (sub 75)"), "Blender-2.80 (sub 75)");
    assert.equal(await madeWith("OpenSCAD Model\n"), "OpenSCAD");
    assert.equal(await madeWith("Slicer X\u0000\u0007junk"), "Slicer X");
    assert.equal(await madeWith(""), undefined);
});

test("a text is read in any case, with several solids, and with commas and exponents in its numbers", async () => {
    const other = `SOLID two
FACET NORMAL 0 0 1
OUTER LOOP
VERTEX 0,5 1.0E+01 -2.5e-1
\tVERTEX   +1 .5 5.
VERTEX 1 2 3
ENDLOOP
ENDFACET
ENDSOLID`;
    const model = await read("two.stl", `${TEXT}\n${other.replaceAll("\n", "\r\n")}`);
    assert.deepEqual(placesIn(model).slice(0, 3), ONE);
    assert.deepEqual(placesIn(model).slice(3), [
        [0.5, 10, -0.25],
        [1, 0.5, 5],
        [1, 2, 3],
    ]);
    assert.deepEqual(model.parts, [
        { name: "one", from: 0, to: 1 },
        { name: "two", from: 1, to: 2 },
    ]);
});

test("a text is the same however its bytes come from the disk", async () => {
    const whole = await read("one.stl", TEXT.repeat(3));
    for (const partSize of [1, 7, 64]) {
        assert.deepEqual(await read("one.stl", TEXT.repeat(3), {}, { partSize }), whole, `${partSize}`);
    }
});

test("a file that is cut off shows the triangles that it still has", async () => {
    const model = await read("box.stl", stlOf(box([1, 1, 1])).subarray(0, 84 + 50 * 7 + 20));
    assert.equal(model.triangles.length / 3, 7);
});

test("a head that says 0 triangles is wrong when there are some", async () => {
    assert.equal((await read("box.stl", stlOf(box([1, 1, 1]), { told: 0 }))).triangles.length / 3, 12);
});

test("triangles with corners that lie nowhere are left out and counted", async () => {
    const broken: Triangle = [ONE[0], [Number.NaN, 0, 0], ONE[2]];
    const endless: Triangle = [ONE[0], ONE[1], [0, Number.POSITIVE_INFINITY, 0]];
    const model = await read("one.stl", stlOf([broken, ONE, endless]));
    assert.deepEqual(placesIn(model), ONE);
    assert.equal(model.about.broken, 2);
});

test("a model that lies far from zero keeps its small details", async () => {
    const far = box([0.5, 0.5, 0.5], [4_500_000, -5_500_000, 100]);
    const text = far.flat().map((corner) => `vertex ${corner.join(" ")}`);
    const model = await read("far.stl", `solid\nfacet\n${text.join("\n")}\nendsolid`);
    assert.deepEqual(sidesIn(model), [0.5, 0.5, 0.5]);
    assert.deepEqual(
        model.origin,
        [4_500_000, -5_500_000, 100].map((part) => (Math.abs(part) > 8192 ? part : 0)),
    );
});

test("colors are read in both ways that programs write them", async () => {
    // The usual way has blue in the lowest five bits, and Materialise Magics has red there.
    const [red, blue] = [0b11111 << 10, 0b11111];
    const colorsOf = async (bits: number, head: string) =>
        partsOf((await read("one.stl", stlOf([ONE], { bits, head }))).corners.colors?.[0] ?? 0);
    assert.deepEqual(await colorsOf(0x8000 | red, ""), [255, 0, 0, 255]);
    assert.deepEqual(await colorsOf(red, ""), [0, 0, 0, 0]);
    assert.deepEqual(await colorsOf(blue, "COLOR=\u0010\u0020\u0030\u0001"), [255, 0, 0, 255]);
    assert.deepEqual(await colorsOf(0x8000, "COLOR=\u0010\u0020\u0030\u0001"), [16, 32, 48, 255]);
});

test("the color of a whole model is found behind a name in any language", async () => {
    const colorBehind = async (name: string) => {
        const head = `${name} COLOR=\u0010\u0020\u0030\u0001`;
        return partsOf((await read("one.stl", stlOf([ONE], { bits: 0x8000, head }))).corners.colors?.[0] ?? 0);
    };
    for (const name of ["Cube", "Würfel", "立方体"]) assert.deepEqual(await colorBehind(name), [16, 32, 48, 255], name);
});

test("a file that isn't a model says what it is", async () => {
    const signed = new Uint8Array(4000);
    signed.set([0x30, 0x82, 0x0f, 0x9c, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]);
    await assert.rejects(read("boot.stl", signed), { message: "It is a signed list of Windows, not a 3D model" });
    const subtitles = new Uint8Array(4000).fill(0x20);
    subtitles.set(new TextEncoder().encode("850STL25.01"));
    await assert.rejects(read("film.stl", subtitles), { message: "It has subtitles in it, not a 3D model" });
    await assert.rejects(read("other.stl", "Hello"), { message: "It isn't a 3D model" });
    await assert.rejects(read("empty.stl", ""), { message: "It is empty" });
    await assert.rejects(read("none.stl", stlOf([])), { message: "There is no 3D model in it" });
    await assert.rejects(read("none.stl", "solid\nendsolid"), { message: "There is no 3D model in it" });
});
