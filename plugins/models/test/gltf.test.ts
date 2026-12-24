// Reads the shapes of glTF and GLB: trees of nodes, numbers of all kinds, bones, and what other programs leave out.

import assert from "node:assert/strict";
import { test } from "node:test";
import { box, glbOf, joined, partsOf, placesIn, read, sidesIn, viewsOf, volumeOf, workbench } from "./making.ts";

const [BYTES, SHORTS, USHORTS, UINTS, FLOATS] = [5120, 5122, 5123, 5125, 5126];

const BOX = new Float32Array(box([1, 2, 3]).flat(2));

/** A GLB with a box of 1 × 2 × 3, without numbers for its corners, and with these nodes. */
function boxAt(nodes: readonly object[], more: object = {}): Uint8Array<ArrayBuffer> {
    const { bufferViews, data } = viewsOf(BOX);
    const accessors = [{ bufferView: 0, componentType: FLOATS, count: 36, type: "VEC3" }];
    const meshes = [{ name: "Box", primitives: [{ attributes: { POSITION: 0 } }] }];
    return glbOf({ bufferViews, accessors, meshes, nodes, ...more }, data);
}

test("a node stands within those around it, whether it has a matrix or moves, turns and scales", async () => {
    const half = Math.SQRT1_2;
    const inside = { mesh: 0, translation: [1, 0, 0] };
    const parts = await read(
        "a.glb",
        boxAt([{ children: [1], translation: [0, 0, 5], rotation: [0, 0, half, half], scale: [2, 2, 2] }, inside]),
    );
    const matrix = await read(
        "a.glb",
        boxAt([{ children: [1], matrix: [0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 5, 1] }, inside]),
    );
    // The corner of the box goes to 1, then to 2, then up along y, and at last to 5 along z.
    for (const model of [parts, matrix]) {
        assert.deepEqual(sidesIn(model), [4, 2, 6]);
        assert.deepEqual(placesIn(model)[0], [0, 2, 5]);
        assert.equal(volumeOf(model), 48);
    }
});

test("a model that is seen in a mirror still faces outwards", async () => {
    assert.equal(volumeOf(await read("a.glb", boxAt([{ mesh: 0, scale: [-1, 1, 1] }]))), 6);
});

test("only what stands in the scene is shown, each node once", async () => {
    const nodes = [
        { mesh: 0, name: "One", children: [1] },
        { mesh: 0, translation: [9, 0, 0], children: [0] },
        { mesh: 0 },
    ];
    const { parts } = await read("a.glb", boxAt(nodes, { scene: 0, scenes: [{ nodes: [0] }] }));
    assert.deepEqual(
        parts.map(({ name }) => name),
        ["One", "Box"],
    );
    // Without a scene it is all that stands in nothing else.
    assert.equal((await read("a.glb", boxAt([{ mesh: 0 }, { mesh: 0 }]))).parts.length, 2);
});

test("numbers can be whole ones that stand for parts of one, and lie between others", async () => {
    // Three shorts for a place and what fills them up to four, then three bytes for something else and one more.
    const row = (x: number, y: number, z: number) =>
        joined(new Uint8Array(new Int16Array([x, y, z, 0]).buffer), new Uint8Array(4).fill(99));
    const { bufferViews, data } = viewsOf(joined(row(0, 0, 0), row(32767, 0, 0), row(0, -32768, 16384)));
    bufferViews[0].byteStride = 12;
    const json = {
        bufferViews,
        accessors: [{ bufferView: 0, componentType: SHORTS, normalized: true, count: 3, type: "VEC3" }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        nodes: [{ mesh: 0, scale: [10, 10, 10] }],
        extensionsRequired: ["KHR_mesh_quantization"],
    };
    assert.deepEqual(sidesIn(await read("a.glb", glbOf(json, data))), [10, 10, 5.0002]);
});

test("an accessor can say only what is different, with or without others before it", async () => {
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        new Uint8Array([2]),
        new Float32Array([0, 7, 0]),
        new Uint32Array([1, 2]),
        new Int8Array([5, 0, 0, 0, 6, 0]),
    );
    const sparse = (count: number, indices: object, values: number) => ({
        count,
        indices,
        values: { bufferView: values },
    });
    const accessors = [
        {
            bufferView: 0,
            componentType: FLOATS,
            count: 3,
            type: "VEC3",
            sparse: sparse(1, { bufferView: 1, componentType: 5121 }, 2),
        },
        { componentType: BYTES, count: 3, type: "VEC3", sparse: sparse(2, { bufferView: 3, componentType: UINTS }, 4) },
    ];
    const meshes = [{ primitives: [0, 1].map((POSITION) => ({ attributes: { POSITION } })) }];
    const model = await read("a.glb", glbOf({ bufferViews, accessors, meshes, nodes: [{ mesh: 0 }] }, data));
    assert.deepEqual(placesIn(model), [
        [0, 0, 0],
        [1, 0, 0],
        [0, 7, 0],
        [0, 0, 0],
        [5, 0, 0],
        [0, 6, 0],
    ]);
});

