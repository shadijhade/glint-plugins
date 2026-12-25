// "Check for printing…": what its page says of a model, what "Repair" writes, and what is there the next time.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
    box,
    boxWithSliver,
    LINE,
    objLines,
    placesIn,
    read,
    stlOf,
    turned,
    volumeOf,
    without,
    workbench,
    type Files,
} from "./making.ts";

const CUBE = box([20, 20, 20]);

/** A cube without its upper side, with a triangle that faces inwards and one that is there twice. */
const FAULTY = stlOf([turned(CUBE[0]), ...without(CUBE, 0, 2, 3), CUBE[5]]);

async function pageFor(files: Files) {
    const glint = await workbench({ files });
    const models = Object.keys(files).filter((path) => !path.endsWith(".mtl"));
    return { glint, page: await glint.run("Check for printing…", ...models) };
}

test("a model without faults can be printed, and the page says how much plastic it takes", async () => {
    const { page } = await pageFor({ "D:\\cube.stl": stlOf(CUBE) });
    assert.deepEqual(page.texts, ["A printer can make it as it is"]);
    assert.equal(page.facts["Dimensions"], "20 × 20 × 20 mm");
    assert.equal(page.facts["Fits the printer"], "Yes");
    // Its walls are 2,400 mm² times 0.85 mm, and 15% of the rest is filled.
    assert.equal(page.facts["Plastic"], "About 3.6 g, 1.2 m");
    await page.fill("Infill", 100);
    assert.equal(page.facts["Plastic"], "About 9.9 g, 3.3 m");
    await page.fill("Plastic", "ABS");
    assert.equal(page.facts["Plastic"], "About 8.3 g, 3.3 m");
    // There is nothing to repair.
    await assert.rejects(page.press("Repair"));
});

test("what is there twice takes no more plastic", async () => {
    const { page } = await pageFor({ "D:\\cube.stl": stlOf([...CUBE, ...CUBE]) });
    assert.deepEqual(page.texts, ["A printer can make it. Repair takes out the triangles that aren't needed"]);
    assert.equal(page.facts["Plastic"], "About 3.6 g, 1.2 m");
});

test("the printer is there the next time as it was typed", async () => {
    const { glint, page } = await pageFor({ "D:\\cube.stl": stlOf(CUBE) });
    await page.fill("Printer height", 10);
    assert.deepEqual(page.facts["Fits the printer"], { chip: "Only at 50%", tone: "warn" });
    const next = await glint.run("Check for printing…", "D:\\cube.stl");
    assert.deepEqual([next.fields["Printer height"], next.fields["Printer width"]], [10, 256]);
});

test("two sides of the printer that are typed one right after the other both count", async () => {
    const { glint, page } = await pageFor({ "D:\\cube.stl": stlOf(CUBE) });
    await Promise.all([page.fill("Printer width", 100), page.fill("Printer height", 10)]);
    const next = await glint.run("Check for printing…", "D:\\cube.stl");
    assert.deepEqual([next.fields["Printer width"], next.fields["Printer height"]], [100, 10]);
});

test("the faults are counted, and the model shows them in red", async () => {
    const { page } = await pageFor({ "D:\\cube.stl": FAULTY });
    assert.match(page.texts[0], /^Red: holes/);
    assert.equal(page.texts[1], "A printer will have trouble with it. Repair writes a mended copy next to it");
    const { Holes, "Triangles facing inwards": inwards, "Triangles there twice": twice, Plastic } = page.facts;
    // Nobody can say how much is in something with a hole.
    assert.deepEqual([Holes, inwards, twice, Plastic], [1, 1, 1, undefined]);
});

test("Repair writes a mended copy next to the model, and says what it has done", async () => {
    const { glint, page } = await pageFor({ "D:\\cube.stl": FAULTY });
    await page.press("Repair");
    assert.deepEqual(glint.bytes("D:\\cube.stl"), FAULTY);
    const copy = await read("a.stl", glint.bytes("D:\\cube repaired.stl"));
    assert.deepEqual([copy.triangles.length / 3, volumeOf(copy)], [12, 8000]);
    assert.ok(page.texts.includes("“cube repaired.stl” is written, and a printer can make it"));
    assert.deepEqual(page.rows, [
        ["Holes", 1, 0],
        ["Triangles facing inwards", 1, 0],
        ["Triangles there twice", 1, 0],
    ]);
    assert.equal(page.facts["Plastic"], "About 3.6 g, 1.2 m");
});

test("a model that nothing is wrong with but triangles that aren't needed can be printed, and mended too", async () => {
    const { glint, page } = await pageFor({ "D:\\cube.stl": stlOf(boxWithSliver()) });
    assert.deepEqual(page.texts, ["A printer can make it. Repair takes out the triangles that aren't needed"]);
    await page.press("Repair");
    assert.ok(glint.has("D:\\cube repaired.stl"));
});

