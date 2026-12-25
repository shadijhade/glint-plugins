// Reads OBJ and the materials beside it, as modelers, scanners and compilers write them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { contentOf } from "../model/measure.ts";
import type { Model } from "../model/model.ts";
import { normalIn } from "../model/normals.ts";
import { partsOf, placesIn, read, rounded, sidesIn } from "./making.ts";

/** A square with sides of 10, and four places on a picture. */
const SQUARE = "v 0 0 0\nv 10 0 0\nv 10 10 0\nv 0 10 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\n";

const ON_PICTURE = `${SQUARE}usemtl wood\nf 1/1 2/2 3/3 4/4\n`;

const surfaceOf = (model: Model): number =>
    rounded(contentOf(model, [0, 0, 0], new Uint32Array(model.triangles.length / 3)).surface);

const materialsOf = async (mtl: string) =>
    (await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, { "a.mtl": `newmtl wood\n${mtl}` })).materials;

test("a polygon that goes in on one side is cut inside of it, whatever corner it begins with", async () => {
    // A letter L with an area of 5, by six points.
    const corners = ["0 0", "3 0", "3 1", "1 1", "1 3", "0 3"];
    for (let first = 0; first < corners.length; first += 1) {
        const points = [...corners.slice(first), ...corners.slice(0, first)].map((corner) => `v ${corner} 7`);
        const model = await read("l.obj", `${points.join("\n")}\nf 1 2 3 4 5 6`);
        assert.deepEqual([model.triangles.length / 3, surfaceOf(model)], [4, 5], `${first}`);
    }
});

test("corners can be counted backwards from the last point", async () => {
    const model = await read("a.obj", `${SQUARE}f -4 -3 -2\nv 0 0 5\nf -1 1 2`);
    assert.deepEqual(placesIn(model), [
        [0, 0, 0],
        [10, 0, 0],
        [10, 10, 0],
        [0, 0, 5],
        [0, 0, 0],
        [10, 0, 0],
    ]);
});

test("a line that ends with a \\ goes on in the next one, wherever the file is read in two", async () => {
    for (const end of ["\n", "\r\n", "\r"]) {
        const text = `${SQUARE}f 1 \\\n 2 \\\n3\n`.replaceAll("\n", end);
        for (const partSize of [text.length, 1, 5]) {
            const { triangles } = await read("a.obj", text, {}, { partSize });
            assert.equal(triangles.length / 3, 1, `${JSON.stringify(end)}, ${partSize}`);
        }
    }
});

test("groups are parts, unless the file has objects, and two objects that touch stay two", async () => {
    const groups = await read("a.obj", `${SQUARE}g one\nf 1 2 3\ng two\nf 1 3 4`);
    assert.deepEqual(
        groups.parts.map(({ name, from, to }) => [name, from, to]),
        [
            ["one", 0, 1],
            ["two", 1, 2],
        ],
    );
    assert.equal(groups.points.length / 3, 4);
    const again = SQUARE.replaceAll(/^vt.*\n/gm, "");
    const objects = await read("a.obj", `o one\n${SQUARE}g left\nf 1 2 3\no two\n${again}g right\nf 5 7 8`);
    assert.deepEqual(
        objects.parts.map(({ name }) => name),
        ["one", "two"],
    );
    assert.equal(objects.points.length / 3, 6);
});

test("points have colors behind them, from 0 to 1 or to 255", async () => {
    for (const [white, half] of [
        ["1 1 1", "1 0.5 0"],
        ["255 255 255", "255 128 0"],
    ]) {
        const model = await read("scan.obj", `v 0 0 0 ${white}\nv 1 0 0 ${half}\nv 0 1 0 ${half}\nf 1 2 3`);
        const [first, second] = model.corners.colors ?? [];
        assert.deepEqual(
            [partsOf(first), partsOf(second)],
            [
                [255, 255, 255, 255],
                [255, 128, 0, 255],
            ],
        );
    }
});

