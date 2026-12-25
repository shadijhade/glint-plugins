// "Convert…": what is there without a question, what the page says of the new file, and what goes wrong.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Vector } from "../model/model.ts";
import {
    box,
    converted,
    glbOf,
    objLines,
    partsOf,
    placesIn,
    read,
    sidesIn,
    stlOf,
    viewsOf,
    workbench,
    type Files,
} from "./making.ts";

const BOX = stlOf(box([10, 20, 30]));

/** An OBJ with two parts and two colors. */
const COLORED = `v 0 0 0 1 0 0\nv 1 0 0 1 0 0\nv 0 2 0 1 0 0\nv 0 0 3 0 0 1\nv 1 0 3 0 0 1\nv 0 2 3 0 0 1
o Lower\nf 1 2 3\no Upper\nf 4 5 6`;

/** A cloud of a red point and a blue one. */
const CLOUD = `ply\nformat ascii 1.0\nelement vertex 2\n${[
    "float x",
    "float y",
    "float z",
    "uchar red",
    "uchar green",
    "uchar blue",
]
    .map((property) => `property ${property}\n`)
    .join("")}end_header\n0 0 0 255 0 0\n1 1 1 0 0 255\n`;

/** The page for one of these `files`, or for all of them. */
async function pageFor(files: Files, stored: Record<string, unknown> = {}) {
    const glint = await workbench({ files, stored });
    return { glint, page: await glint.run("Convert…", ...Object.keys(files)) };
}

test("the first time an STL becomes a 3MF, a cloud of points an OBJ, and everything else an STL", async () => {
    for (const [name, data, format] of [
        ["a.stl", BOX, "3mf"],
        ["a.ply", CLOUD, "obj"],
        ["a.obj", COLORED, "stl"],
    ] as const) {
        const { page } = await pageFor({ [`D:\\${name}`]: data });
        assert.equal(page.fields["New format"], format);
        assert.equal(page.facts["New file"], `a.${format}`);
    }
});

test("the next time it is the format that was chosen last, unless the file has that already", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    await page.fill("New format", "glb");
    await page.press("Convert");
    glint.add("D:\\b.obj", COLORED);
    assert.equal((await glint.run("Convert…", "D:\\b.obj")).fields["New format"], "glb");
    assert.equal((await glint.run("Convert…", "D:\\a.glb")).fields["New format"], "stl");
});

test("a file that says nothing of its unit and of what is up is taken for millimeters with z up, unless somebody says otherwise", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    assert.equal(page.facts["Dimensions"], "10 × 20 × 30 mm");
    await page.fill("Old unit", 25.4);
    await page.fill("Old up axis", "y");
    assert.equal(page.facts["Dimensions"], "254 × 762 × 508 mm");
    await page.press("Convert");
    const model = await read("a.3mf", glint.bytes("D:\\a.3mf"));
    assert.deepEqual([model.about.unit, model.about.up, sidesIn(model)], [1, "z", [254, 762, 508]]);
});

test("what is up in the files of one type is kept in mind for the next ones, but not for those of others", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX, "D:\\a.obj": COLORED });
    await page.fill("Old up axis", "y");
    assert.equal((await glint.run("Convert…", "D:\\a.stl")).fields["Old up axis"], "y");
    assert.equal((await glint.run("Convert…", "D:\\a.obj")).fields["Old up axis"], "z");
});

test("a glTF says what its numbers mean, so nobody is asked, and a new STL has millimeters with z up", async () => {
    const glb = (await converted({ "D:\\a.stl": BOX }, { "New format": "glb" })).bytes("D:\\a.glb");
    const { glint, page } = await pageFor({ "D:\\a.glb": glb });
    assert.deepEqual(Object.keys(page.fields), ["New format", "New unit", "New up axis"]);
    await page.press("Convert");
    const back = await read("a.stl", glint.bytes("D:\\a.stl"));
    assert.deepEqual([sidesIn(back), placesIn(back)], [[10, 20, 30], box([10, 20, 30]).flat()]);
});

