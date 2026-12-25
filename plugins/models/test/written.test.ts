// What is written in each format: right to the last byte, with all that there is room for.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Model } from "../model/model.ts";
import { entriesOf, unpacked } from "../read/zip.ts";
import {
    box,
    converted,
    glbOf,
    objLines,
    partsOf,
    placesIn,
    read,
    rounded,
    sidesIn,
    stlOf,
    viewsOf,
    type Files,
    type Triangle,
} from "./making.ts";

/** What begins as a PNG is taken for one. Nobody looks into it here. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

/** Three squares in two parts: a red one, one of clear blue glass, and one with a picture. */
const SQUARES = `mtllib look.mtl
v 0 0 0\nv 1 0 0\nv 1 2 0\nv 0 2 0
v 0 0 3\nv 1 0 3\nv 1 2 3\nv 0 2 3
vt 0 0\nvt 1 0\nvt 1 1\nvt 0 1
o Top & "bottom"
usemtl red\nf 4 3 2 1
usemtl glass\nf 5 6 7 8
o Side
usemtl wood\nf 1/1 2/2 6/3 5/4`;

const LOOK = "newmtl red\nKd 1 0 0\nnewmtl glass\nKd 0 0 1\nd 0.5\nnewmtl wood\nmap_Kd textures/wood.png";

const FILES: Files = { "D:\\a.obj": SQUARES, "D:\\look.mtl": LOOK, "D:\\textures\\wood.png": PNG };

const textIn = (bytes: Uint8Array): string => new TextDecoder("latin1").decode(bytes);

const countIn = ({ triangles }: Model): number => triangles.length / 3;

/** The JSON and the data of a GLB, once its head and the heads of these two are right. */
function openedGlb(bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const words = (at: number, count: number) =>
        Array.from({ length: count }, (_, word) => view.getUint32(at + word * 4, true));
    const [magic, version, length, size, kind] = words(0, 5);
    assert.deepEqual([magic, version, length, size % 4, kind], [0x46546c67, 2, bytes.length, 0, 0x4e4f534a]);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
    const data = bytes.subarray(28 + size);
    assert.deepEqual([words(20 + size, 2), data.length % 4], [[data.length, 0x004e4942], 0]);
    assert.deepEqual(json.buffers, [{ byteLength: data.length }]);
    return { json, data };
}

/** The kinds of numbers in a glTF, by what it calls them, and how many of them an entry of each type has. */
const KINDS: Record<number, typeof Uint16Array | typeof Uint32Array | typeof Float32Array> = {
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
};
const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** The entries of an accessor. */
function entriesIn({ json, data }: ReturnType<typeof openedGlb>, accessor: number): number[][] {
    const { bufferView, byteOffset, componentType, count, type } = json.accessors[accessor];
    const [kind, size] = [KINDS[componentType], SIZES[type]];
    const from = json.bufferViews[bufferView].byteOffset + byteOffset;
    assert.equal(from % kind.BYTES_PER_ELEMENT, 0, "a number has to lie at a multiple of its size");
    const numbers = new kind(data.slice(from, from + count * size * kind.BYTES_PER_ELEMENT).buffer);
    return Array.from({ length: count }, (_, entry) => [...numbers.subarray(entry * size, entry * size + size)]);
}

interface GlbAbout {
    materials: readonly object[];
    /** What its pictures are called. The last byte of each is its number. */
    pictures?: readonly string[];
    name?: string;
}

/** A GLB with a triangle for each of its materials. */
function trianglesIn({ materials, pictures = [], name }: GlbAbout): Uint8Array {
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        new Float32Array([0, 0, 1, 0, 0, 1]),
        ...pictures.map((_, number) => new Uint8Array([...PNG, number])),
    );
    const attributes = { POSITION: 0, TEXCOORD_0: 1 };
    const json = {
        bufferViews,
        accessors: ["VEC3", "VEC2"].map((type, bufferView) => ({ bufferView, componentType: 5126, count: 3, type })),
        images: pictures.map((name, number) => ({ name, bufferView: number + 2 })),
        textures: pictures.map((_, source) => ({ source })),
        materials,
        meshes: [{ primitives: materials.map((_, material) => ({ attributes, material })) }],
        nodes: [{ mesh: 0, name }],
    };
    return glbOf(json, data);
}

test("an STL has 84 bytes and 50 for each triangle, with the way that it faces", async () => {
    const one: Triangle = [
        [0, 0, 0],
        [2, 0, 0],
        [0, 0, -2],
    ];
    const glint = await converted(
        {
            "D:\\a.ply":
                "ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\n" +
                `element face 1\nproperty list uchar int vertex_indices\nend_header\n${one.map((point) => point.join(" ")).join("\n")}\n3 0 1 2\n`,
        },
        { "New format": "stl" },
    );
    const bytes = glint.bytes("D:\\a.stl");
    // Only the ones that are texts begin with "solid".
    assert.ok(!textIn(bytes).startsWith("solid"));
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    assert.deepEqual([bytes.length, view.getUint32(80, true), view.getUint16(132, true)], [134, 1, 0]);
    const numbers = Array.from({ length: 12 }, (_, at) => view.getFloat32(84 + at * 4, true) + 0);
    assert.deepEqual(numbers, [0, 1, 0, ...one.flat()]);
});

