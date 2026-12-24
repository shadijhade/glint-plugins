// Reads 3MF: a package with models in it, what they are made of, and what slicers keep beside them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Model } from "../model/model.ts";
import { paintedWith } from "../read/threemf-slicers.ts";
import { joined, partsOf, placesIn, read, rounded, sidesIn, volumeOf } from "./making.ts";

type Files = Record<string, string | Uint8Array>;

/** Numbers as bytes, the lowest first: two for each of the first list, and so on. */
const two = (...all: number[]) => new Uint8Array(new Uint16Array(all).buffer);
const four = (...all: number[]) => new Uint8Array(new Uint32Array(all).buffer);
const eight = (...all: number[]) => new Uint8Array(new BigUint64Array(all.map(BigInt)).buffer);

/** A ZIP whose files aren't packed. `method` is what it says of how they are. */
function zipped(files: Files, method = 0): Uint8Array<ArrayBuffer> {
    let bytes = new Uint8Array(0);
    let list = new Uint8Array(0);
    for (const [name, file] of Object.entries(files)) {
        const [title, data] = [name, file].map((one) =>
            typeof one === "string" ? new TextEncoder().encode(one) : one,
        );
        // No options, how it is packed, no time and no date.
        const about = joined(two(0, method, 0, 0), four(0, data.length, data.length), two(title.length, 0));
        list = joined(list, four(0x02014b50), two(20, 20), about, two(0, 0, 0), four(0, bytes.length), title);
        bytes = joined(bytes, four(0x04034b50), two(20), about, title, data);
    }
    const count = Object.keys(files).length;
    return joined(bytes, list, four(0x06054b50), two(0, 0, count, count), four(list.length, bytes.length), two(0));
}

const HEAD = `<?xml version="1.0"?>\n<!-- <object id="9"> isn't one -->\n`;

/** A package with one model, which has these resources and these things on the plate. */
const packageOf = (
    resources: string,
    items: string,
    { unit = "millimeter", ...files }: Files & { unit?: string } = {},
) =>
    zipped({
        "3D/3dmodel.model": `${HEAD}<model unit="${unit}"><resources>${resources}</resources><build>${items}</build></model>`,
        ...files,
    });

/** A corner of a box with sides of 1: four triangles that are closed and face outwards. `more` is what each has too. */
const corner = (more: readonly string[] = []): string => {
    const points = ["0 0 0", "1 0 0", "0 1 0", "0 0 1"].map((point) => {
        const [x, y, z] = point.split(" ");
        return `<vertex x="${x}" y="${y}" z="${z}"/>`;
    });
    const triangles = ["0 2 1", "0 1 3", "0 3 2", "1 2 3"].map((triangle, number) => {
        const [a, b, c] = triangle.split(" ");
        return `<triangle v1="${a}" v2='${b}' v3 = "${c}" ${more[number] ?? ""}/>`;
    });
    return `<mesh><vertices>${points.join("")}</vertices><triangles>${triangles.join("\n")}</triangles></mesh>`;
};

const colorsAt = ({ corners }: Model, ...at: number[]) => at.map((one) => partsOf(corners.colors?.[one] ?? 0));

test("objects stand where their transforms say, one within the other, and in a mirror they still face outwards", async () => {
    const resources = `<object id="1" name="Corner">${corner()}</object>
        <object id="2"><components>
            <component objectid="1" transform="2 0 0 0 2 0 0 0 2 0 0 0"/>
            <component objectid="1" transform="-1 0 0 0 1 0 0 0 1 10 0 0"/>
        </components></object>`;
    const model = await read(
        "a.3mf",
        packageOf(resources, `<item objectid="2" transform="0 1 0 -1 0 0 0 0 1 100 0 0"/>`),
    );
    assert.deepEqual([model.triangles.length / 3, model.parts.map(({ name }) => name)], [8, ["Corner", "Corner"]]);
    assert.equal(volumeOf(model), rounded(9 / 6));
    // Along x it goes along y now, and from the hundredth on.
    assert.deepEqual(placesIn(model).slice(0, 3), [
        [100, 0, 0],
        [98, 0, 0],
        [100, 2, 0],
    ]);
    assert.deepEqual(sidesIn(model), [2, 10, 2]);
});