test("an STL, an OBJ and a PLY can have another unit and another way up, for the program that they are for", async () => {
    for (const type of ["stl", "obj", "ply"]) {
        const files: Files = type === "stl" ? { "D:\\a.obj": COLORED } : { "D:\\a.stl": BOX };
        const glint = await converted(files, { "New format": type, "New unit": 10, "New up axis": "y" });
        const sides = type === "stl" ? [0.1, 0.3, 0.2] : [1, 3, 2];
        assert.deepEqual(sidesIn(await read(`a.${type}`, glint.bytes(`D:\\a.${type}`))), sides, type);
    }
});

test("a unit and a way up that are chosen one right after the other are both in the new file", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    await page.fill("New format", "obj");
    await Promise.all([page.fill("New unit", 10), page.fill("New up axis", "y")]);
    await page.press("Convert");
    assert.deepEqual(sidesIn(await read("a.obj", glint.bytes("D:\\a.obj"))), [1, 3, 2]);
});

test("what stays behind is said before a file is written", async () => {
    const { page } = await pageFor({ "D:\\a.obj": COLORED });
    const colors = "STL has no room for colors, so they stay behind";
    assert.deepEqual(page.texts, [colors, "STL has no room for 2 parts, so they become one"]);
    await page.fill("New format", "ply");
    assert.deepEqual(page.texts, ["PLY has no room for 2 parts, so they become one"]);
    await page.fill("New format", "glb");
    assert.deepEqual(page.texts, []);
});

test("animations and the pictures that nothing here reads are named among what stays behind", async () => {
    const { bufferViews, data } = viewsOf(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
    const glb = {
        bufferViews,
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
        animations: [{ channels: [], samplers: [] }],
        materials: [{ normalTexture: { index: 0 } }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
        nodes: [{ mesh: 0 }],
    };
    const pictures = "Its pictures for bumps, gloss and glow stay behind";
    const { page } = await pageFor({ "D:\\a.glb": glbOf(glb, data) });
    await page.fill("New format", "obj");
    assert.deepEqual(page.texts, ["Its animations stay behind", pictures]);
    const obj = "mtllib a.mtl\nusemtl a\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3";
    const files = { "D:\\a.obj": obj, "D:\\a.mtl": "newmtl a\nKd 1 0 0\nmap_Bump -bm 1 a.png" };
    const glint = await workbench({ files });
    const other = await glint.run("Convert…", "D:\\a.obj");
    await other.fill("New format", "3mf");
    assert.deepEqual(other.texts, [pictures]);
});

test("a color that lies over a picture has no room in a 3MF and in a PLY, which is said", async () => {
    const bright = new Float32Array([0.5, 0.5, 0.5, 1, 1, 1, 1, 1, 1]);
    const places = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const { bufferViews, data } = viewsOf(
        places,
        new Float32Array(6),
        bright,
        new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    );
    const textsWith = async (baseColorFactor: number[], attributes: Record<string, number>, type: string) => {
        const pbrMetallicRoughness = { baseColorFactor, baseColorTexture: { index: 0 } };
        const glb = {
            bufferViews,
            accessors: ["VEC3", "VEC2", "VEC3"].map((type, bufferView) => ({
                bufferView,
                componentType: 5126,
                count: 3,
                type,
            })),
            images: [{ bufferView: 3 }],
            textures: [{ source: 0 }],
            materials: [{ pbrMetallicRoughness }],
            meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1, ...attributes }, material: 0 }] }],
            nodes: [{ mesh: 0 }],
        };
        const { page } = await pageFor({ "D:\\a.glb": glbOf(glb, data) });
        await page.fill("New format", type);
        return page.texts.filter((text) => !text.includes("can't be read"));
    };
    const [red, white] = [
        [1, 0.2, 0.2, 1],
        [1, 1, 1, 1],
    ];
    const lost = (format: string) => [`${format} has no room for colors that lie over a picture, so they stay behind`];
    assert.deepEqual(await textsWith(red, {}, "3mf"), lost("3MF"));
    assert.deepEqual(await textsWith(red, {}, "ply"), lost("PLY"));
    assert.deepEqual(await textsWith(white, { COLOR_0: 2 }, "3mf"), lost("3MF"));
    assert.deepEqual(await textsWith(white, {}, "3mf"), []);
    assert.deepEqual(await textsWith(red, { COLOR_0: 2 }, "obj"), []);
    assert.deepEqual(await textsWith(red, {}, "stl"), ["STL has no room for colors, so they stay behind"]);
});

