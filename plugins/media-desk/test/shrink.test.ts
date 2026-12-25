// Tests "Make smaller…".

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { film, openDesk, PICTURE, SOUND, streamsIn, valueOf, valuesOf, wrongOn } from "./desk.ts";

const SHRINK = "Make smaller…";

/** A video of so many megabytes. */
function large(megabytes: number, about = {}, streams: object[] = [PICTURE, SOUND]) {
    return { data: film(streams, about).padEnd(megabytes * 1_000_000) };
}

/** What a column of the table has. */
function columnOn(page: Page, title: string): unknown[] {
    const { table } = page.blocks.find(({ table }) => table);
    const at = table.columns.findIndex((column: { title: string }) => column.title === title);
    return page.rows.map((row) => row[at]?.chip ?? row[at]);
}

test("a video that comes out too large is made again with fewer bits, until it is below the size", async () => {
    const sizes = [1_100_000, 1_010_000, 980_000];
    const { glint, asked } = await openDesk({
        files: { "C:\\a.mp4": large(3) },
        makes: () => ({ bytes: sizes.shift() }),
    });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("megabytes", 1);
    await page.press("Make smaller");
    const bits = asked.map(({ args }) => Number(valueOf(args, "-b:v:0")));
    assert.equal(bits.length, 3);
    // The first try has what 1 MB leaves for a minute of picture, beside its sound.
    assert.ok(bits[0] > 60_000 && bits[0] < 85_000, `${bits[0]}`);
    assert.ok(bits[1] < bits[0] * 0.9 && bits[2] < bits[1]);
    assert.deepEqual(glint.paths, ["C:\\a.mp4", "C:\\a small.mp4"]);
    assert.ok(page.texts.includes("The file is made"));
    // Both are shown in the middle of the video.
    const seen = page.blocks.flatMap(({ compare = [] }) => compare).map(({ file, at }) => [file, at]);
    assert.deepEqual(seen, [
        ["C:\\a.mp4", 30],
        ["C:\\a small.mp4", 30],
    ]);
});

test("the more there is for a video, the more of it the sound gets, and one speaker stays one", async () => {
    const files = { "C:\\a.mp4": large(13, {}, [PICTURE, { ...SOUND, channels: 1 }]) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    for (const megabytes of [1, 3, 6, 12]) {
        await page.fill("megabytes", megabytes);
        await page.press("Make smaller");
    }
    assert.deepEqual(
        asked.map(({ args }) => valueOf(args, "-b:a:0")),
        ["48000", "64000", "96000", "128000"],
    );
    assert.equal(valueOf(asked[0].args, "-ac:a:0"), "1");
});

test("when three tries are too large, there is no new file, and it says what to do", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": large(3) }, makes: () => ({ bytes: 1_200_000 }) });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("megabytes", 1);
    await page.press("Make smaller");
    assert.equal(asked.length, 3);
    assert.deepEqual(wrongOn(page), ["a.mp4: It doesn't get small enough. Take fewer lines, or allow more"]);
    assert.deepEqual(glint.paths, ["C:\\a.mp4"]);
});

test("the longer a video, the smaller its picture gets for the same size, and the page is honest about its look", async () => {
    const files = {
        "C:\\1.mp4": large(2, { seconds: 3 }),
        "C:\\2.mp4": large(2, { seconds: 10 }),
        "C:\\3.mp4": large(2, { seconds: 60 }),
        // More than 1080 lines are hardly seen, so nobody misses them.
        "C:\\4.mp4": large(2, { seconds: 10 }, [{ ...PICTURE, width: 3840, height: 2160 }, SOUND]),
        "C:\\5.mp4": large(2, { seconds: 3_600 }),
        "C:\\6.mp4": film([PICTURE]),
    };
    const { glint } = await openDesk({ files });
    const page = await glint.run(SHRINK, ...Object.keys(files));
    await page.fill("megabytes", 1);
    assert.deepEqual(columnOn(page, "Picture"), ["1080p", "720p", "240p", "720p", null, null]);
    assert.deepEqual(columnOn(page, "Will look"), ["Good", "Softer", "Poor", "Softer", null, null]);
    assert.deepEqual(columnOn(page, "Left alone").slice(4), ["It is too long for this size", "It is small enough"]);
});

test("lines from the last time that are more than a video has don't keep it from getting smaller", async () => {
    const video = large(2, { seconds: 600 }, [{ ...PICTURE, width: 1280, height: 720 }, SOUND]);
    const stored = { shrink: { megabytes: 10, side: 1080 } };
    const { glint } = await openDesk({ files: { "C:\\a.mp4": { data: video.data.padEnd(11_000_000) } }, stored });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    assert.deepEqual([page.fields.side, columnOn(page, "Picture")], ["0", ["240p"]]);
});

test("a video that stands upright keeps its shape", async () => {
    const upright = large(3, {}, [{ ...PICTURE, side_data_list: [{ rotation: -90 }] }]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": upright } });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("megabytes", 1);
    await page.fill("side", 480);
    await page.press("Make smaller");
    assert.match(valueOf(asked[0].args, "-filter:v:0"), /^scale=480:-2$/);
});

test("the graphics card does it when it can. That is tried once, and again with another ffmpeg", async () => {
    const encoders = ["h264_nvenc", "libx264"];
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": large(3) }, encoders });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    assert.equal(page.fields.usesCard, true);
    assert.deepEqual(glint.stored.get("encoders"), { version: "ffmpeg version 9.0", working: { h264: encoders } });
    await page.fill("megabytes", 1);
    await page.press("Make smaller");
    await page.fill("usesCard", false);
    await page.press("Make smaller");
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 h264_nvenc", "0:1 aac"],
        ["0:0 libx264", "0:1 aac"],
    ]);

    const stored = { encoders: { version: "ffmpeg version 8.1", working: { h264: ["libx264"] } } };
    const other = await openDesk({ files: { "C:\\a.mp4": large(3) }, encoders, stored });
    assert.equal((await other.glint.run(SHRINK, "C:\\a.mp4")).fields.usesCard, true);
});