test("a dark point stays dark in a file whose colors go to 255, wherever it stands", async () => {
    const model = await read("scan.obj", "v 0 0 0 1 1 0\nv 1 0 0 200 100 50\nv 0 1 0 0 1 1\nf 1 2 3");
    const [before, bright, after] = [...(model.corners.colors ?? [])].map(partsOf);
    assert.deepEqual(
        [before, bright, after],
        [
            [0, 0, 0, 255],
            [200, 100, 50, 255],
            [0, 1, 1, 255],
        ],
    );
});

test("a polygon with a corner that isn't there is left out, and so is one with fewer than three", async () => {
    const model = await read("a.obj", `${SQUARE}f 1 2 9\nf 0 1 2\nf 1 2\nf -9 1 2\nf 1 2 3`);
    assert.deepEqual([model.triangles.length / 3, model.about.broken], [1, 4]);
});

test("points without any faces are a cloud, also far from zero", async () => {
    const model = await read("a.obj", "v 1e300 0 0\nv 500000.25 0 1 1 0 0\nv nan 0 0\nv 500001.5 0 2 0 0 1\n");
    assert.deepEqual(
        [placesIn(model), model.triangles.length],
        [
            [
                [500000.25, 0, 1],
                [500001.5, 0, 2],
            ],
            0,
        ],
    );
    assert.deepEqual([...(model.corners.colors ?? [])].map(partsOf), [
        [255, 0, 0, 255],
        [0, 0, 255, 255],
    ]);
});

test("a mark in front of the text that says that it is UTF-8 is no part of the first line", async () => {
    const model = await read("a.obj", `\ufeff${SQUARE}f 1 2 3 4`);
    assert.deepEqual([model.triangles.length / 3, sidesIn(model)], [2, [10, 10, 0]]);
});

test("the corners of a polygon can have slashes with nothing behind them", async () => {
    for (const face of ["f 1/ 2/ 3/ 4/", "f 1// 2// 3// 4//", "f 1/1/ 2/2/ 3/3/ 4/4/", "f 1/1 2/ 3/3 4"]) {
        const model = await read("a.obj", `${SQUARE}${face}`);
        assert.deepEqual([placesIn(model).length, surfaceOf(model)], [6, 100], face);
    }
});

test("a file can end in the middle of a line", async () => {
    for (const end of ["v", "v ", "f", "f 1/", "vt", "vn 1", "usemtl", "o", "\\"]) {
        assert.equal((await read("a.obj", `${SQUARE}f 1 2 3\n${end}`)).triangles.length / 3, 1, end);
    }
});

test("materials come from a file beside it, whose name can have blanks in it", async () => {
    const mtl = "newmtl red\nKd 1 0 0\nd 0.25\nnewmtl steel\nKd 0.5 0.5 0.5\nPm 1\nPr 0.3\nTr 0.5";
    const text = `mtllib my colors.mtl\n${SQUARE}usemtl red\nf 1 2 3\nusemtl steel\nf 1 3 4\nusemtl other\nf 1 2 4`;
    const { materials, materialOf } = await read("a.obj", text, { "my colors.mtl": mtl });
    const [red, steel, other] = materials;
    assert.deepEqual([red.name, red.color, red.solid], ["red", [1, 0, 0], 0.25]);
    assert.deepEqual([steel.metal, steel.rough, steel.solid], [1, 0.3, 0.5]);
    assert.equal(other.name, "other");
    assert.deepEqual([...(materialOf ?? [])], [0, 1, 2]);
});

test("one line can name several files with materials", async () => {
    const others = { "a.mtl": "newmtl red\nKd 1 0 0", "b.mtl": "newmtl blue\nKd 0 0 1" };
    const text = `mtllib a.mtl b.mtl\n${SQUARE}usemtl red\nf 1 2 3\nusemtl blue\nf 1 3 4`;
    const { materials } = await read("a.obj", text, others);
    assert.deepEqual(
        materials.map(({ color }) => color),
        [
            [1, 0, 0],
            [0, 0, 1],
        ],
    );
});