test("the unit is known by its name", async () => {
    for (const [unit, millimeters] of [
        ["micron", 0.001],
        ["millimeter", 1],
        ["centimeter", 10],
        ["foot", 304.8],
        ["meter", 1000],
    ] as const) {
        const file = packageOf(`<object id="1">${corner()}</object>`, `<item objectid="1"/>`, { unit });
        assert.equal((await read("a.3mf", file)).about.unit, millimeters);
    }
});

test("a triangle has the material of its object, or one of its own", async () => {
    const resources = `<basematerials id="5"><base name="Oak &amp; pine" displaycolor="#FF8000"/><base name="Gla&#223;" displaycolor="#0000FF40"/></basematerials>
        <object id="1" pid="5" pindex="0">${corner(["", `pid="5" p1="1"`])}</object>`;
    const { materials, materialOf } = await read("a.3mf", packageOf(resources, `<item objectid="1"/>`));
    assert.deepEqual(
        materials.map(({ name, solid }) => [name, Math.round(solid * 255)]),
        [
            ["Oak & pine", 255],
            ["Glaß", 64],
        ],
    );
    assert.deepEqual([...(materialOf ?? [])], [0, 1, 0, 0]);
});

test("each corner can have a color of its own, or a mixture of materials", async () => {
    const resources = `<m:colorgroup id="5"><m:color color="#FF0000"/><m:color color="#00FF0080"/><m:color color="none"/></m:colorgroup>
        <basematerials id="6"><base name="Red" displaycolor="#FF0000"/><base name="Blue" displaycolor="#0000FF"/></basematerials>
        <m:compositematerials id="7" matid="6" matindices="0 1"><m:composite values="0.5 0.5"/><m:composite values="0 1"/></m:compositematerials>
        <object id="1" pid="5" pindex="0">${corner(["", `p1="0" p2="1" p3="2"`, `pid="7" p1="0"`, `pid="7" p1="1"`])}</object>`;
    const model = await read("a.3mf", packageOf(resources, `<item objectid="1"/>`));
    const [red, green, plain] = [
        [255, 0, 0, 255],
        [0, 255, 0, 128],
        [173, 194, 222, 255],
    ];
    assert.deepEqual(colorsAt(model, 0, 1, 3, 4, 5), [red, red, red, green, plain]);
    assert.deepEqual(colorsAt(model, 6, 9), [
        [128, 0, 128, 255],
        [0, 0, 255, 255],
    ]);
});

test("a picture lies on the triangles, and looks that lie on each other show the uppermost", async () => {
    const picture = new Uint8Array([1, 2, 3]);
    const resources = `<m:texture2d id="3" path="/3D/Textures/wood.png" contenttype="image/png" tilestyleu="mirror" tilestylev="clamp"/>
        <m:texture2dgroup id="5" texid="3"><m:tex2coord u="0" v="0"/><m:tex2coord u="1" v="0"/><m:tex2coord u="0" v="1"/></m:texture2dgroup>
        <m:colorgroup id="6"><m:color color="#FF0000"/></m:colorgroup>
        <m:multiproperties id="7" pids="6 5"><m:multi pindices="0 2"/></m:multiproperties>
        <object id="1" pid="5" pindex="0">${corner([`p1="0" p2="1" p3="2"`, `pid="7" p1="0"`])}</object>`;
    const file = packageOf(resources, `<item objectid="1"/>`, { "3D/Textures/Wood.png": picture });
    const { materials, corners } = await read("a.3mf", file);
    assert.deepEqual(
        [materials.length, materials[0].picture],
        [1, { name: "Wood.png", bytes: picture, beyond: ["mirrored", "edge"] }],
    );
    // In the file a picture begins at its lower edge.
    assert.deepEqual([...(corners.uvs ?? [])].slice(0, 8), [0, 1, 1, 1, 0, 0, 0, 0]);
});