test("when the graphics card can't do a video after all, it is made without it", async () => {
    const { glint, asked } = await openDesk({
        files: { "C:\\a.mp4": large(3) },
        encoders: ["hevc_nvenc", "libx265"],
        makes: ({ args }) => (args.includes("hevc_nvenc") ? { errors: "No capable devices found", code: 1 } : {}),
    });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("codec", "hevc");
    await page.fill("megabytes", 1);
    await page.press("Make smaller");
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 hevc_nvenc", "0:1 aac"],
        ["0:0 libx265", "0:1 aac"],
    ]);
    // It had 8 bits, and gets no more.
    assert.equal(valueOf(asked[1].args, "-pix_fmt:v:0"), "yuv420p");
    assert.deepEqual(wrongOn(page), []);
    assert.ok(glint.paths.includes("C:\\a small.mp4"));
});

test("the library for AV1 isn't told of a highest rate, which it doesn't take beside an average one", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": large(3) }, encoders: ["libx264", "libsvtav1"] });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("megabytes", 1);
    for (const codec of ["h264", "av1"]) {
        await page.fill("codec", codec);
        await page.press("Make smaller");
    }
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 libx264", "0:1 aac"],
        ["0:0 libsvtav1", "0:1 aac"],
    ]);
    const [usual, av1] = asked.map(({ args }) => [valuesOf(args, "-maxrate"), valuesOf(args, "-bufsize")]);
    assert.deepEqual(
        [usual.map(({ length }) => length), av1],
        [
            [1, 1],
            [[], []],
        ],
    );
});

test("a video that doesn't get smaller isn't kept", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": large(1) }, makes: () => ({ bytes: 990_000 }) });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("by", "quality");
    await page.press("Make smaller");
    assert.deepEqual(wrongOn(page), ["a.mp4: It doesn't get smaller with these settings"]);
    assert.deepEqual(glint.paths, ["C:\\a.mp4"]);
});

test("what a quality comes to is estimated from three parts of the video, until a setting changes", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": large(3) }, makes: () => ({ bytes: 100_000 }) });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("by", "quality");
    await page.press("Estimate");
    assert.deepEqual(
        asked.map(({ args }) => [valueOf(args, "-ss"), valueOf(args, "-to")]),
        [
            ["6", "9"],
            ["27", "30"],
            ["48", "51"],
        ],
    );
    // Three times 100 KB for 9 seconds are 2 MB for 60.
    assert.deepEqual(columnOn(page, "About"), [{ size: 2_000_000 }]);
    assert.deepEqual(glint.paths, ["C:\\a.mp4"]);
    await page.fill("quality", "small");
    assert.ok(!JSON.stringify(page.blocks).includes('"About"'));
});

test("why a video couldn't be estimated is said until it can be, or until a setting changes", async () => {
    let isFull = true;
    const { glint } = await openDesk({
        files: { "C:\\a.mp4": large(3) },
        encoders: ["libx264"],
        makes: () => (isFull ? { errors: "No space left on device", code: 1 } : {}),
    });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("by", "quality");
    await page.press("Estimate");
    assert.deepEqual(wrongOn(page), ["a.mp4: There is no room left on the drive"]);
    isFull = false;
    await page.press("Estimate");
    assert.deepEqual(wrongOn(page), []);
    await page.fill("codec", "av1");
    await page.press("Estimate");
    assert.match(wrongOn(page).join(), /^a\.mp4: This ffmpeg can't write that/);
    await page.fill("codec", "h264");
    assert.deepEqual(wrongOn(page), []);
});

test("a video without a length is made smaller by quality, and never below a size", async () => {
    const files = { "C:\\a.mp4": large(3, { seconds: 0 }) };
    const { glint, asked } = await openDesk({ files, makes: () => ({ bytes: 1_500_000, seconds: 0 }) });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    await page.fill("megabytes", 1);
    assert.match(`${columnOn(page, "Left alone")}`, /^It is broken/);
    await assert.rejects(page.press("Make smaller"), /can't be pressed/);
    await page.fill("by", "quality");
    await page.press("Estimate");
    // All of it is encoded for that.
    assert.deepEqual([valueOf(asked[0].args, "-to"), columnOn(page, "About")], ["", [{ size: 1_500_000 }]]);
    await page.press("Make smaller");
    assert.ok(page.texts.includes("The file is made"));
});

test("a sound that has few bits already isn't encoded once more, and a second one is left out below a size", async () => {
    const quiet = { ...SOUND, bit_rate: "40000" };
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": large(3, {}, [PICTURE, quiet, SOUND]) } });
    const page = await glint.run(SHRINK, "C:\\a.mp4");
    assert.deepEqual(page.texts, []);
    await page.fill("megabytes", 1);
    assert.deepEqual(page.texts, ["Below a size, only the picture and the first sound come along"]);
    await page.press("Make smaller");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 libx264", "0:1 copy"]);
    assert.deepEqual(valuesOf(asked[0].args, "-movflags"), ["+faststart"]);
});
