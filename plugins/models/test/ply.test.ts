// Reads PLY, as texts and as bytes, with whatever scanners and modelers put into it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { normalIn } from "../model/normals.ts";
import { joined, partsOf, placesIn, read, sidesIn, workbench } from "./making.ts";

/** An element: its properties as they stand in the head, and its rows. A list stands in a row as a list. */
interface Element {
    readonly properties: readonly string[];
    readonly rows: readonly (readonly (number | readonly number[])[])[];
}

type Written = "ascii" | "binary_little_endian" | "binary_big_endian";

/** Writes a number of a kind at the beginning of some bytes, of which it needs the first `size`. */
const KINDS: Record<string, { size: number; write(view: DataView, value: number, isLittle: boolean): void }> = {
    uchar: { size: 1, write: (view, value) => view.setUint8(0, value) },
    int8: { size: 1, write: (view, value) => view.setInt8(0, value) },
    ushort: { size: 2, write: (view, value, isLittle) => view.setUint16(0, value, isLittle) },
    int: { size: 4, write: (view, value, isLittle) => view.setInt32(0, value, isLittle) },
    uint32: { size: 4, write: (view, value, isLittle) => view.setUint32(0, value, isLittle) },
    float: { size: 4, write: (view, value, isLittle) => view.setFloat32(0, value, isLittle) },
    double: { size: 8, write: (view, value, isLittle) => view.setFloat64(0, value, isLittle) },
};

function plyOf(elements: Record<string, Element>, written: Written = "ascii", comments: readonly string[] = []) {
    const head = Object.entries(elements).flatMap(([name, { properties, rows }]) => [
        `element ${name} ${rows.length}`,
        ...properties.map((property) => `property ${property}`),
    ]);
    const lines = ["ply", `format ${written} 1.0`, ...comments, ...head, "end_header\n"].join("\n");
    const rows = Object.values(elements).flatMap(({ properties, rows }) =>
        rows.map((row) =>
            written === "ascii" ? textOf(row) : bytesOf(row, properties, written === "binary_little_endian"),
        ),
    );
    return joined(new TextEncoder().encode(lines), ...rows);
}

const textOf = (row: Element["rows"][number]): Uint8Array =>
    new TextEncoder().encode(
        `${row.map((value) => (typeof value === "number" ? value : [value.length, ...value].join(" "))).join(" ")}\n`,
    );

function bytesOf(row: Element["rows"][number], properties: readonly string[], isLittle: boolean): Uint8Array {
    const numberOf = (kind: string, value: number) => {
        const bytes = new Uint8Array(KINDS[kind].size);
        KINDS[kind].write(new DataView(bytes.buffer), value, isLittle);
        return bytes;
    };
    const parts = row.flatMap((value, at) => {
        const [kind, length, entry] = properties[at].split(" ");
        if (typeof value === "number") return [numberOf(kind, value)];
        return [numberOf(length, value.length), ...value.map((one) => numberOf(entry, one))];
    });
    return joined(...parts);
}

const PLACE = ["float x", "float y", "float z"];
const FACE = ["list uchar int vertex_indices"];

/** A square and what stands behind the places of its points. */
const square = (more: readonly number[] = []) => [
    [0, 0, 0, ...more],
    [4, 0, 0, ...more],
    [4, 3, 0, ...more],
    [0, 3, 0, ...more],
];

const SQUARE: Record<string, Element> = {
    vertex: { properties: PLACE, rows: square() },
    face: { properties: FACE, rows: [[[0, 1, 2, 3]]] },
};

test("a point that no face has is no part of the model, for the columns too", async () => {
    const vertex = { properties: PLACE, rows: [...square(), [900, 900, 900]] };
    const triangles = [[[0, 1, 2]], [[0, 2, 3]]];
    const mesh = plyOf({ vertex, face: { properties: FACE, rows: triangles } }, "binary_little_endian");
    assert.deepEqual(sidesIn(await read("a.ply", mesh)), [4, 3, 0]);
    const cloud = plyOf({ vertex }, "binary_little_endian");
    const glint = await workbench({ files: { "D:\\mesh.ply": mesh, "D:\\cloud.ply": cloud } });
    assert.equal((await glint.columns("D:\\mesh.ply"))["Dimensions"], "4 × 3 × 0 mm");
    assert.equal((await glint.columns("D:\\cloud.ply"))["Dimensions"], "900 × 900 × 900 mm");
});