test("a GLB is in meters with y up, and says how large each part is", async () => {
    const glint = await converted({ "D:\\box.stl": stlOf(box([10, 20, 30])) }, { "New format": "glb" });
    const file = openedGlb(glint.bytes("D:\\box.glb"));
    const { attributes, indices } = file.json.meshes[0].primitives[0];
    const points = entriesIn(file, attributes.POSITION);
    const { min, max } = file.json.accessors[attributes.POSITION];
    const along = [0, 1, 2].map((axis) => points.map((point) => point[axis]));
    assert.deepEqual([min, max], [along.map((all) => Math.min(...all) + 0), along.map((all) => Math.max(...all) + 0)]);
    // What was 20 deep goes away from the viewer, and what was 30 high goes up.
    assert.deepEqual([...min, ...max].map(rounded), [0, 0, -0.02, 0.01, 0.03, 0]);
    // A box is sharp at its edges, so each of its sides has four points of its own.
    const corners = entriesIn(file, indices).flat();
    assert.deepEqual([points.length, corners.length, Math.max(...corners)], [24, 36, 23]);
    for (const normal of entriesIn(file, attributes.NORMAL)) assert.equal(rounded(Math.hypot(...normal)), 1);
});

test("a GLB has its parts as nodes, its colors as brightnesses, and its pictures inside", async () => {
    const file = openedGlb((await converted(FILES, { "New format": "glb" })).bytes("D:\\a.glb"));
    const { nodes, meshes, materials, textures, images, bufferViews } = file.json;
    assert.deepEqual(
        nodes.map(({ name }: { name: string }) => name),
        [`Top & "bottom"`, "Side"],
    );
    const [[red, glass], [side]] = meshes.map(({ primitives }: { primitives: object[] }) => primitives);
    const { name, pbrMetallicRoughness, alphaMode } = materials[red.material];
    assert.deepEqual([name, pbrMetallicRoughness.baseColorFactor, alphaMode], ["red", [1, 0, 0, 1], undefined]);
    const clear = materials[glass.material];
    assert.deepEqual([clear.pbrMetallicRoughness.baseColorFactor, clear.alphaMode], [[0, 0, 1, 0.5], "BLEND"]);
    const { index } = materials[side.material].pbrMetallicRoughness.baseColorTexture;
    const { bufferView, mimeType } = images[textures[index].source];
    const { byteOffset, byteLength } = bufferViews[bufferView];
    assert.deepEqual([mimeType, file.data.slice(byteOffset, byteOffset + byteLength)], ["image/png", PNG]);
    // In a glTF a picture begins at its upper edge, and in an OBJ at the lower one.
    assert.deepEqual(entriesIn(file, side.attributes.TEXCOORD_0), [
        [0, 1],
        [1, 1],
        [1, 0],
        [0, 0],
    ]);
});

test("a GLB keeps the triangles of all materials when nobody knows what those look like", async () => {
    const triangle = (name: string, z: number) => `usemtl ${name}\nv 0 0 ${z}\nv 1 0 ${z}\nv 0 1 ${z}\nf -3 -2 -1\n`;
    const obj = `mtllib gone.mtl\n${["skin", "hair", "cloth"].map(triangle).join("")}`;
    const file = openedGlb((await converted({ "D:\\a.obj": obj }, { "New format": "glb" })).bytes("D:\\a.glb"));
    const { meshes, materials } = file.json;
    assert.deepEqual(
        meshes[0].primitives.map(({ material, indices }: { material: number; indices: number }) => [
            materials[material]?.name,
            entriesIn(file, indices).flat(),
        ]),
        [
            ["skin", [0, 1, 2]],
            ["hair", [3, 4, 5]],
            ["cloth", [6, 7, 8]],
        ],
    );
});

test("a triangle of a GLB lets something through when only one of its corners does", async () => {
    const properties = ["float x", "float y", "float z", "uchar red", "uchar green", "uchar blue", "uchar alpha"];
    const ply = [
        "ply\nformat ascii 1.0\nelement vertex 3",
        ...properties.map((property) => `property ${property}`),
        "element face 1\nproperty list uchar int vertex_indices\nend_header",
        "0 0 0 255 0 0 255\n1 0 0 255 0 0 255\n0 1 0 255 0 0 51\n3 0 1 2\n",
    ];
    const file = openedGlb(
        (await converted({ "D:\\a.ply": ply.join("\n") }, { "New format": "glb" })).bytes("D:\\a.glb"),
    );
    const [{ attributes, material }] = file.json.meshes[0].primitives;
    const solid = entriesIn(file, attributes.COLOR_0).map(([, , , alpha]) => Math.round((alpha / 0xffff) * 255));
    assert.deepEqual([solid, file.json.materials[material].alphaMode], [[255, 255, 51], "BLEND"]);
});