test("a mended copy has the format, the unit and the colors of the model", async () => {
    const triangles = objLines(without(CUBE, 2, 3));
    const files = {
        "D:\\a.obj": ["# This file uses centimeters as units", "mtllib a.mtl", "usemtl red", triangles].join("\n"),
        "D:\\a.mtl": "newmtl red\nKd 1 0 0",
    };
    const { glint, page } = await pageFor(files);
    assert.equal(page.facts["Dimensions"], "200 × 200 × 200 mm");
    await page.press("Repair");
    assert.match(glint.text("D:\\a repaired.obj"), /\nmtllib a repaired\.mtl\n/);
    assert.match(glint.text("D:\\a repaired.mtl"), /\nnewmtl red\nKd 1 0 0\n/);
    const copy = await read("a.obj", glint.text("D:\\a repaired.obj"));
    assert.equal(volumeOf(copy), 8000);
    assert.deepEqual(placesIn(copy)[0], [0, 0, 0]);
});

test("a mended copy stands as the model does and is as large, whichever program has written that", async () => {
    for (const [head, dimensions] of [
        ["# Blender 4.2.1", "10 × 30 × 20 mm"],
        ["# Exported from SketchUp\n# File units = inches", "254 × 762 × 508 mm"],
        ["# This file uses centimeters as units", "100 × 300 × 200 mm"],
    ]) {
        const model = `${head}\n${objLines(without(box([10, 20, 30]), 0))}`;
        const { glint, page } = await pageFor({ "D:\\a.obj": model });
        assert.equal(page.facts["Dimensions"], dimensions);
        await page.press("Repair");
        assert.equal(page.facts["Dimensions"], dimensions);
        assert.equal((await glint.columns("D:\\a repaired.obj"))["Dimensions"], dimensions);
    }
});

test("of several files the first with a fault is shown, and all of them are mended at once", async () => {
    const files = { "D:\\a.stl": stlOf(CUBE), "D:\\b.stl": FAULTY, "D:\\c.stl": "", "D:\\d.stl": FAULTY };
    const { glint, page } = await pageFor(files);
    const [ready, broken] = [
        { chip: "Ready", tone: "good" },
        { chip: "Needs repair", tone: "warn" },
    ];
    assert.deepEqual(
        page.rows.map(([name, result]) => [name, result]),
        [
            ["a.stl", ready],
            ["b.stl", broken],
            ["c.stl", "It is empty"],
            ["d.stl", broken],
        ],
    );
    assert.deepEqual(page.list("table").ticked, [1]);
    await page.press("Repair 2 models");
    assert.ok(glint.has("D:\\b repaired.stl") && glint.has("D:\\d repaired.stl") && !glint.has("D:\\a repaired.stl"));
    assert.deepEqual(
        page.list("table").rows.map(([, result]) => result),
        [ready, ready, "It is empty", ready],
    );
    assert.equal(page.facts["Plastic for all of them"], "About 11 g, 3.7 m");
    await page.open(2);
    assert.ok(page.texts.includes("It is empty"));
});

test("a check that somebody stops can go on", async () => {
    const files = { "D:\\a.stl": stlOf(CUBE), "D:\\b.stl": stlOf(CUBE), "D:\\c.stl": stlOf(CUBE) };
    const glint = await workbench({ files });
    const page = glint.begin("Check for printing…", ...Object.keys(files));
    page.stop(({ done = 0 }) => done >= 1.5);
    await page.done;
    assert.deepEqual(
        page.rows.map(([, result]) => result?.chip),
        ["Ready", undefined, undefined],
    );
    await page.press("Go on checking");
    assert.deepEqual(
        page.rows.map(([, result]) => result?.chip),
        ["Ready", "Ready", "Ready"],
    );
});

test("a repair that somebody stops leaves no half file", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": FAULTY, "D:\\b.stl": FAULTY });
    page.stop(({ done = 0 }) => done >= 1.4);
    await page.press("Repair 2 models");
    assert.deepEqual(glint.paths.toSorted(), ["D:\\a repaired.stl", "D:\\a.stl", "D:\\b.stl"]);
    await page.press("Show it");
    await page.press("Repair");
    assert.ok(glint.has("D:\\b repaired.stl"));
});

test("a model without a surface has nothing to print", async () => {
    const cloud =
        "ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n";
    await assert.rejects(pageFor({ "D:\\a.ply": cloud }), {
        message: "It has only points, and no surface that could be printed",
    });
    await assert.rejects(pageFor({ "D:\\a.stl": stlOf([LINE, LINE]) }), {
        message: "None of its triangles has an area, so there is no surface that could be printed",
    });
});

test("a tiny model has another unit most of the time", async () => {
    const { page } = await pageFor({ "D:\\a.stl": stlOf(box([0.1, 0.1, 0.1])) });
    assert.ok(
        page.texts.includes("It is tiny. If its numbers aren't millimeters, convert it and choose its unit there"),
    );
});