test("elements and numbers that nobody asked for are passed over, in every way of writing", async () => {
    const elements = {
        camera: {
            properties: ["double view", "list ushort float lens"],
            rows: [
                [0.5, [1, 2, 3]],
                [0.25, []],
            ],
        },
        vertex: {
            properties: ["int8 flags", "double x", "float quality", "double y", "float z", "list uchar uchar tags"],
            rows: square().map(([x, y, z]) => [-1, x, 0.5, y, z, [7, 8]]),
        },
        edge: { properties: ["int vertex1", "int vertex2"], rows: [[0, 1]] },
        face: {
            properties: ["uchar flags", "list uint32 ushort vertex_index", "int group"],
            rows: [[1, [0, 1, 2, 3], 9]],
        },
    };
    for (const written of ["ascii", "binary_little_endian", "binary_big_endian"] as const) {
        const model = await read("a.ply", plyOf(elements, written));
        assert.deepEqual([model.triangles.length / 3, sidesIn(model)], [2, [4, 3, 0]], written);
    }
});

test("a file is the same however its bytes come from the disk", async () => {
    for (const written of ["ascii", "binary_big_endian"] as const) {
        const file = plyOf(SQUARE, written);
        const whole = await read("a.ply", file);
        for (const partSize of [1, 11]) assert.deepEqual(await read("a.ply", file, {}, { partSize }), whole, written);
    }
});

test("a text can have the line ends of any system", async () => {
    const text = new TextDecoder().decode(plyOf(SQUARE));
    for (const end of ["\n", "\r\n", "\r"]) {
        assert.deepEqual(sidesIn(await read("a.ply", text.replaceAll("\n", end))), [4, 3, 0]);
    }
});

test("a face can have hundreds of corners", async () => {
    const around = Array.from({ length: 300 }, (_, at) => [
        Math.cos((at / 150) * Math.PI),
        Math.sin((at / 150) * Math.PI),
        0,
    ]);
    const elements = {
        vertex: { properties: PLACE, rows: around },
        face: { properties: ["list int int vertex_indices"], rows: [[around.map((_, at) => at)]] },
    };
    assert.equal((await read("round.ply", plyOf(elements, "binary_little_endian"))).triangles.length / 3, 298);
});

test("points and faces have colors, and can let something through", async () => {
    const colors = ["uchar red", "uchar green", "uchar blue", "uchar alpha"];
    const points = {
        vertex: { properties: [...PLACE, ...colors], rows: square([10, 20, 30, 128]) },
        face: SQUARE.face,
    };
    const ofPoints = await read("a.ply", plyOf(points, "binary_big_endian"));
    assert.deepEqual(partsOf(ofPoints.corners.colors?.[5] ?? 0), [10, 20, 30, 128]);
    const faces = {
        vertex: SQUARE.vertex,
        face: {
            properties: [...FACE, ...colors.slice(0, 3)],
            rows: [
                [[0, 1, 2], 255, 0, 0],
                [[0, 2, 3], 0, 0, 255],
            ],
        },
    };
    const ofFaces = await read("a.ply", plyOf(faces));
    assert.deepEqual(
        [0, 3].map((at) => partsOf(ofFaces.corners.colors?.[at] ?? 0)),
        [
            [255, 0, 0, 255],
            [0, 0, 255, 255],
        ],
    );
    // Without red it is no color.
    const half = {
        vertex: { properties: [...PLACE, "uchar green", "uchar blue"], rows: square([1, 2]) },
        face: SQUARE.face,
    };
    assert.equal((await read("a.ply", plyOf(half))).corners.colors, undefined);
});

