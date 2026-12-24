// Reads small models that other programs made, one or more of each format.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Model } from "../model/model.ts";
import { partsOf, placesIn, read, sidesIn } from "./making.ts";
import { BOXES, CORNERS, PANES, TETRAHEDRA } from "./others.ts";

const countIn = ({ triangles }: Model): number => triangles.length / 3;

test("a box is the same as an STL of both kinds and as an OBJ", async () => {
    for (const [name, bytes] of Object.entries(BOXES)) {
        const model = await read(name, bytes);
        assert.deepEqual([countIn(model), model.points.length / 3, sidesIn(model)], [12, 8, [10, 20, 30]], name);
    }
    const { parts, materials } = await read("box.obj", BOXES["box.obj"]);
    assert.deepEqual([parts[0].name, materials[0].name], ["Box", "Red"]);
});

test("a PLY is the same as a text and as bytes in both orders", async () => {
    const text = await read("text.ply", TETRAHEDRA["text.ply"]);
    assert.deepEqual([countIn(text), sidesIn(text)], [4, [11.547, 11.547, 11.547]]);
    const sides = [0, 3, 6, 9].map((corner) => partsOf(text.corners.colors?.[corner] ?? 0));
    assert.deepEqual(sides, [
        [255, 0, 0, 255],
        [255, 0, 0, 255],
        [0, 0, 255, 255],
        [0, 0, 255, 255],
    ]);
    for (const [name, bytes] of Object.entries(TETRAHEDRA)) assert.deepEqual(await read(name, bytes), text, name);
});

test("a glTF has its materials, and stands where the groups around it say", async () => {
    for (const [name, bytes] of Object.entries(PANES)) {
        const { about, materials, parts, ...model } = await read(name, bytes);
        // What was across is up now, and twice as long.
        assert.deepEqual(sidesIn({ about, materials, parts, ...model }), [0.04, 0.02, 0.06], name);
        const [{ color, solid, rough, metal }] = materials;
        assert.deepEqual([materials[0].name, solid, rough, metal, parts[0].name], ["Glass", 0.5, 0.2, 0, "Pane"]);
        assert.deepEqual(
            color.map((part) => Math.round(part * 255)),
            [0x33, 0x66, 0xcc],
        );
        assert.deepEqual([about.unit, about.up, about.madeWith], [1000, "y", "THREE.GLTFExporter r187"]);
    }
});

test("a 3MF has its unit, its materials, and each object as often as it is used", async () => {
    const model = await read("corners.3mf", CORNERS);
    assert.deepEqual([countIn(model), sidesIn(model)], [8, [3, 1, 1]]);
    const { unit, up, title, author } = model.about;
    assert.deepEqual([unit, up, title, author], [25.4, "z", "Corner", "Somebody"]);
    assert.deepEqual(
        model.materials.map(({ name, solid }) => [name, Math.round(solid * 255)]),
        [
            ["Orange", 255],
            ["Glass", 128],
        ],
    );
    assert.deepEqual([...(model.materialOf ?? [])], [0, 0, 1, 0, 0, 0, 1, 0]);
    // The second one is turned by a quarter, and stands 3 further to the right.
    assert.deepEqual(placesIn(model).slice(12, 15), [
        [4, 2, 0],
        [3, 2, 0],
        [4, 3, 0],
    ]);
});
