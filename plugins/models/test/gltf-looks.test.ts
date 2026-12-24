// Reads the looks of glTF and GLB: materials, the colors of points, and pictures with the places on them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { glbOf, partsOf, read, rounded, viewsOf } from "./making.ts";

const [USHORTS, FLOATS] = [5123, 5126];

/** A square whose points have more than their place, with a material that is `looks`. */
function squareWith(attributes: Record<string, { type: string; values: readonly number[] }>, looks: object) {
    const names = Object.keys(attributes);
    const { bufferViews, data } = viewsOf(
        new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
        new Uint16Array([0, 1, 2, 0, 2, 3]),
        ...names.map((name) => new Float32Array(attributes[name].values)),
    );
    const accessors = [
        { bufferView: 0, componentType: FLOATS, count: 4, type: "VEC3" },
        { bufferView: 1, componentType: USHORTS, count: 6, type: "SCALAR" },
        ...names.map((name, at) => ({
            bufferView: at + 2,
            componentType: FLOATS,
            count: 4,
            type: attributes[name].type,
        })),
    ];
    const places = Object.fromEntries([["POSITION", 0], ...names.map((name, at) => [name, at + 2])]);
    const meshes = [{ primitives: [{ attributes: places, indices: 1, material: 0 }] }];
    return glbOf({ bufferViews, accessors, meshes, nodes: [{ mesh: 0 }], ...looks }, data);
}

const UVS = { type: "VEC2", values: [0, 0, 1, 0, 1, 1, 0, 1] };

test("a material is as solid, as rough and as much of a metal as it says", async () => {
    const materials = async (material: object) =>
        (await read("a.glb", squareWith({}, { materials: [material] }))).materials[0];
    const pbrMetallicRoughness = { baseColorFactor: [1, 0.2140411, 0, 0.5], roughnessFactor: 0.25, metallicFactor: 0 };
    const clear = await materials({ name: "Clear", alphaMode: "BLEND", pbrMetallicRoughness });
    // Colors stand there as brightnesses: 0.214 is what a screen shows for a half.
    assert.deepEqual([clear.name, clear.solid, clear.rough, clear.metal], ["Clear", 0.5, 0.25, 0]);
    assert.deepEqual(clear.color.map(rounded), [1, 0.5, 0]);
    assert.equal((await materials({ pbrMetallicRoughness })).solid, 1);
    assert.equal((await materials({ alphaMode: "MASK", alphaCutoff: 0.3 })).cut, 0.3);
    assert.deepEqual([(await materials({})).metal, (await materials({})).rough], [1, 1]);
    assert.equal((await materials({ extensions: { KHR_materials_unlit: {} } })).isLit, true);
    const old = await materials({
        extensions: { KHR_materials_pbrSpecularGlossiness: { diffuseFactor: [0, 0, 1, 1] } },
    });
    assert.deepEqual([old.color.map(rounded), old.metal], [[0, 0, 1], 0]);
});

test("the colors of points go together with that of their material", async () => {
    const colors = { COLOR_0: { type: "VEC4", values: new Array(4).fill([1, 0.5, 1, 0.5]).flat() } };
    const materials = [{ alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [1, 0.08, 0, 0.5] } }];
    const model = await read("a.glb", squareWith(colors, { materials }));
    // Half of a brightness of 0.08 is 0.04, and a screen shows that as 56 of 255.
    assert.deepEqual(partsOf(model.corners.colors?.[0] ?? 0), [255, 56, 0, 64]);
});

test("nothing is seen through a material that isn't clear, whatever the colors of its points say", async () => {
    const colors = { COLOR_0: { type: "VEC4", values: new Array(4).fill([1, 0, 0, 0.25]).flat() } };
    for (const alphaMode of [undefined, "OPAQUE", "MASK"]) {
        const model = await read("a.glb", squareWith(colors, { materials: [{ alphaMode }] }));
        assert.deepEqual(partsOf(model.corners.colors?.[0] ?? 0), [255, 0, 0, 255]);
    }
});

test("a picture is read from the file, from its text, and from beside it", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const looks = (image: object) => ({
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 1 } } }],
        textures: [{ source: 0, sampler: 0 }],
        samplers: [{ wrapS: 33071, wrapT: 33648 }],
        images: [image],
    });
    const uvs = { TEXCOORD_0: { ...UVS, values: new Array(8).fill(9) }, TEXCOORD_1: UVS };
    // The two views in front of it are those of the points and the corners.
    const inside = squareWith(uvs, looks({ bufferView: 1 }));
    assert.deepEqual(
        (await read("a.glb", inside)).materials[0].picture?.bytes,
        new Uint8Array([0, 0, 1, 0, 2, 0, 0, 0, 2, 0, 3, 0]),
    );
    const texts = ["data:image/png;base64,AQIDBA==", "my%20wood.png"];
    for (const uri of texts) {
        const { materials, corners } = await read("a.glb", squareWith(uvs, looks({ uri })), { "my wood.png": bytes });
        assert.deepEqual(materials[0].picture?.bytes, bytes);
        assert.deepEqual(materials[0].picture?.beyond, ["edge", "mirrored"]);
        assert.deepEqual([...(corners.uvs ?? [])].slice(0, 6), [0, 0, 1, 0, 1, 1]);
    }
    assert.deepEqual((await read("a.glb", squareWith(uvs, looks({ uri: "gone.png" })))).about.notes, [
        "The picture “gone.png” isn't there",
    ]);
});

test("a picture can be scaled, turned against the clock and moved, in this order", async () => {
    const KHR_texture_transform = { offset: [0.5, 0.25], rotation: Math.PI / 2, scale: [2, 3] };
    const looks = {
        materials: [
            { pbrMetallicRoughness: { baseColorTexture: { index: 0, extensions: { KHR_texture_transform } } } },
        ],
        textures: [{ source: 0 }],
        images: [{ uri: "data:image/png;base64,AQ==" }],
    };
    const { corners } = await read("a.glb", squareWith({ TEXCOORD_0: UVS }, looks));
    // What is across by 1 goes up by 2, and what is down by 1 goes across by 3.
    assert.deepEqual([...(corners.uvs ?? [])].slice(0, 6).map(rounded), [0.5, 0.25, 0.5, -1.75, 3.5, -1.75]);
});

test("a picture of a kind that nobody can read here is left out, and it says so", async () => {
    const looks = {
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        textures: [{ extensions: { KHR_texture_basisu: { source: 0 } } }],
        images: [{ uri: "wood.ktx2" }],
    };
    const { about, materials } = await read("a.glb", squareWith({ TEXCOORD_0: UVS }, looks));
    assert.deepEqual(about.notes, ["Its pictures are packed as KTX2, which can't be shown here"]);
    assert.equal(materials[0].picture, undefined);
});