test("strips of triangles all face the same way, and a -1 ends one", async () => {
    const elements = {
        vertex: {
            properties: PLACE,
            rows: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 0, 0],
                [1, 1, 0],
                [2, 0, 0],
            ],
        },
        tristrips: { properties: ["list int int vertex_indices"], rows: [[[0, 2, 1, 3, -1, 2, 4, 3]]] },
    };
    const places = placesIn(await read("strips.ply", plyOf(elements, "binary_little_endian")));
    assert.equal(places.length, 9);
    for (let at = 0; at < 9; at += 3) {
        const [[ax, ay], [bx, by], [cx, cy]] = places.slice(at, at + 3);
        assert.ok((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0, `triangle ${at / 3}`);
    }
});

test("a file without faces is a cloud of points, with their colors and the ways they face", async () => {
    const properties = [...PLACE, "float nx", "float ny", "float nz", "float red", "float green", "float blue"];
    const rows = [
        [0, 0, 0, 0, 0, 1, 1, 0, 0],
        [Number.NaN, 0, 0, 0, 0, 1, 1, 0, 0],
        [2, 5, 7, 0, 3, 0, 0, 1, 0.5],
    ];
    const model = await read("scan.ply", plyOf({ vertex: { properties, rows } }, "binary_little_endian"));
    // A scanner leaves holes in its rows where it has seen nothing.
    assert.deepEqual(
        [model.triangles.length, placesIn(model)],
        [
            0,
            [
                [0, 0, 0],
                [2, 5, 7],
            ],
        ],
    );
    assert.deepEqual(partsOf(model.corners.colors?.[1] ?? 0), [0, 255, 128, 255]);
    assert.deepEqual(normalIn(model.corners.normals?.[1] ?? 0).map(Math.round), [0, 1, 0]);
});

test("the points of a Gaussian splat have the color that is seen from all sides", async () => {
    const properties = [...PLACE, "float f_dc_0", "float f_dc_1", "float f_dc_2", "float opacity"];
    const rows = [
        [0, 0, 0, 1.7724, -1.7725, 0, 0],
        [1, 1, 1, 0, 0, 0, 20],
    ];
    const { corners } = await read("splat.ply", plyOf({ vertex: { properties, rows } }, "binary_little_endian"));
    assert.deepEqual([...(corners.colors ?? [])].map(partsOf), [
        [255, 0, 128, 128],
        [128, 128, 128, 255],
    ]);
});

test("a comment names the picture that lies on it, and the program that made it", async () => {
    const picture = new Uint8Array([1, 2, 3]);
    const corners = [0, 0, 1, 0, 1, 1, 0, 1];
    const elements = {
        vertex: SQUARE.vertex,
        face: { properties: [...FACE, "list uchar float texcoord"], rows: [[[0, 1, 2, 3], corners]] },
    };
    const comments = ["comment VCGLIB generated", "comment TextureFile my skin.png"];
    const model = await read("a.ply", plyOf(elements, "ascii", comments), { "my skin.png": picture });
    assert.deepEqual([model.materials[0].picture?.bytes, model.about.madeWith], [picture, "VCGLIB"]);
    assert.deepEqual([...(model.corners.uvs ?? [])].slice(0, 6), [0, 1, 1, 1, 1, 0]);
    const missing = await read("a.ply", plyOf(elements, "ascii", comments));
    assert.deepEqual(missing.about.notes, ["The picture “my skin.png” isn't there"]);
});

test("where a picture lies, the colors of points and faces don't count, as a scan has them in both", async () => {
    const colors = ["uchar red", "uchar green", "uchar blue"];
    const places = {
        properties: [...FACE, "list uchar float texcoord"],
        rows: [
            [
                [0, 1, 2],
                [0, 0, 1, 0, 1, 1],
            ],
        ],
    };
    const colored = { properties: [...places.properties, ...colors], rows: [[...places.rows[0], 90, 60, 30]] };
    const onPoints = { properties: [...PLACE, "float s", "float t", ...colors], rows: square([0, 1, 90, 60, 30]) };
    for (const [vertex, face, isCovered] of [
        [{ properties: [...PLACE, ...colors], rows: square([90, 60, 30]) }, places, true],
        [SQUARE.vertex, colored, true],
        [onPoints, SQUARE.face, true],
        // Nothing says where on the picture this one is.
        [{ properties: [...PLACE, ...colors], rows: square([90, 60, 30]) }, SQUARE.face, false],
    ] as const) {
        const ply = plyOf({ vertex, face }, "ascii", ["comment TextureFile skin.jpg"]);
        const { corners } = await read("a.ply", ply, { "skin.jpg": new Uint8Array(1) });
        assert.deepEqual(partsOf(corners.colors?.[2] ?? 0), isCovered ? [0, 0, 0, 0] : [90, 60, 30, 255]);
        const alone = await read("a.ply", ply);
        assert.deepEqual(partsOf(alone.corners.colors?.[2] ?? 0), [90, 60, 30, 255]);
    }
});