test("strips and fans become triangles that all face the same way", async () => {
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 2, 0]),
        new Uint8Array([0, 1, 3, 4]),
    );
    const accessors = [
        { bufferView: 0, componentType: FLOATS, count: 5, type: "VEC3" },
        { bufferView: 1, componentType: 5121, count: 4, type: "SCALAR" },
    ];
    const [strip, fan] = [
        { attributes: { POSITION: 0 }, mode: 5 },
        { attributes: { POSITION: 0 }, indices: 1, mode: 6 },
    ];
    for (const [primitive, areas] of [
        [strip, [0.5, 0.5, 0.5]],
        [fan, [0.5, 1]],
    ] as const) {
        const json = { bufferViews, accessors, meshes: [{ primitives: [primitive] }], nodes: [{ mesh: 0 }] };
        const places = placesIn(await read("a.glb", glbOf(json, data)));
        const areaAt = (_: number, number: number) => {
            const [[ax, ay], [bx, by], [cx, cy]] = places.slice(number * 3, number * 3 + 3);
            return ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
        };
        assert.deepEqual(Array.from({ length: places.length / 3 }, areaAt), areas);
    }
});

test("a file with nothing but points is a cloud of them, each where its node says", async () => {
    const { bufferViews, data } = viewsOf(
        new Float32Array([1, 0, 0, 0, 1, 0]),
        new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]),
    );
    const accessors = [
        { bufferView: 0, componentType: FLOATS, count: 2, type: "VEC3" },
        { bufferView: 1, componentType: BYTES + 1, normalized: true, count: 2, type: "VEC4" },
    ];
    const primitives = [{ attributes: { POSITION: 0, COLOR_0: 1 }, mode: 0 }];
    const nodes = [
        { mesh: 0, translation: [5, 0, 0] },
        { mesh: 0, scale: [2, 2, 2] },
    ];
    const model = await read("a.glb", glbOf({ bufferViews, accessors, meshes: [{ primitives }], nodes }, data));
    assert.deepEqual(placesIn(model), [
        [6, 0, 0],
        [5, 1, 0],
        [2, 0, 0],
        [0, 2, 0],
    ]);
    const { triangles, corners, about } = model;
    assert.deepEqual([triangles.length, about.unit, about.up], [0, 1000, "y"]);
    const [red, blue] = [
        [255, 0, 0, 255],
        [0, 0, 255, 255],
    ];
    assert.deepEqual([...(corners.colors ?? [])].map(partsOf), [red, blue, red, blue]);
});

test("the points of a cloud that say no color have that of their material", async () => {
    const { bufferViews, data } = viewsOf(new Float32Array([1, 0, 0, 0, 1, 0]));
    const accessors = [{ bufferView: 0, componentType: FLOATS, count: 2, type: "VEC3" }];
    const materials = [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }];
    const attributes = { POSITION: 0 };
    const primitives = [
        { attributes, mode: 0, material: 0 },
        { attributes, mode: 0 },
    ];
    const { corners } = await read(
        "a.glb",
        glbOf({ bufferViews, accessors, materials, meshes: [{ primitives }], nodes: [{ mesh: 0 }] }, data),
    );
    const [red, none] = [
        [255, 0, 0, 255],
        [0, 0, 0, 0],
    ];
    assert.deepEqual([...(corners.colors ?? [])].map(partsOf), [red, red, none, none]);
});

test("points and lines beside a surface aren't shown, and it says so", async () => {
    const { bufferViews, data } = viewsOf(BOX);
    const primitives = [1, 4].map((mode) => ({ attributes: { POSITION: 0 }, mode }));
    const accessors = [{ bufferView: 0, componentType: FLOATS, count: 36, type: "VEC3" }];
    const { about, triangles } = await read(
        "a.glb",
        glbOf({ bufferViews, accessors, meshes: [{ primitives }], nodes: [{ mesh: 0 }] }, data),
    );
    assert.deepEqual([triangles.length / 3, about.notes], [12, ["The points and lines in it aren't shown"]]);
});