test("a picture is found in a folder beside the model, and right beside it when the path is from another PC", async () => {
    const picture = new Uint8Array([1, 2, 3]);
    for (const [name, file] of [
        ["textures/oak wood.png", "textures\\oak wood.png"],
        ["C:\\Users\\Somebody\\oak wood.png", "oak wood.png"],
        ["../../shared/oak wood.png", "oak wood.png"],
    ]) {
        const others = { "a.mtl": `newmtl wood\nKd 0 0 0\nmap_Kd ${name}`, [file]: picture };
        const { materials, corners } = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, others);
        assert.deepEqual([materials[0].picture?.beside, materials[0].picture?.bytes], [file, picture]);
        // The black beside it isn't meant to go with the picture.
        assert.deepEqual(materials[0].color, [1, 1, 1]);
        // In the file the picture begins at its lower edge.
        assert.deepEqual([...(corners.uvs ?? [])].slice(0, 6), [0, 1, 1, 1, 1, 0]);
    }
});

test("the options in front of a picture's name are no part of it", async () => {
    const mtl = "newmtl wood\nmap_Kd -s 2 4 1 -o 0.5 0 0 -clamp on -bm 1.5 my wood.png";
    const others = { "a.mtl": mtl, "my wood.png": new Uint8Array(1) };
    const { materials, corners } = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, others);
    assert.deepEqual([materials[0].picture?.name, materials[0].picture?.beyond], ["my wood.png", ["edge", "edge"]]);
    assert.deepEqual([...(corners.uvs ?? [])].slice(0, 6), [0.5, 1, 2.5, 1, 2.5, -3]);
});

test("the options of a picture can be in capitals, and have tabs between their numbers", async () => {
    const mtl = "newmtl wood\nmap_Kd -S 2\t4 -O 0.5\t0.25 -CLAMP ON wood.png";
    const others = { "a.mtl": mtl, "wood.png": new Uint8Array(1) };
    const { materials, corners } = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, others);
    assert.deepEqual([materials[0].picture?.name, materials[0].picture?.beyond], ["wood.png", ["edge", "edge"]]);
    assert.deepEqual([...(corners.uvs ?? [])].slice(0, 6), [0.5, 0.75, 2.5, 0.75, 2.5, -3.25]);
});

test("the same picture can go on beyond its edges in one material, and end there in another one", async () => {
    const mtl = "newmtl once\nmap_Kd -clamp on wood.png\nnewmtl again\nmap_Kd wood.png";
    const text = `mtllib a.mtl\n${SQUARE}usemtl once\nf 1/1 2/2 3/3\nusemtl again\nf 1/1 3/3 4/4`;
    const { materials } = await read("a.obj", text, { "a.mtl": mtl, "wood.png": new Uint8Array(1) });
    assert.deepEqual(
        materials.map(({ picture }) => picture?.beyond),
        [
            ["edge", "edge"],
            ["again", "again"],
        ],
    );
});

test("where a picture lies, the colors of points don't count, as a scan has the same ones in both", async () => {
    const points = "v 0 0 0 0.5 0.4 0.3\nv 1 0 0 0.5 0.4 0.3\nv 0 1 0 0.5 0.4 0.3\nvt 0 0\n";
    const text = `mtllib a.mtl\n${points}usemtl skin\nf 1/1 2/1 3/1\nf 1 2 3\nusemtl gone\nf 1/1 2/1 3/1`;
    const mtl = "newmtl skin\nmap_Kd skin.jpg\nnewmtl gone\nmap_Kd gone.jpg";
    const { corners } = await read("a.obj", text, { "a.mtl": mtl, "skin.jpg": new Uint8Array(1) });
    const brown = [128, 102, 77, 255];
    assert.deepEqual(
        [0, 3, 6].map((corner) => partsOf(corners.colors?.[corner] ?? 0)),
        [[0, 0, 0, 0], brown, brown],
    );
});