test("a picture can have a name in any language", async () => {
    const picture = new Uint8Array([1, 2, 3]);
    const model = await read("a.ply", plyOf(SQUARE, "ascii", ["comment TextureFile Größe 木.png"]), {
        "Größe 木.png": picture,
    });
    assert.deepEqual(model.materials[0].picture?.bytes, picture);
});

test("a face lies on the picture that its number names", async () => {
    const uvs = [0, 0, 1, 0, 1, 1];
    const faces = {
        properties: [...FACE, "list uchar float texcoord", "int texnumber"],
        rows: [
            [[0, 1, 2], uvs, 0],
            [[0, 2, 3], uvs, 1],
            [[0, 1, 3], uvs, 0],
        ],
    };
    const comments = ["comment TextureFile a.png", "comment TextureFile b.png"];
    const pictures = { "a.png": new Uint8Array([1]), "b.png": new Uint8Array([2]) };
    const file = plyOf({ vertex: SQUARE.vertex, face: faces }, "binary_little_endian", comments);
    const { materials, materialOf } = await read("a.ply", file, pictures);
    const seen = [0, 1, 2].map((triangle) => materials[materialOf?.[triangle] ?? 0].picture?.bytes[0]);
    assert.deepEqual(seen, [1, 2, 1]);
});

test("a file that ends too early shows what it has, and says that something is missing", async () => {
    const faces = Array.from({ length: 50 }, () => [[0, 1, 2]]);
    const file = plyOf({ ...SQUARE, face: { properties: FACE, rows: faces } }, "binary_little_endian");
    const { triangles, about } = await read("a.ply", file.subarray(0, file.length - 10 * 13 - 4));
    assert.deepEqual([triangles.length / 3, about.notes], [39, ["The file ends too early, so something is missing"]]);
});

test("a face with a corner that isn't there is left out and counted", async () => {
    const faces = [[[0, 1, 2]], [[0, 1, 77]], [[0, 1]], [[-1, 0, 1]]];
    const { triangles, about } = await read("a.ply", plyOf({ ...SQUARE, face: { properties: FACE, rows: faces } }));
    assert.deepEqual([triangles.length / 3, about.broken], [1, 3]);
});

test("a file that is no PLY, or of a kind that nobody knows, says so", async () => {
    const text = new TextDecoder().decode(plyOf(SQUARE));
    const says = (message: string) => ({ message });
    await assert.rejects(read("a.ply", "Hello"), says("It isn't a 3D model"));
    await assert.rejects(
        read("a.ply", text.replace("ascii", "zipped")),
        says("Its numbers are written in a way that nobody knows: “zipped”"),
    );
    await assert.rejects(
        read("a.ply", text.replace("float x", "half x")),
        says("Its numbers are written in a way that nobody knows: “half”"),
    );
    await assert.rejects(read("a.ply", text.replace("float x", "")), says("It is broken and can't be read"));
    await assert.rejects(read("a.ply", "ply\nformat ascii 1.0\nend_header\n"), says("There is no 3D model in it"));
    const none = { vertex: { properties: PLACE, rows: [] } };
    await assert.rejects(read("a.ply", plyOf(none)), says("There is no 3D model in it"));
    const strips = { vertex: SQUARE.vertex, tristrips: { properties: [], rows: [[]] } };
    await assert.rejects(read("a.ply", plyOf(strips)), says("There is no 3D model in it"));
});

test("a head that promises more than there can be takes no memory for it", async () => {
    const text = "ply\nformat binary_little_endian 1.0\nelement vertex 4000000000\nproperty float x\nend_header\n";
    await assert.rejects(read("a.ply", text), { message: "There is no 3D model in it" });
});
