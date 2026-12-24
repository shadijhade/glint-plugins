// The preview "Model": what it says of a file, and how the person turns the model in it.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { GrowingBox, sizeOf } from "../model/measure.ts";
import type { Vector } from "../model/model.ts";
import { sidesText, surfaceText, volumeText } from "../pages/numbers.ts";
import { box, objLines, pictureOn, stlOf, turned, without, workbench, type Files, type Triangle } from "./making.ts";

/** Two boxes in two colors: 10 wide, 20 deep and 30 high, and a small one far to the right of it. */
const TWO = `# Blender 5.1\nmtllib two.mtl
o red\nusemtl red\n${objLines(box([10, 20, 30]))}
o blue\nusemtl blue\n${objLines(box([2, 2, 2], [40, 0, 0]))}`;

const FILES: Files = { "D:\\two.obj": TWO, "D:\\two.mtl": "newmtl red\nKd 1 0 0\nnewmtl blue\nKd 0 0 1" };

async function previewOf(files: Files) {
    const glint = await workbench({ files });
    return { glint, page: await glint.preview("Model", Object.keys(files)[0]) };
}

/** Which color there is most of in the picture on a page. */
function colorOf(page: Page): string {
    const { width, height, data } = pictureOn(page);
    const sums = [0, 0, 0];
    for (let at = 0; at < width * height * 4; at += 4) {
        for (let part = 0; part < 3; part += 1) sums[part] += (data[at + part] * data[at + 3]) / 255;
    }
    return ["red", "green", "blue"][sums.indexOf(Math.max(...sums))];
}

/** Whether two numbers are the same but for what gets lost between pixels. */
const isAbout = (one: number, other: number): boolean => Math.abs(one / other - 1) < 0.02;

/** How wide and how high the model is in the picture on a page. */
function sizeOn(page: Page) {
    const { width, height, data } = pictureOn(page);
    const box = new GrowingBox();
    for (let pixel = 0; pixel < width * height; pixel += 1) {
        if (data[pixel * 4 + 3] > 127) box.add(pixel % width, Math.trunc(pixel / width), 0);
    }
    const [wide, high] = sizeOf(box);
    return { wide, high };
}

test("it says what there is to know about a model", async () => {
    const { page } = await previewOf(FILES);
    assert.deepEqual(page.facts, {
        // Blender writes an OBJ with its y up.
        Dimensions: "42 × 30 × 20 mm",
        Triangles: 24,
        Parts: 2,
        Materials: "red, blue",
        "Made with": "Blender 5.1",
        Surface: "22.24 cm²",
        Volume: "6.008 cm³",
        Closed: "Yes",
    });
});

test("of what a file says of itself, only the beginning is shown when that is long", async () => {
    const text = `# Created by ${"Blenders".repeat(5000)}\n${objLines(box([1, 2, 3]))}`;
    const { page } = await previewOf({ "D:\\a.obj": text });
    assert.equal(page.facts["Made with"], `${"Blenders".repeat(10)}…`);
});

test("what is a hair below 1 of a unit is 1 of it, and not 1,000 of the one below", () => {
    assert.equal(volumeText(999.99994), "1 cm³");
    assert.equal(surfaceText(99.999994), "1 cm²");
    assert.equal(sidesText([999.99994, 20, 10]), "1 × 0.02 × 0.01 m");
});

test("a model with a hole says so, and not how much is in it", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(without(box([10, 10, 10]), 2)) });
    assert.deepEqual(page.facts["Closed"], { chip: "1 hole", tone: "warn" });
    assert.equal(page.facts["Volume"], undefined);
});

test("a round shape is closed, though it ends 1e-16 beside its begin, as programs make them", async () => {
    const around = (step: number): Vector => [Math.cos((step * Math.PI) / 4), Math.sin((step * Math.PI) / 4), 0];
    assert.notDeepEqual(around(8), around(0));
    const cone = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((step): Triangle[] => [
        [around(step), around(step + 1), [0, 0, 1]],
        [around(step + 1), around(step), [0, 0, 0]],
    ]);
    const { page } = await previewOf({ "D:\\a.stl": stlOf(cone) });
    assert.equal(page.facts["Closed"], "Yes");
});

test("a triangle that faces inwards changes nothing in how much there is", async () => {
    const triangles = box([10, 10, 10]);
    const { page } = await previewOf({ "D:\\a.stl": stlOf([turned(triangles[0]), ...triangles.slice(1)]) });
    assert.deepEqual([page.facts["Volume"], page.facts["Surface"]], ["1 cm³", "6 cm²"]);
});

test("what is up can be changed, and is kept in mind for the next file of this type", async () => {
    const { glint, page } = await previewOf({
        "D:\\a.stl": stlOf(box([10, 20, 30])),
        "D:\\b.stl": stlOf(box([1, 2, 3])),
    });
    await page.fill("Up axis", "y");
    assert.equal(page.facts["Dimensions"], "10 × 30 × 20 mm");
    assert.equal((await glint.preview("Model", "D:\\b.stl")).facts["Dimensions"], "1 × 3 × 2 mm");
});

test("a model can be seen from the front, from its side and from above", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(box([10, 20, 30])) });
    for (const [view, wide, high] of [
        ["Front", 10, 30],
        ["Side", 20, 30],
        ["Above", 10, 20],
    ] as const) {
        await page.press(view);
        const size = sizeOn(page);
        assert.ok(isAbout(size.wide / size.high, wide / high), `${view}: ${size.wide} × ${size.high}`);
    }
});