test("the shape can lie beside the text, in a file with any name, and it is named when it is missing", async () => {
    const { bufferViews, data } = viewsOf(BOX);
    const json = {
        asset: { version: "2.0", generator: "Somebody's Exporter", extras: { title: "Fox", author: "Somebody" } },
        buffers: [{ uri: "my%20box%20100%25.bin", byteLength: data.length }],
        bufferViews,
        accessors: [{ bufferView: 0, componentType: FLOATS, count: 36, type: "VEC3" }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        nodes: [{ mesh: 0 }],
    };
    const text = JSON.stringify(json);
    const { about, triangles } = await read("a.gltf", text, { "my box 100%.bin": data });
    assert.deepEqual(
        [triangles.length / 3, about.madeWith, about.title, about.author],
        [12, "Somebody's Exporter", "Fox", "Somebody"],
    );
    await assert.rejects(read("a.gltf", text), { message: "“my box 100%.bin” is missing, which has the shape of it" });
});

test("a figure stands as its bones do", async () => {
    // Two bones: one stays, and the other goes up by 5. The last point hangs on both.
    const back = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -10, 0, 0, 1];
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 10, 0, 0, 10, 1, 0]),
        new Uint8Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]),
        new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]),
        new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, ...back]),
    );
    const json = {
        bufferViews,
        accessors: [
            { bufferView: 0, componentType: FLOATS, count: 3, type: "VEC3" },
            { bufferView: 1, componentType: 5121, count: 3, type: "VEC4" },
            { bufferView: 2, componentType: FLOATS, count: 3, type: "VEC4" },
            { bufferView: 3, componentType: FLOATS, count: 2, type: "MAT4" },
        ],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
        skins: [{ joints: [1, 2], inverseBindMatrices: 3 }],
        // A figure stands where its bones are, wherever its own node is.
        nodes: [{ mesh: 0, skin: 0, translation: [99, 99, 99] }, {}, { translation: [10, 5, 0] }],
    };
    assert.deepEqual(placesIn(await read("a.glb", glbOf(json, data))), [
        [0, 0, 0],
        [10, 5, 0],
        [10, 3.5, 0],
    ]);
});

/** A GLB with a triangle whose last corner one target moves up by 4, and another one to the right by 2. */
function triangleWithTargets(weights?: number[], ofNode?: number[]): Uint8Array<ArrayBuffer> {
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
        new Float32Array([0, 0, 0, 0, 0, 0, 0, 4, 0]),
        new Float32Array([0, 0, 0, 0, 0, 0, 2, 0, 0]),
    );
    const accessor = { componentType: FLOATS, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] };
    const accessors = bufferViews.map((_, bufferView) => ({ bufferView, ...accessor }));
    const primitives = [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 1 }, { POSITION: 2 }] }];
    return glbOf(
        { bufferViews, accessors, meshes: [{ primitives, weights }], nodes: [{ mesh: 0, weights: ofNode }] },
        data,
    );
}

test("a mesh is changed by its targets, as much as it says or as its node does", async () => {
    const corner = async (file: Uint8Array<ArrayBuffer>) => placesIn(await read("a.glb", file))[2];
    assert.deepEqual(await corner(triangleWithTargets()), [0, 1, 0]);
    assert.deepEqual(await corner(triangleWithTargets([0.5, 0])), [0, 3, 0]);
    assert.deepEqual(await corner(triangleWithTargets([0.5, 0], [0.25, 0.5])), [1, 2, 0]);
});

/** A GLB with a box of 1 × 2 × 3 that a node has twice: as it is, and turned, twice as large and moved. */
function boxInTwoPlaces(): Uint8Array<ArrayBuffer> {
    const { bufferViews, data } = viewsOf(
        BOX,
        new Float32Array([0, 0, 0, 10, 0, 0]),
        new Float32Array([0, 0, 0, 1, 0, 0, Math.SQRT1_2, Math.SQRT1_2]),
        new Float32Array([1, 1, 1, 2, 2, 2]),
    );
    const kinds = [
        { count: 36, type: "VEC3", min: [0, 0, 0], max: [1, 2, 3] },
        { count: 2, type: "VEC3" },
        { count: 2, type: "VEC4" },
        { count: 2, type: "VEC3" },
    ];
    const accessors = kinds.map((kind, bufferView) => ({ bufferView, componentType: FLOATS, ...kind }));
    const attributes = { TRANSLATION: 1, ROTATION: 2, SCALE: 3 };
    const nodes = [{ mesh: 0, translation: [0, 0, 5], extensions: { EXT_mesh_gpu_instancing: { attributes } } }];
    const meshes = [{ primitives: [{ attributes: { POSITION: 0 } }] }];
    return glbOf({ bufferViews, accessors, meshes, nodes }, data);
}

