// What the corners of triangles have, where not all of them have the same: colors, places on a picture, and normals.

import assert from "node:assert/strict";
import { test } from "node:test";
import { normalIn } from "../model/normals.ts";
import { colorsOfCorners } from "../write/colors.ts";
import { converted, partsOf, read, type Files } from "./making.ts";
import { PLACE, plyOf, SQUARE, square } from "./plies.ts";

const [RED, GREEN, BLUE] = [
    [255, 0, 0, 255],
    [0, 255, 0, 255],
    [0, 0, 255, 255],
];

/** A blue triangle, with these words behind each of its three points and `more` about its material. */
const blueWith = (behind: readonly string[], more = ""): Files => ({
    "D:\\a.obj": [
        "mtllib a.mtl\nusemtl blue",
        ...["0 0 0", "1 0 0", "0 1 0"].map((point, corner) => `v ${point} ${behind[corner]}`),
        "f 1 2 3",
    ].join("\n"),
    "D:\\a.mtl": `newmtl blue\nKd 0 0 1\n${more}`,
});

/** The colors that the corners of a model have once it is written in each format that has room for them. */
async function colorsAfter(files: Files): Promise<number[][][]> {
    const colors: number[][][] = [];
    for (const type of ["3mf", "glb", "ply", "obj"]) {
        const glint = await converted(files, { "New format": type });
        // An OBJ has its colors in another file, and there is one with its name already.
        const [name, others] = type === "obj" ? ["a (2)", { "a (2).mtl": glint.bytes("D:\\a (2).mtl") }] : ["a", {}];
        const model = await read(`${name}.${type}`, glint.bytes(`D:\\${name}.${type}`), others);
        colors.push([...(colorsOfCorners(model) ?? [])].map(partsOf));
    }
    return colors;
}

/** What begins as a PNG is taken for one. Nobody looks into it here. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

const inEach = <T>(one: T): T[] => [one, one, one, one];

test("a corner without a color has that of the material in every format, beside those with their own", async () => {
    assert.deepEqual(await colorsAfter(blueWith(["", "1 0 0", "0 1 0"])), inEach([BLUE, RED, GREEN]));
    assert.deepEqual(await colorsAfter(blueWith(["1 0 0", "", ""])), inEach([RED, BLUE, BLUE]));
});

test("glass stays clear in every format when its points have colors", async () => {
    const [red, green] = [RED, GREEN].map((color) => [...color.slice(0, 3), 51]);
    assert.deepEqual(await colorsAfter(blueWith(["1 0 0", "0 1 0", "1 0 0"], "d 0.2")), inEach([red, green, red]));
});

test("a triangle without any color has that of the material in every format, beside one with its own", async () => {
    const files = blueWith(["1 0 0", "0 1 0", "1 0 0"]);
    const both = { ...files, "D:\\a.obj": `${files["D:\\a.obj"]}\nv 5 0 0\nv 6 0 0\nv 5 1 0\nf 4 5 6` };
    // Not every format keeps the triangles in their order.
    const sorted = (await colorsAfter(both)).map((colors) => colors.map(String).sort());
    assert.deepEqual(sorted, inEach([BLUE, BLUE, BLUE, GREEN, RED, RED].map(String)));
});

test("a corner without a normal has that of the surface in every format, beside those with their own", async () => {
    // Both triangles face along x, and two corners say that it is the other way there.
    const obj = "v 0 0 0\nv 0 1 0\nv 0 0 1\nv 0 1 1\nvn -1 0 0\nf 1 2//1 3//1\nf 2 4 3";
    for (const [type, path] of [
        ["obj", "D:\\a (2).obj"],
        ["glb", "D:\\a.glb"],
    ]) {
        const glint = await converted({ "D:\\a.obj": obj }, { "New format": type });
        const { normals } = (await read(`a.${type}`, glint.bytes(path))).corners;
        assert.deepEqual(
            [...(normals ?? [])].map((normal) => Math.round(normalIn(normal)[0])),
            [1, -1, -1, 1, 1, 1],
            type,
        );
    }
});

/** What stands on a picture: the material in an OBJ, and the pictures beside that. */
const WOOD: Files = { "a.mtl": "newmtl wood\nmap_Kd wood.png", "wood.png": new Uint8Array(1) };

/** The points of a square and four places on a picture, for an OBJ. */
const ON_WOOD = `mtllib a.mtl\nusemtl wood
v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0
vt 0.5 0.5\nvt 1 0.5\nvt 1 1\nvt 0.5 1\n`;

test("a triangle lies on a picture only when all of its corners say where", async () => {
    const whole = [0.5, 0.5, 1, 0, 0.5, 0];
    for (const face of ["f 1 2/2 3/3", "f 1/1 2 3/3", "f 1/1 2/2 3", "f 1/1 2/99999 3/3", "f 1/1 2/-5 3/3"]) {
        const { corners } = await read("a.obj", `${ON_WOOD}${face}\nf 1/1 3/3 4/4`, WOOD);
        assert.deepEqual([...(corners.uvs ?? [])], [0, 0, 0, 0, 0, 0, ...whole], face);
    }
});

test("a corner whose place on a picture is no number lies at the edge of that, so that no file has such a place", async () => {
    // One number is enough in an OBJ, and that is how far across it is.
    const { corners } = await read("a.obj", `${ON_WOOD}vt 0.25\nvt nan 1e99\nf 1/5 2/6 3/3`, WOOD);
    assert.deepEqual([...(corners.uvs ?? [])], [0.25, 1, 0, 0, 1, 0]);
    const vertex = { properties: [...PLACE, "float s", "float t"], rows: square([Number.NaN, Infinity]) };
    const ply = plyOf({ vertex, face: SQUARE.face }, "binary_little_endian", ["comment TextureFile wood.png"]);
    const glint = await converted({ "D:\\a.ply": ply, "D:\\wood.png": PNG }, { "New format": "3mf" });
    const { uvs } = (await read("a.3mf", glint.bytes("D:\\a.3mf"))).corners;
    assert.deepEqual([...(uvs ?? [])], Array(12).fill(0));
});

test("a color that is black and clear is one too, unless a file has nothing else", async () => {
    const properties = [...PLACE, ...["red", "green", "blue", "alpha"].map((name) => `uchar ${name}`)];
    const colorsWith = async (solids: readonly number[]) => {
        const rows = square().map((place, point) => [...place, 0, 0, 0, solids[point]]);
        return (await read("a.ply", plyOf({ vertex: { properties, rows }, face: SQUARE.face }))).corners.colors;
    };
    assert.equal(await colorsWith([0, 0, 0, 0]), undefined);
    const colors = [...((await colorsWith([255, 0, 0, 0])) ?? [])];
    // The first point is a corner of both triangles.
    assert.deepEqual([colors.includes(0), colors.filter((color) => color >>> 24 === 255).length], [false, 2]);
});
