// "Save pictures…": the size, the ground and the angle that the person chooses, and files that are there already.

import assert from "node:assert/strict";
import { test } from "node:test";
import { box, pictureOn, stlOf, workbench, type Files } from "./making.ts";

const BOX = stlOf(box([10, 20, 30]));

async function pageFor(files: Files) {
    const glint = await workbench({ files });
    return { glint, page: await glint.run("Save pictures…", ...Object.keys(files)) };
}

test("a picture is as large as somebody says, on a ground of white, and is written next to the model", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    assert.equal(page.facts["New file"], "a.png");
    await page.fill("Width", 640);
    await page.fill("Height", 360);
    await page.press("Save the picture");
    const { as, width, height, steps } = glint.picture("D:\\a.png");
    assert.deepEqual([as, width, height, steps], ["png", 640, 360, [{ on: [640, 360, "#ffffff"] }]]);
    assert.deepEqual([page.isOpen, page.notices], [false, ["The file is written"]]);
});

test("the ground can be dark, of another color, or nothing at all", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    await page.fill("Background", "other");
    await page.fill("Color", "#ff8000");
    await page.press("Save the picture");
    assert.deepEqual(glint.picture("D:\\a.png").steps, [{ on: [1600, 1200, "#ff8000"] }]);
    const again = await glint.run("Save pictures…", "D:\\a.stl");
    assert.deepEqual([again.fields["Background"], again.fields["Color"]], ["other", "#ff8000"]);
    await again.fill("Background", "none");
    await again.press("Save the picture");
    // The first one is still there.
    assert.deepEqual(glint.picture("D:\\a (2).png").steps ?? [], []);
});

test("the picture on the page has the shape of the one that is saved", async () => {
    const { page } = await pageFor({ "D:\\a.stl": BOX });
    await page.fill("Width", 3000);
    await page.fill("Height", 1000);
    const { width, height } = pictureOn(page);
    assert.deepEqual([width, height], [800, 267]);
});

test("both sides count when they are typed before the page is drawn again", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX });
    await Promise.all([page.fill("Width", 640), page.fill("Height", 360)]);
    await page.press("Save the picture");
    const { width, height } = glint.picture("D:\\a.png");
    assert.deepEqual([width, height], [640, 360]);
});

test("a picture that is too large can't be saved, and the page says so", async () => {
    const { page } = await pageFor({ "D:\\a.stl": BOX });
    await page.fill("Width", 8000);
    const [, [{ form }]] = page.blocks.find((block) => block.columns).columns;
    assert.equal(form[0].wrong, "The picture is too large");
    await assert.rejects(page.press("Save the picture"));
});

test("all models get a picture from the same angle, and one that is broken is named", async () => {
    const { glint, page } = await pageFor({ "D:\\a.stl": BOX, "D:\\b.stl": BOX, "D:\\c.stl": "solid" });
    await page.press("Save 3 pictures");
    assert.deepEqual(
        glint.paths.filter((path) => path.endsWith(".png")),
        ["D:\\a.png", "D:\\b.png"],
    );
    assert.deepEqual(page.rows, [["c.stl", "It isn't a 3D model"]]);
});