test("the points of a cloud keep their colors in a GLB, and the way that they face", async () => {
    const properties = ["x", "y", "z", "nx", "ny", "nz", "red", "green", "blue"];
    const ply = [
        "ply\nformat ascii 1.0\nelement vertex 2",
        ...properties.map((name, at) => `property ${at < 6 ? "float" : "uchar"} ${name}`),
        "end_header\n0 0 0 0 0 1 255 0 0\n1 1 1 1 0 0 0 0 255\n",
    ];
    const file = openedGlb(
        (await converted({ "D:\\a.ply": ply.join("\n") }, { "New format": "glb" })).bytes("D:\\a.glb"),
    );
    const [{ attributes, mode }] = file.json.meshes[0].primitives;
    const [normals, colors] = [attributes.NORMAL, attributes.COLOR_0].map((one) => entriesIn(file, one));
    // What was along z is along y in there.
    assert.deepEqual(
        normals.map((normal) => normal.map(rounded)),
        [
            [0, 1, 0],
            [1, 0, 0],
        ],
    );
    const all = 0xffff;
    assert.deepEqual(
        [mode, colors],
        [
            0,
            [
                [all, 0, 0, all],
                [0, 0, all, all],
            ],
        ],
    );
});

test("a 3MF says what the files in it are, and where its model is", async () => {
    const item = (await converted(FILES, { "New format": "3mf" })).item("D:\\a.3mf");
    const entries = await entriesOf(item);
    const bytesOf = (name: string) => unpacked(item, entries.get(name) ?? assert.fail(name));
    const kind = "http://schemas.microsoft.com/3dmanufacturing/2013/01";
    for (const [name, line] of [
        [
            "[content_types].xml",
            `<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>`,
        ],
        ["_rels/.rels", `<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="${kind}/3dmodel"/>`],
        [
            "3d/_rels/3dmodel.model.rels",
            `<Relationship Target="/3D/Textures/1.png" Id="rel0" Type="${kind}/3dtexture"/>`,
        ],
        ["3d/3dmodel.model", `<base name="glass" displaycolor="#0000FF80"/>`],
        ["3d/3dmodel.model", `name="Top &amp; &quot;bottom&quot;"`],
    ]) {
        assert.ok(textIn(await bytesOf(name)).includes(line), line);
    }
    assert.deepEqual(await bytesOf("3d/textures/1.png"), PNG);
});

test("a 3MF stands on the plate, and what is one surface is one object, as a printer has to know what is inside", async () => {
    // One box whose six sides are groups, and another box beside it.
    const lines = (at: number) => {
        const triangles = box([1, 1, 1], [at, -5, -5]);
        return [0, 2, 4, 6, 8, 10].map((side) => `g side${side}\n${objLines(triangles.slice(side, side + 2))}`);
    };
    const glint = await converted({ "D:\\a.obj": [...lines(0), ...lines(3)].join("\n") }, { "New format": "3mf" });
    const model = await read("a.3mf", glint.bytes("D:\\a.3mf"));
    assert.deepEqual(
        model.parts.map(({ from, to }) => to - from),
        [12, 12],
    );
    assert.deepEqual(placesIn(model)[0], [0, 0, 0]);
});