test("a mesh that its node has in many places is there as often", async () => {
    const model = await read("a.glb", boxInTwoPlaces());
    assert.deepEqual([model.parts.length, volumeOf(model)], [2, 6 + 48]);
    // The second one goes around a quarter: what was 2 along x now goes up along y, and 4 along y goes back from 10.
    assert.deepEqual(
        [placesIn(model)[0], placesIn(model)[36]],
        [
            [0, 0, 5],
            [10, 0, 5],
        ],
    );
    assert.deepEqual(sidesIn(model), [10, 2, 6]);
});

test("the columns of a glTF say how large it is with what its nodes do with their meshes", async () => {
    for (const [file, sides, triangles] of [
        [triangleWithTargets([0.5, 0]), "1 × 0 × 3 m", 1],
        [boxInTwoPlaces(), "10 × 6 × 2 m", 24],
    ] as const) {
        const glint = await workbench({ files: { "D:\\a.glb": file } });
        assert.deepEqual(await glint.columns("D:\\a.glb"), { Dimensions: sides, Triangles: triangles });
    }
});

test("primitives that share their points don't make them again", async () => {
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
        new Uint32Array([0, 1, 2, 0, 2, 3]),
    );
    const accessors = [
        { bufferView: 0, componentType: FLOATS, count: 4, type: "VEC3" },
        { bufferView: 1, componentType: UINTS, count: 3, type: "SCALAR" },
        { bufferView: 1, byteOffset: 12, componentType: UINTS, count: 3, type: "SCALAR" },
    ];
    const materials = ["One", "Two"].map((name) => ({ name }));
    const primitives = [0, 1].map((at) => ({ attributes: { POSITION: 0 }, indices: at + 1, material: at }));
    const model = await read(
        "a.glb",
        glbOf({ bufferViews, accessors, materials, meshes: [{ primitives }], nodes: [{ mesh: 0 }] }, data),
    );
    assert.deepEqual([model.points.length / 3, model.materials.length, [...(model.materialOf ?? [])]], [4, 2, [0, 1]]);
});

test("a large mesh can be stopped while its triangles are put together", async () => {
    const corners = Uint16Array.from({ length: 900_000 }, (_, at) => at % 36);
    const { bufferViews, data } = viewsOf(BOX, corners);
    const accessors = [
        { bufferView: 0, componentType: FLOATS, count: 36, type: "VEC3" },
        { bufferView: 1, componentType: USHORTS, count: corners.length, type: "SCALAR" },
    ];
    const meshes = [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }];
    const file = glbOf({ bufferViews, accessors, meshes, nodes: [{ mesh: 0 }] }, data);
    const glint = await workbench({ files: { "D:\\a.glb": file } });
    const page = glint.begin("Model", "D:\\a.glb");
    // The points come in the first half.
    page.stop(({ done = 0 }) => done > 0.5);
    await page.done;
    assert.deepEqual([page.blocks, glint.log], [[], []]);
});

test("a file that is packed says with what", async () => {
    for (const [name, packed] of [
        ["KHR_draco_mesh_compression", "Draco"],
        ["EXT_meshopt_compression", "Meshopt"],
    ]) {
        const file = boxAt([{ mesh: 0 }], { extensionsRequired: ["KHR_materials_unlit", name] });
        await assert.rejects(read("a.glb", file), { message: `It is packed with ${packed}, which can't be read here` });
    }
});

test("a broken file says what is wrong", async () => {
    const whole = boxAt([{ mesh: 0 }]);
    const fails = (name: string, data: string | Uint8Array<ArrayBuffer>, message: string) =>
        assert.rejects(read(name, data), { message });
    await fails("a.glb", whole.subarray(0, whole.length - 100), "It is cut off");
    await fails("a.glb", boxAt([{ mesh: 7 }]), "It is broken, as a part is missing that another one needs");
    await fails(
        "a.glb",
        joined(whole.subarray(0, 4), new Uint8Array([1]), whole.subarray(5)),
        "It is of an old version of glTF, which can't be read here",
    );
    await fails("a.glb", boxAt([]), "There is no 3D model in it");
    await fails("a.gltf", "{ not json", "It isn't a 3D model");
    await fails("a.gltf", "[1, 2]", "It isn't a 3D model");
    const buffers = [{ uri: "data:application/octet-stream;base64,*" }];
    await fails("a.glb", boxAt([{ mesh: 0 }], { buffers }), "It is broken and can't be read");
});