test("objects can lie in other models of the package, as those of Bambu Studio do", async () => {
    const inside = `<model unit="millimeter"><resources><object id="1">${corner()}</object><object id="2">${corner()}</object></resources></model>`;
    const resources = `<object id="8" p:UUID="0"><components>
            <component p:path="/3D/Objects/a_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 5 0 0"/>
            <component p:path="/3D/Objects/a_1.model" objectid="2"/>
        </components></object>`;
    const settings = `<config><object id="8"><metadata key="name" value="a.stl"/><metadata key="extruder" value="2"/>
        <part id="1" subtype="normal_part"><metadata key="name" value="Body &lt;1&gt;"/><metadata key="extruder" value="0"/></part>
        <part id="2" subtype="modifier_part"><metadata key="name" value="Denser here"/></part></object></config>`;
    const file = packageOf(resources, `<item objectid="8"/>`, {
        "3D/Objects/a_1.model": inside,
        "Metadata/model_settings.config": settings,
        "Metadata/project_settings.config": `{ "filament_colour": [ "#FF8000", "#3366CC" ], "layer_height": "0.2" }`,
    });
    const model = await read("a.3mf", file);
    assert.deepEqual(model.parts, [{ name: "Body <1>", from: 0, to: 4 }]);
    assert.deepEqual(
        model.materials.map(({ name, color }) => [name, color]),
        [["Filament 2", [0.2, 0.4, 0.8]]],
    );
    assert.deepEqual(placesIn(model)[0], [5, 0, 0]);
});

test("the parts of PrusaSlicer are triangles from one number to another, and some aren't printed", async () => {
    const settings = `<config><object id="1" instances_count="1"><metadata type="object" key="extruder" value="1"/>
        <volume firstid="0" lastid="1"><metadata type="volume" key="name" value="Body"/><metadata type="volume" key="volume_type" value="ModelPart"/></volume>
        <volume firstid="2" lastid="2"><metadata type="volume" key="name" value="Support"/><metadata type="volume" key="volume_type" value="SupportEnforcer"/></volume>
        <volume firstid="3" lastid="3"><metadata type="volume" key="name" value="Lid"/><metadata type="volume" key="volume_type" value="ModelPart"/><metadata type="volume" key="extruder" value="2"/></volume>
        </object></config>`;
    const file = packageOf(
        `<object id="1">${corner([`slic3rpe:mmu_segmentation="8"`])}</object>`,
        `<item objectid="1"/>`,
        {
            "Metadata/Slic3r_PE_model.config": settings,
            "Metadata/Slic3r_PE.config": "; extruder_colour = #112233\n; filament_colour = #FF0000;#0000FF\n",
        },
    );
    const { parts, materials, materialOf } = await read("a.3mf", file);
    assert.deepEqual(
        parts.map(({ name, from, to }) => [name, from, to]),
        [
            ["Body", 0, 2],
            ["Lid", 2, 3],
        ],
    );
    const names = [...(materialOf ?? [])].map((material) => materials[material].name);
    // The first triangle is painted with the second filament.
    assert.deepEqual(names, ["Filament 2", "Filament 1", "Filament 2"]);
});

test("a painted triangle has the filament that covers most of it", () => {
    assert.equal(paintedWith("4"), 1);
    assert.equal(paintedWith("8"), 2);
    // More than two filaments have a second digit.
    assert.equal(paintedWith("0C"), 3);
    assert.equal(paintedWith("5C"), 8);
    // Cut into four: three of the first, and one of the second.
    assert.equal(paintedWith("44483"), 1);
    assert.equal(paintedWith("88843"), 2);
});

test("a model that puts nothing on the plate shows what is in nothing else", async () => {
    const resources = `<object id="1" name="Inner">${corner()}</object>
        <object id="2" name="Outer"><components><component objectid="1"/></components></object>`;
    assert.equal((await read("a.3mf", packageOf(resources, ""))).parts.length, 1);
});

/** An object that has only others in it, each as often as it is named. */
const groupOf = (id: number, ...others: readonly number[]): string => {
    const components = others.map((other) => `<component objectid="${other}"/>`);
    return `<object id="${id}"><components>${components.join("")}</components></object>`;
};