test("an OBJ has its materials and its pictures beside it", async () => {
    const glb = (await converted(FILES, { "New format": "glb" })).bytes("D:\\a.glb");
    const glint = await converted({ "D:\\a.glb": glb }, { "New format": "obj" });
    assert.match(glint.text("D:\\a.obj"), /^# Written by Models for Glint\nmtllib a\.mtl\n/);
    assert.match(glint.text("D:\\a.obj"), /\no Top_&_"bottom"\nusemtl red\nf /);
    const [, picture] = /\nnewmtl wood\n[^]*\nmap_Kd (.*)/.exec(glint.text("D:\\a.mtl")) ?? [];
    assert.deepEqual(glint.bytes(`D:\\${picture}`), PNG);
});

test("a picture that ends at its edges does so in an OBJ too, which only says it where it can be seen", async () => {
    for (const [to, line] of [
        [2, "map_Kd -clamp on a-wood.png"],
        [1, "map_Kd a-wood.png"],
    ] as const) {
        const files: Files = {
            "D:\\a.obj": `mtllib a.mtl\nusemtl a\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt ${to} 0\nvt 0 1\nf 1/1 2/2 3/3`,
            "D:\\a.mtl": "newmtl a\nmap_Kd -clamp on wood.png",
            "D:\\wood.png": PNG,
        };
        const glb = (await converted(files, { "New format": "glb" })).bytes("D:\\a.glb");
        const mtl = (await converted({ "D:\\a.glb": glb }, { "New format": "obj" })).text("D:\\a.mtl");
        assert.equal(/^map_Kd.*$/m.exec(mtl)?.[0], line);
    }
});

test("a name that ends with a \\ doesn't join the next line of an OBJ to it", async () => {
    const glb = trianglesIn({ materials: [{ name: "C:\\" }], name: "ends with \\" });
    const glint = await converted({ "D:\\a.glb": glb }, { "New format": "obj" });
    assert.match(glint.text("D:\\a.obj"), /\no ends_with_\nusemtl C:_\nf 1/);
    assert.match(glint.text("D:\\a.mtl"), /\nnewmtl C:_\n/);
});

test("each picture gets a file of its own beside an OBJ, however alike their names are", async () => {
    const names = ["Wood", "wood", "wood-2", "wood"];
    const materials = names.map((_, index) => ({ pbrMetallicRoughness: { baseColorTexture: { index } } }));
    const files = { "D:\\a.glb": trianglesIn({ materials, pictures: names }), "D:\\a-wood.png": "mine" };
    const glint = await converted(files, { "New format": "obj" });
    const pictures = [...glint.text("D:\\a.mtl").matchAll(/^map_Kd (.*)$/gm)].map(([, name]) => `D:\\${name}`);
    assert.deepEqual(
        pictures.map((path) => glint.bytes(path).at(-1)),
        [0, 1, 2, 3],
    );
    assert.equal(glint.text("D:\\a-wood.png"), "mine");
});

test("a picture whose name is longer than Windows lets one be gets a shorter one", async () => {
    const materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
    const pictures = [`C:/${"a folder/".repeat(30)}wood.png`];
    const files = { "D:\\a.glb": trianglesIn({ materials, pictures }) };
    const glint = await converted(files, { "New format": "obj" });
    const [, name] = /^map_Kd (.*)$/m.exec(glint.text("D:\\a.mtl")) ?? [];
    assert.ok(name.length < 100 && glint.has(`D:\\${name}`), name);
});

test("a picture that lies beside a model already isn't written again", async () => {
    const box = { "D:\\b.obj": SQUARES, "D:\\b (2).obj": "", ...FILES };
    const ply = (await converted(box, { "New format": "ply" })).paths;
    assert.deepEqual(
        ply.filter((path) => path.endsWith(".png")),
        ["D:\\textures\\wood.png"],
    );
});

test("a PLY has a color for each point, and is as long as its head says", async () => {
    const bytes = (await converted(FILES, { "New format": "ply" })).bytes("D:\\a.ply");
    const head = textIn(bytes).split("end_header\n")[0];
    const [, points, faces] =
        /^ply\nformat binary_little_endian 1\.0\n[^]*?vertex (\d+)[^]*?face (\d+)/.exec(head) ?? [];
    // A point has three numbers and a color, and a triangle has a list of three.
    assert.equal(bytes.length, head.length + 11 + Number(points) * 16 + Number(faces) * 13);
});

/** What a triangle looks like: its color, or the picture on it. */
function lookOf({ materials, materialOf, corners }: Model, triangle: number): number[] | string {
    const { color, solid, picture } = materials[materialOf?.[triangle] ?? 0];
    if (picture) return "picture";
    const own = partsOf(corners.colors?.[triangle * 3] ?? 0);
    return own[3] > 0 ? own : [...color, solid].map((part) => Math.round(part * 255));
}

test("every format gives back the same places and looks, as far as it has room for them", async () => {
    const source = await read("a.obj", SQUARES, { "look.mtl": LOOK, "textures\\wood.png": PNG });
    const looks = [0, 2, 4].map((triangle) => lookOf(source, triangle));
    assert.deepEqual(looks, [[255, 0, 0, 255], [0, 0, 255, 128], "picture"]);
    const white = [255, 255, 255, 255];
    for (const [type, sides, expected] of [
        ["3mf", [1, 2, 3], looks],
        ["glb", [0.001, 0.003, 0.002], looks],
        ["ply", [1, 2, 3], [...looks.slice(0, 2), white]],
        ["stl", [1, 2, 3], undefined],
    ] as const) {
        const glint = await converted(FILES, { "New format": type });
        const model = await read(`a.${type}`, glint.bytes(`D:\\a.${type}`));
        assert.deepEqual([countIn(model), sidesIn(model)], [6, sides], type);
        const found = [0, 2, 4].map((triangle) => lookOf(model, triangle));
        if (expected) assert.deepEqual(found, expected, type);
    }
});