test("a model stays where it is in an STL, unless it is so far from zero that it would lose its shape", async () => {
    const note = "STL has no room for places this far from zero, so the model moves closer to it";
    const places: [Vector, Vector, Vector, string[]][] = [
        [[10, 20, 30.25], [9000.5, -20_000, 12], [9000.5, -20_000, 12], []],
        [[10, 20, 30.25], [4_500_000.25, -5_500_000, 100], [0.25, 0, 100], [note]],
        // It doesn't help that it is long: what is small in it would lose its shape too.
        [[90_000, 20, 30.25], [4_500_000.25, -5_500_000, 100], [0.25, 0, 100], [note]],
    ];
    for (const [size, place, after, texts] of places) {
        const { glint, page } = await pageFor({ "D:\\a.obj": objLines(box(size, place)) });
        assert.deepEqual(page.texts, texts);
        await page.press("Convert");
        const model = await read("a.stl", glint.bytes("D:\\a.stl"));
        assert.deepEqual(placesIn(model), box(size, after).flat());
    }
});

test("it is said that an STL moves when it is only too far from zero in its new unit", async () => {
    const { glint, page } = await pageFor({ "D:\\a.obj": objLines(box([1, 2, 3], [9000.1234, 0, 0])) });
    assert.deepEqual(page.texts, []);
    await page.fill("Old unit", "1000");
    assert.deepEqual(page.texts, ["STL has no room for places this far from zero, so the model moves closer to it"]);
    await page.press("Convert");
    const [x] = placesIn(await read("a.stl", glint.bytes("D:\\a.stl")))[0];
    assert.equal(Math.round(x * 10) / 10, 123.4);
});

test("some programs write each face as a part of its own, which is more than a GLB has room for", async () => {
    const faces = Array.from({ length: 50_001 }, (_, face) => {
        const [x, y] = [face % 224, Math.trunc(face / 224)];
        return `v ${x} ${y} 0\nv ${x + 1} ${y} 0\nv ${x} ${y + 1} 0\ng ${face}\nf -3 -2 -1\n`;
    });
    const { glint, page } = await pageFor({ "D:\\a.obj": faces.join("") });
    await page.fill("New format", "glb");
    assert.deepEqual(page.texts, ["GLB has no room for 50,001 parts, so they become one"]);
    await page.press("Convert");
    const { parts, triangles } = await read("a.glb", glint.bytes("D:\\a.glb"));
    assert.deepEqual([parts.length, triangles.length / 3], [1, 50_001]);
});

test("what a file has lost already is said too, as it can't get into the new one", async () => {
    const { page } = await pageFor({ "D:\\a.obj": "mtllib gone.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\nf 1 2 9" });
    assert.deepEqual(page.texts, [
        "1 broken triangle is left out",
        "Its colors aren't there, as “gone.mtl” is missing",
    ]);
});

test("a cloud of points stays one, and a format that has only surfaces has no room for it", async () => {
    const { page } = await pageFor({ "D:\\a.ply": CLOUD });
    assert.equal(page.facts["Points"], 2);
    await page.fill("New format", "stl");
    assert.deepEqual(page.texts, ["It has only points, and STL has only room for surfaces"]);
    for (const type of ["obj", "glb"]) {
        const file = (await converted({ "D:\\a.ply": CLOUD }, { "New format": type })).bytes(`D:\\a.${type}`);
        const back = await converted({ [`D:\\b.${type}`]: file }, { "New format": "ply" });
        const model = await read("b.ply", back.bytes("D:\\b.ply"));
        assert.deepEqual(
            [placesIn(model), model.triangles.length],
            [
                [
                    [0, 0, 0],
                    [1, 1, 1],
                ],
                0,
            ],
            type,
        );
        assert.deepEqual(
            [...(model.corners.colors ?? [])].map(partsOf),
            [
                [255, 0, 0, 255],
                [0, 0, 255, 255],
            ],
            type,
        );
    }
});

