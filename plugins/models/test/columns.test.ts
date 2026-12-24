// The columns "Dimensions" and "Triangles": what they say, how little they read for it, and where they stay empty.

import assert from "node:assert/strict";
import { test } from "node:test";
import { box, converted, stlOf, workbench, type Files, type Triangle } from "./making.ts";

const BOX = stlOf(box([120, 80, 35]));

const MODEL = { Dimensions: "120 × 80 × 35 mm", Triangles: 12 };
const NOTHING = { Dimensions: null, Triangles: null };

/** What the columns say of the file at `path`. */
const columnsOf = async (files: Files, path: string) => (await workbench({ files })).columns(path);

test("they say the same of a model in every format", async () => {
    assert.deepEqual(await columnsOf({ "D:\\a.stl": BOX }, "D:\\a.stl"), MODEL);
    for (const type of ["obj", "3mf", "glb", "ply"]) {
        const file = (await converted({ "D:\\a.stl": BOX }, { "New format": type })).bytes(`D:\\a.${type}`);
        assert.deepEqual(await columnsOf({ [`D:\\a.${type}`]: file }, `D:\\a.${type}`), MODEL, type);
    }
});

test("a triangle that lies nowhere counts as little as in the preview", async () => {
    const nowhere: Triangle = [
        [NaN, 0, 0],
        [900, 0, 0],
        [0, 900, 0],
    ];
    const glint = await workbench({ files: { "D:\\a.stl": stlOf([nowhere, ...box([120, 80, 35])]) } });
    assert.deepEqual(await glint.columns("D:\\a.stl"), MODEL);
    const { Dimensions, Triangles } = (await glint.preview("Model", "D:\\a.stl")).facts;
    assert.deepEqual({ Dimensions, Triangles }, MODEL);
});

test("of a GLB only the head is read, however much is behind it", async () => {
    const triangles = Array.from({ length: 50_000 }, (_, at) => box([1, 1, 1], [at, at % 7, 0])[0]);
    const glb = (await converted({ "D:\\a.stl": stlOf(triangles) }, { "New format": "glb" })).bytes("D:\\a.glb");
    const glint = await workbench({ files: { "D:\\a.glb": glb }, partSize: 1 << 10 });
    assert.equal((await glint.columns("D:\\a.glb"))["Triangles"], 50_000);
    assert.ok(glb.length > 1_000_000 && glint.reads["D:\\a.glb"] < 5_000);
});

test("both columns read a file only once, and again when it has changed", async () => {
    const glint = await workbench({ files: { "D:\\a.stl": { data: BOX, modified: 1 } } });
    await glint.columns("D:\\a.stl");
    const read = glint.reads["D:\\a.stl"];
    await glint.columns("D:\\a.stl");
    assert.equal(glint.reads["D:\\a.stl"], read);
    glint.add("D:\\a.stl", { data: stlOf(box([1, 2, 3])), modified: 2 });
    assert.equal((await glint.columns("D:\\a.stl"))["Dimensions"], "1 × 2 × 3 mm");
});

test("the way up that somebody has chosen for a type counts here too", async () => {
    const glint = await workbench({ files: { "D:\\a.stl": BOX }, stored: { up: { stl: "y" } } });
    assert.equal((await glint.columns("D:\\a.stl"))["Dimensions"], "120 × 35 × 80 mm");
});

test("a cloud of points has dimensions and no triangles", async () => {
    const cloud =
        "ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n1 2 1500\n";
    assert.deepEqual(await columnsOf({ "D:\\a.ply": cloud }, "D:\\a.ply"), {
        Dimensions: "0.001 × 0.002 × 1.5 m",
        Triangles: null,
    });
});

test("what a model has beside it isn't read for a column", async () => {
    const obj = "mtllib a.mtl\nv 0 0 0\nv 1 0 0\nv 1 2 3\nusemtl red\nf 1 2 3\n";
    const glint = await workbench({ files: { "D:\\a.obj": obj, "D:\\a.mtl": "newmtl red\nKd 1 0 0\n" } });
    assert.deepEqual(await glint.columns("D:\\a.obj"), { Dimensions: "1 × 2 × 3 mm", Triangles: 1 });
    assert.equal(glint.reads["D:\\a.mtl"] ?? 0, 0);
});

test("a file that is no model stays empty, and one that would have to be downloaded first isn't touched", async () => {
    const files: Files = {
        "D:\\empty.stl": "",
        "D:\\broken.glb": BOX,
        "D:\\broken.3mf": BOX,
        "D:\\words.obj": "Only some words",
        "D:\\online.stl": { data: BOX, isOnline: true },
    };
    const glint = await workbench({ files });
    for (const path of Object.keys(files)) assert.deepEqual(await glint.columns(path), NOTHING, path);
    assert.equal(glint.reads["D:\\online.stl"] ?? 0, 0);
    assert.deepEqual(glint.log, []);
});
