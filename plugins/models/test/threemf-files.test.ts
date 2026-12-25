// What is in the package of a 3MF: how its files are named, which of them are read, and how much may come of them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { zipOf } from "../write/zip.ts";
import { joined, read, zipped } from "./making.ts";
import { corner, packageOf } from "./packages.ts";

const TOO_LARGE = { message: "It is too large for the memory that a plugin has" };

/** What puts the one object of a package on the plate. */
const PLATE = `<item objectid="1"/>`;

/** A group of places on the picture with this number. */
const groupOn = (id: number, picture: number): string =>
    `<m:texture2dgroup id="${id}" texid="${picture}"><m:tex2coord u="0" v="0"/></m:texture2dgroup>`;

test("a path in the package can have %20 for a blank, and so can the name of the file that it leads to", async () => {
    const inside = `<model><resources><m:texture2d id="3" path="/3D/Holz%20f%C3%BCr%20100%25.png"/>${groupOn(5, 3)}
        <object id="1" pid="5" pindex="0">${corner()}</object></resources></model>`;
    const names = ["3D/Holz für 100%.png", "3D/Holz%20f%C3%BCr%20100%25.png"];
    for (const [model, path, picture] of [
        ["3D/Mein Würfel.model", "/3D/Mein%20W%C3%BCrfel.model", names[0]],
        ["3D/Mein%20W%C3%BCrfel.model", "/3D/Mein%20W%c3%bcrfel.model", names[1]],
        ["3D/Mein%20W%C3%BCrfel.model", "/3D/Mein Würfel.model", names[1]],
    ]) {
        const link = `<Relationships><Relationship Target="${path}" Type="x/3dmodel"/></Relationships>`;
        const file = zipped({ "_rels/.rels": link, [model]: inside, [picture]: new Uint8Array(3) });
        const { materials } = await read("a.3mf", file);
        assert.equal(materials[0].picture?.name, "Holz für 100%.png", path);
    }
});

test("groups on the same picture are one material, unless it goes on beyond its edges in other ways", async () => {
    const resources = `<m:texture2d id="3" path="/3D/a.png"/><m:texture2d id="4" path="/3D/A.png" tilestyleu="clamp"/>
        ${groupOn(5, 3)}${groupOn(6, 3)}${groupOn(7, 4)}
        <object id="1">${corner([5, 6, 7, 5].map((group) => `pid="${group}" p1="0"`))}</object>`;
    const file = packageOf(resources, PLATE, { "3D/a.png": new Uint8Array(3) });
    const { materials, materialOf } = await read("a.3mf", file);
    assert.deepEqual(
        materials.map(({ picture }) => picture?.beyond),
        [
            ["again", "again"],
            ["edge", "again"],
        ],
    );
    assert.deepEqual([...(materialOf ?? [])], [0, 0, 1, 0]);
});

test("a small file that says millions of things is refused before they fill the memory", async () => {
    const model = `<object id="1">${corner()}</object>`;
    const millions = (text: string) => text.repeat(1_100_000);
    for (const file of [
        packageOf(`<basematerials id="5">${millions("<base/>")}</basematerials>${model}`, PLATE),
        packageOf(model, PLATE, { "Metadata/model_settings.config": millions("<part/>") }),
    ]) {
        await assert.rejects(read("a.3mf", file), TOO_LARGE);
    }
});

test("much more can come of a file than it has itself, but not without an end", async () => {
    const packed = async (files: Record<string, readonly Uint8Array<ArrayBuffer>[]>) => {
        const entries = Object.entries(files).map(([name, parts]) => ({ name, parts }));
        const file = joined(...(await Array.fromAsync(zipOf(entries))));
        assert.ok(file.length < 1 << 20);
        return file;
    };
    const megabytes = (count: number) => Array.from({ length: count }, () => new Uint8Array(1 << 20));
    const modelOn = (...pictures: readonly number[]) => {
        const named = [1, 2].map((picture) => `<m:texture2d id="${picture}" path="/${picture}.png"/>`);
        const groups = pictures.map((picture, number) => groupOn(number + 5, picture));
        const resources = `${named.join("")}${groups.join("")}<object id="9">${corner()}</object>`;
        return [new TextEncoder().encode(`<model><resources>${resources}</resources></model>`)];
    };
    // Each picture is read once, however many groups have it.
    const [one, two] = [
        { "3D/3dmodel.model": modelOn(1, 1, 1), "1.png": megabytes(60) },
        { "3D/3dmodel.model": modelOn(1, 2), "1.png": megabytes(60), "2.png": megabytes(60) },
    ];
    assert.equal((await read("a.3mf", await packed(one))).triangles.length / 3, 4);
    await assert.rejects(read("a.3mf", await packed(two)), TOO_LARGE);
    // This one has nothing at all in it, but would go on for as long as somebody lets it.
    const nothing = new TextEncoder().encode(`<a/><!--${" ".repeat(1 << 20)}-->`);
    const endless = { "3D/3dmodel.model": Array.from({ length: 101 }, () => nothing) };
    await assert.rejects(read("a.3mf", await packed(endless)), TOO_LARGE);
});