test("dragging turns the model, and once it is large, it can be moved instead", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(box([10, 20, 30])) });
    await page.press("Front");
    const front = sizeOn(page);
    // Half of the picture's width is a quarter of a turn, so this is its side.
    await page.drag(0.5);
    const side = sizeOn(page);
    assert.ok(isAbout(side.wide / side.high, 20 / 30));
    assert.equal(page.fields["Dragging"], undefined);
    await page.press("Front");
    await page.zoom(1.5);
    assert.ok(isAbout(sizeOn(page).wide / front.wide, 1.5));
    await page.fill("Dragging", "moves");
    await page.drag(0.5);
    // The left half of it is out of sight on the right now, and it still faces the viewer.
    const { width, height, data } = pictureOn(page);
    const row = Array.from({ length: width }, (_, across) => data[((height / 2) * width + across) * 4 + 3] > 127);
    assert.ok(row.indexOf(true) > width / 2 && row.lastIndexOf(true) === width - 1);
});

test("what the person points at stays where it is while the model grows", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(box([10, 20, 30])) });
    await page.press("Front");
    // The lower left corner of its front.
    const corner = () => {
        const { width, height, data } = pictureOn(page);
        const seen = Array.from({ length: width * height }, (_, at) => at).filter((at) => data[at * 4 + 3] > 127);
        const left = seen.reduce((left, at) => Math.min(left, at % width), width);
        return { across: left / width, down: Math.trunc(seen.at(-1)! / width) / height };
    };
    const before = corner();
    await page.zoom(1.6, before);
    const after = corner();
    assert.ok(Math.abs(after.across - before.across) < 0.01, `${before.across}, ${after.across}`);
    assert.ok(Math.abs(after.down - before.down) < 0.01, `${before.down}, ${after.down}`);
});

test("a model can be moved aside without a word about dragging, and stays in reach", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(box([10, 20, 30])) });
    await page.press("Front");
    const front = sizeOn(page);
    await page.pan(0.1, 0);
    assert.deepEqual(sizeOn(page), front);
    // However far it is moved, a part of it is there.
    await page.pan(9, 9);
    assert.ok(sizeOn(page).wide > 0);
});

test("it is shown in its own colors, in the shape alone, or with a color for each part", async () => {
    const { page } = await previewOf(FILES);
    assert.equal(colorOf(page), "red");
    const own = pictureOn(page).data.slice();
    for (const look of ["edges", "shape", "parts"]) {
        await page.fill("Show", look);
        assert.notDeepEqual(pictureOn(page).data, own, look);
    }
    await page.fill("Show", "own");
    assert.deepEqual(pictureOn(page).data, own);
});

test("a cloud of points is one of points, and has nothing else to say", async () => {
    const cloud = `ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n1 1 2\n`;
    const { page } = await previewOf({ "D:\\a.ply": cloud });
    assert.deepEqual(page.facts, { Dimensions: "1 × 1 × 2 mm", Points: 2 });
    assert.deepEqual(Object.keys(page.fields), ["Up axis"]);
});

test("what is behind a model shows through where there is nothing", async () => {
    const { page } = await previewOf({ "D:\\a.stl": stlOf(box([10, 20, 30])) });
    const { width, height, data } = pictureOn(page);
    const at = (across: number, down: number) => data[(down * width + across) * 4 + 3];
    assert.deepEqual([at(0, 0), at(width - 1, height - 1), at(width / 2, height / 2)], [0, 0, 255]);
});

test("what is left out of a model is said below it", async () => {
    const { page } = await previewOf({
        "D:\\a.obj": `mtllib none.mtl\nusemtl red\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\nf 1 2 9`,
    });
    assert.deepEqual(page.texts, [
        "1 broken triangle is left out",
        "Its colors aren't there, as “none.mtl” is missing",
    ]);
});

test("a model whose pictures were lost on the way says that once, however many it had", async () => {
    const numbers = Array.from({ length: 300 }, (_, number) => number);
    const { page } = await previewOf({
        "D:\\a.obj": `mtllib a.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nusemtl 7\nf 1/1 2/1 3/1`,
        "D:\\a.mtl": numbers.map((number) => `newmtl ${number}\nmap_Kd wall ${number}.png\n`).join(""),
    });
    assert.deepEqual(page.texts, ["300 pictures aren't there, such as “wall 0.png”"]);
    assert.equal(page.facts["Triangles"], 1);
});

test("a model with a picture that can't be read is there without it, and says so", async () => {
    const { page } = await previewOf({
        "D:\\a.obj": `mtllib a.mtl\nusemtl wood\nv 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nf 1/1 2/1 3/1`,
        "D:\\a.mtl": "newmtl wood\nmap_Kd wood.tga",
        "D:\\wood.tga": "In a format of its own",
    });
    assert.deepEqual(page.texts, ["A picture on it can't be read"]);
    assert.equal(page.facts["Triangles"], 1);
});

test("a preview that is closed while it reads a file stops", async () => {
    const file = stlOf(Array(100_000).fill(box([1, 1, 1])[0]));
    const glint = await workbench({ files: { "D:\\a.stl": file } });
    const page = glint.begin("Model", "D:\\a.stl");
    page.stop(({ done = 0 }) => done > 0);
    await page.done;
    assert.ok(glint.reads["D:\\a.stl"] < file.length);
    assert.deepEqual(glint.log, []);
});