test("a material without a highlight is matte, and one with a small highlight is smooth", async () => {
    const [matte] = await materialsOf("Kd 1 1 1\nKs 0 0 0\nNs 900");
    const [shiny] = await materialsOf("Kd 1 1 1\nKs 1 1 1\nNs 900");
    const [dull] = await materialsOf("Kd 1 1 1\nKs 1 1 1\nNs 5");
    assert.equal(matte.rough, 1);
    assert.ok(shiny.rough < dull.rough && dull.rough < 1);
});

test("what MeshLab calls solid isn't taken for something that nobody can see", async () => {
    // It writes how solid a material is where others write how clear it is.
    const [solid] = await materialsOf("Kd 1 0 0\nTr 1.000000");
    const [half] = await materialsOf("Kd 1 0 0\nTr 0.5");
    assert.deepEqual([solid.solid, half.solid], [1, 0.5]);
});

test("the names in a file with materials can be in Windows' old code page", async () => {
    const picture = new Uint8Array([1, 2, 3]);
    // There each of these letters is one byte.
    const mtl = Uint8Array.from("newmtl wood\nmap_Kd Größe.png", (letter) => letter.charCodeAt(0));
    const { materials } = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, { "a.mtl": mtl, "Größe.png": picture });
    assert.deepEqual(materials[0].picture?.bytes, picture);
});

test("what is missing beside it is named once", async () => {
    const withoutFile = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}mtllib a.mtl`);
    assert.deepEqual(withoutFile.about.notes, ["Its colors aren't there, as “a.mtl” is missing"]);
    const mtl = "newmtl wood\nKd 0.5 0.5 0.5\nmap_Kd wood.png\nnewmtl more\nmap_Kd wood.png";
    const { about, materials } = await read("a.obj", `mtllib a.mtl\n${ON_PICTURE}`, { "a.mtl": mtl });
    assert.deepEqual(about.notes, ["The picture “wood.png” isn't there"]);
    assert.deepEqual(materials[0].color, [0.5, 0.5, 0.5]);
});

test("a comment says the program, and sometimes the unit", async () => {
    const aboutOf = async (comment: string) => {
        const { madeWith, unit } = (await read("a.obj", `${comment}\n${SQUARE}f 1 2 3`)).about;
        return [madeWith, unit];
    };
    assert.deepEqual(await aboutOf("# Blender 4.2.1 LTS\n# www.blender.org"), ["Blender 4.2.1 LTS", undefined]);
    const maya = "# This file uses centimeters as units for non-parametric coordinates.";
    assert.deepEqual(await aboutOf(maya), ["Maya", 10]);
    const sketchUp = "# Exported from SketchUp, (c) 2000-2012 Trimble Navigation Limited\n# File units = inches";
    assert.deepEqual(await aboutOf(sketchUp), ["SketchUp", 25.4]);
    assert.deepEqual(await aboutOf("# 4 vertices"), [undefined, undefined]);
});

test("the numbers in it can be as long and as odd as programs write them", async () => {
    const points = "v -0.00000000000000000001 1.00000000000000000000001 1e3\nv 1.5E+02 .5 -7.\nv +2 3 1e-400";
    const model = await read("a.obj", `${points}\nf 1//1 2//2 3//3`);
    assert.deepEqual(sidesIn(model), [150, 2.5, 1007]);
});

test("a normal can be of any length, as only the way that it points counts", async () => {
    const normals = "vn 1e200 0 0\nvn 0 -0.002 0\nvn 0 0 1e999";
    const { corners } = await read("a.obj", `${SQUARE}${normals}\nf 1//1 2//2 3//3`);
    const [long, short, endless] = corners.normals ?? [];
    assert.deepEqual([normalIn(long), normalIn(short), endless], [[1, 0, 0], [0, -1, 0], 0]);
});

test("what a compiler calls .obj is no model, and it says so", async () => {
    const part = new Uint8Array([0x64, 0x86, 0x0d, 0x00, 0x3b, 0x1c, 0x5f, 0x66]);
    await assert.rejects(read("main.obj", part), {
        message: "It comes from a compiler and has a part of a program in it, not a 3D model",
    });
    await assert.rejects(read("notes.obj", "Only some words"), { message: "There is no 3D model in it" });
});