test("an object can't be in itself", async () => {
    const resources = `<object id="1">${corner()}</object>${groupOf(2, 1, 3, 3)}${groupOf(3, 2, 2, 1)}`;
    const model = await read("a.3mf", packageOf(resources, `<item objectid="2"/>`));
    assert.equal(model.parts.length, 3);
});

test("an object can be in others that are in others, thousands of levels deep", async () => {
    const groups = Array.from({ length: 20_000 }, (_, number) => groupOf(number + 2, number + 1));
    const resources = `<object id="1">${corner()}</object>${groups.join("")}`;
    const model = await read("a.3mf", packageOf(resources, `<item objectid="20001"/>`));
    assert.deepEqual([model.parts.length, model.triangles.length / 3], [1, 4]);
});

test("a few lines that ask for billions of objects are refused", async () => {
    const groups = Array.from({ length: 40 }, (_, number) => groupOf(number + 2, number + 1, number + 1));
    const resources = `<object id="1"></object>${groups.join("")}`;
    const message = "It is too large for the memory that a plugin has";
    await assert.rejects(read("a.3mf", packageOf(resources, `<item objectid="41"/>`)), { message });
});

test("a model is the same however its bytes come from the disk", async () => {
    const file = packageOf(`<object id="1">${corner()}</object>`, `<item objectid="1"/>`);
    const whole = await read("a.3mf", file);
    for (const partSize of [1, 13]) assert.deepEqual(await read("a.3mf", file, {}, { partSize }), whole);
});

test("a ZIP can say its numbers with 64 bits, as some programs always do", async () => {
    const file = packageOf(`<object id="1">${corner()}</object>`, `<item objectid="1"/>`);
    const at = new DataView(file.buffer, file.length - 22).getUint32(16, true);
    const size = new DataView(file.buffer, at).getUint32(20, true);
    // Where the numbers have no room, there are only ones. They stand behind the name then.
    const entry = file
        .slice(at, file.length - 22)
        .fill(0xff, 20, 28)
        .fill(0xff, 42, 46);
    entry[30] = 28;
    const list = joined(entry, two(1, 24), eight(size, size, 0));
    const end = joined(four(0x06064b50), eight(44), two(45, 45), four(0, 0), eight(1, 1, list.length, at));
    const way = joined(four(0x07064b50, 0), eight(at + list.length), four(1));
    const old = joined(four(0x06054b50), two(0, 0, 0xffff, 0xffff), four(0xffffffff, 0xffffffff), two(0));
    const long = joined(file.subarray(0, at), list, end, way, old);
    assert.deepEqual(await read("a.3mf", long), await read("a.3mf", file));
});

test("a file that is none, or that can't be unpacked, says so", async () => {
    const fails = (file: string | Uint8Array<ArrayBuffer>, message: string) =>
        assert.rejects(read("a.3mf", file), { message });
    await fails("Hello", "It isn't a 3MF, or its end is missing");
    const file = packageOf(`<object id="1">${corner()}</object>`, `<item objectid="1"/>`);
    await fails(file.subarray(0, file.length - 30), "It isn't a 3MF, or its end is missing");
    // The list at the end says that the model has billions of bytes.
    const list = new DataView(file.buffer, file.length - 22).getUint32(16, true);
    const endless = Uint8Array.from(file, (byte, at) => (at >= list + 20 && at < list + 28 ? 0xfe : byte));
    await fails(endless, "“3D/3dmodel.model” in it is broken");
    await fails(zipped({ "word/document.xml": "<a/>" }), "There is no 3D model in it");
    await fails(packageOf("", ""), "There is no 3D model in it");
    await fails(packageOf(`<!-- ${" ".repeat(5 << 20)}`, ""), "It is broken and can't be read");
    await fails(zipped({ "3D/3dmodel.model": "not packed at all" }, 8), "“3D/3dmodel.model” in it is broken");
    await fails(zipped({ "3D/3dmodel.model": "<model/>" }, 14), "It is packed in a way that can't be read here");
});