test("files that are there already stay as they are, and an OBJ still finds its own materials", async () => {
    const files = { "D:\\a.ply": COLORED, "D:\\a.mtl": "mine", "D:\\a.stl": "mine" };
    const glb = (
        await converted(
            { "D:\\a.obj": `mtllib a.mtl\n${COLORED}\nusemtl red\nf 1 2 6`, "D:\\a.mtl": "newmtl red\nKd 1 0 0" },
            { "New format": "glb" },
        )
    ).bytes("D:\\a.glb");
    const glint = await converted({ "D:\\a.glb": glb, ...files }, { "New format": "obj" });
    assert.deepEqual([glint.text("D:\\a.mtl"), glint.has("D:\\a.obj")], ["mine", false]);
    assert.match(glint.text("D:\\a (2).obj"), /\nmtllib a \(2\)\.mtl\n/);
    assert.match(glint.text("D:\\a (2).mtl"), /^# Written by Models for Glint\n/);
    const again = await converted({ "D:\\a.glb": glb, ...files }, { "New format": "stl" });
    assert.deepEqual([again.text("D:\\a.stl"), again.has("D:\\a (2).stl")], ["mine", true]);
});

test("a name can have blanks and signs that mean something else in the files", async () => {
    const name = `50% "ünï" & <#1> 立方体`.replaceAll(/["<>]/g, "'");
    const source = {
        [`D:\\${name}.obj`]: `mtllib ${name}.mtl\nusemtl red\n${COLORED}`,
        [`D:\\${name}.mtl`]: "newmtl red\nmap_Kd a b.png",
        "D:\\a b.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    };
    for (const type of ["3mf", "glb", "ply", "stl"]) {
        const glint = await converted(source, { "New format": type });
        assert.equal((await read(`a.${type}`, glint.bytes(`D:\\${name}.${type}`))).triangles.length, 6, type);
    }
});

test("one file that can't be read doesn't stop the others, and is named with what is wrong with it", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX, "D:\\b.stl": "", "D:\\c.stl": BOX });
    await page.press("Convert 3 files");
    assert.ok(page.isOpen);
    assert.deepEqual(page.rows, [["b.stl", "It is empty"]]);
    assert.ok(page.texts.includes("2 of 3 files are written"));
    assert.deepEqual([glint.has("D:\\a.3mf"), glint.has("D:\\b.3mf"), glint.has("D:\\c.3mf")], [true, false, true]);
});

test("a 3MF has no room for a triangle that has a corner twice, so none is written that would be empty", async () => {
    const corner: Vector = [0, 0, 0];
    const { glint, page } = await pageFor({ "D:\\a.stl": stlOf([[corner, corner, [1, 0, 0]]]) });
    await page.press("Convert");
    assert.deepEqual(page.rows, [["a.stl", "None of its triangles has an area, and 3MF has no room for those"]]);
    assert.equal(glint.has("D:\\a.3mf"), false);
});

test("what is written when somebody stops it stays, and there are no half files", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX, "D:\\b.stl": BOX, "D:\\c.stl": BOX });
    page.stop(({ done = 0 }) => done >= 1.5);
    await page.press("Convert 3 files");
    assert.deepEqual([page.isOpen, page.texts], [true, ["1 of 3 files are written"]]);
    assert.deepEqual(glint.paths.toSorted(), ["D:\\a.3mf", "D:\\a.stl", "D:\\b.stl", "D:\\c.stl"]);
});
