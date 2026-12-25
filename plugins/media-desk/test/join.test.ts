// Tests "Join…".

import assert from "node:assert/strict";
import { test } from "node:test";
import { film, openDesk, PICTURE, SOUND, streamsIn, valueOf, valuesOf, wrongOn } from "./desk.ts";

const JOIN = "Join…";
const minute = film([PICTURE, SOUND], { tags: { title: "One", artist: "Ann" } });

test("files that fit together are copied in their order, and each is a chapter", async () => {
    const { glint, asked } = await openDesk({
        files: { "C:\\1.mp4": minute, "C:\\2.mp4": minute, "C:\\3.mp4": minute },
    });
    const page = await glint.run(JOIN, "C:\\1.mp4", "C:\\2.mp4", "C:\\3.mp4");
    assert.deepEqual(page.texts, ["Together they are 3:00 long", "They fit together, so they are copied without loss"]);
    await page.order(2, 0, 1);
    await page.press("Join");
    const [{ args, input = "" }] = asked;
    assert.deepEqual(input.split("\n").slice(1), ["file 'C:\\3.mp4'", "file 'C:\\1.mp4'", "file 'C:\\2.mp4'"]);
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 copy"]);
    const chapters = args.find((arg) => arg.startsWith("data:")) ?? "";
    assert.deepEqual(chapters.match(/(?<=(START|title)=).*/g), ["0", "3", "60000", "1", "120000", "2"]);
    assert.ok(glint.paths.includes("C:\\3 joined.mp4"));
    // The title of one isn't that of all.
    assert.deepEqual(valuesOf(args, "-metadata"), ["title="]);
});

test("a file can be left out again, but for the last one", async () => {
    const { glint, asked } = await openDesk({
        files: { "C:\\1.mp4": minute, "C:\\2.mp4": minute, "C:\\3.mp4": minute },
    });
    const page = await glint.run(JOIN, "C:\\1.mp4", "C:\\2.mp4", "C:\\3.mp4");
    await page.choose("Leave it out", 1);
    assert.equal(page.title, "Join 2 files");
    await page.press("Join");
    assert.deepEqual(asked[0].input?.split("\n").slice(1), ["file 'C:\\1.mp4'", "file 'C:\\3.mp4'"]);
    const next = await glint.run(JOIN, "C:\\1.mp4", "C:\\2.mp4");
    await next.choose("Leave it out", 0);
    assert.deepEqual(next.menu(0), []);
    await assert.rejects(next.press("Join"), /can't be pressed/);
});

test("files that differ are made like the first, with silence where one has no sound", async () => {
    const files = {
        "C:\\1.mp4": minute,
        "C:\\2.webm": film([{ ...PICTURE, codec_name: "vp9", width: 640, height: 480, avg_frame_rate: "25/1" }]),
    };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(JOIN, ...Object.keys(files));
    const text = "They differ, so they are encoded anew. All become like the first: 1920 × 1080, 30 pictures a second";
    assert.equal(page.texts[1], text);
    await page.press("Join");
    assert.deepEqual(streamsIn(asked[0]), ["[v] libx264", "[a0] aac"]);
    const filters = valueOf(asked[0].args, "-filter_complex").split(";");
    assert.match(filters[2], /^\[1:0\].*scale=1440:1080,pad=1920:1080.*fps=30\[v1\]$/);
    assert.equal(filters[3], "anullsrc=r=48000:cl=stereo,atrim=duration=60[a1_0]");
    assert.equal(filters[4], "[v0][a0_0][v1][a1_0]concat=n=2:v=1:a=1[v][a0]");
});

test("a video whose pixels are wide keeps its shape beside others", async () => {
    const files = {
        "C:\\1.mp4": minute,
        "C:\\2.mts": film([{ ...PICTURE, width: 1440, sample_aspect_ratio: "4:3" }, SOUND]),
        "C:\\3.mpg": film([{ ...PICTURE, width: 720, height: 576, sample_aspect_ratio: "16:15" }, SOUND]),
        "C:\\4.mp4": film([{ ...PICTURE, side_data_list: [{ rotation: -90 }] }, SOUND]),
    };
    const { glint, asked } = await openDesk({ files });
    await (await glint.run(JOIN, ...Object.keys(files))).press("Join");
    const sizes = valueOf(asked[0].args, "-filter_complex").match(/(?<=scale=)\d+:\d+/g);
    assert.deepEqual(sizes, ["1920:1080", "1920:1080", "1440:1080", "608:1080"]);
});

test("nothing of a whole file is cut off when it is longer than it says", async () => {
    const files = { "C:\\1.mp4": minute, "C:\\2.mp4": film([{ ...PICTURE, width: 640 }, SOUND]) };
    const { glint, asked } = await openDesk({ files });
    await (await glint.run(JOIN, ...Object.keys(files))).press("Join");
    assert.ok(!asked[0].args.includes("-to"));
});

test("what is lost by that is said: subtitles, and the light of a video in HDR beside others", async () => {
    const bright = { ...PICTURE, codec_name: "hevc", pix_fmt: "yuv420p10le", color_transfer: "arib-std-b67" };
    const files = {
        "C:\\1.mkv": film([bright, { codec_type: "subtitle", codec_name: "subrip" }]),
        "C:\\2.mkv": film([PICTURE]),
    };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(JOIN, ...Object.keys(files));
    assert.ok(page.texts.includes("The subtitles can't come along then"));
    await page.press("Join");
    const [first, second] = valueOf(asked[0].args, "-filter_complex").split(";");
    assert.match(first, /tonemap/);
    assert.ok(!second.includes("tonemap"));
});

test("videos that are all in HDR stay so", async () => {
    const bright = { ...PICTURE, codec_name: "hevc", pix_fmt: "yuv420p10le", color_transfer: "smpte2084" };
    const files = { "C:\\1.mp4": film([bright]), "C:\\2.mp4": film([{ ...bright, width: 1280, height: 720 }]) };
    const { glint, asked } = await openDesk({ files });
    await (await glint.run(JOIN, ...Object.keys(files))).press("Join");
    const [{ args }] = asked;
    assert.ok(!valueOf(args, "-filter_complex").includes("tonemap"));
    assert.deepEqual(streamsIn(asked[0]), ["[v] libx265"]);
    assert.deepEqual([valueOf(args, "-pix_fmt:v:0"), valueOf(args, "-tag:v:0")], ["yuv420p10le", "hvc1"]);
});

test("sounds of different kinds are joined in the shape of the first, and keep their language", async () => {
    const english = { ...SOUND, tags: { language: "eng" } };
    const files = {
        "C:\\1.m4a": film([{ ...english, channels: 6 }]),
        "C:\\2.mp3": film([{ ...english, codec_name: "mp3", sample_rate: "44100", channels: 1 }]),
    };
    const { glint, asked } = await openDesk({ files });
    await (await glint.run(JOIN, ...Object.keys(files))).press("Join");
    const [{ args }] = asked;
    assert.deepEqual(valueOf(args, "-filter_complex").split(";"), [
        "[0:0]aformat=sample_rates=48000:channel_layouts=5.1[a0_0]",
        "[1:0]aformat=sample_rates=48000:channel_layouts=5.1[a1_0]",
        "[a0_0][a1_0]concat=n=2:v=0:a=1[a0]",
    ]);
    assert.deepEqual(streamsIn(asked[0]), ["[a0] aac"]);
    assert.equal(valueOf(args, "-metadata:s:a:0"), "language=eng");
    assert.ok(glint.paths.includes("C:\\1 joined.m4a"));
});

test("sounds are joined by an ffmpeg that can't write a video, and one that is broken is tried only once", async () => {
    const files = {
        "C:\\1.mp3": film([{ ...SOUND, codec_name: "mp3" }]),
        "C:\\2.wav": film([{ ...SOUND, codec_name: "pcm_s16le" }]),
    };
    const { glint, asked } = await openDesk({ files, encoders: [] });
    await (await glint.run(JOIN, ...Object.keys(files))).press("Join");
    assert.deepEqual(asked.map(streamsIn), [["[a0] libmp3lame"]]);
    assert.ok(glint.paths.includes("C:\\1 joined.mp3"));

    const encoders = ["h264_nvenc", "libx264"];
    const broken = await openDesk({ files, encoders, makes: () => ({ errors: "Invalid data found", code: 1 }) });
    const page = await broken.glint.run(JOIN, ...Object.keys(files));
    await page.press("Join");
    assert.match(wrongOn(page).join(), /^1\.mp3: It is broken/);
    assert.equal(broken.asked.length, 1);
});

test("own chapters stay when the files don't become chapters", async () => {
    const own = film([SOUND], { chapters: [{ from: 0, to: 60, title: "Own" }] });
    const { glint, asked } = await openDesk({ files: { "C:\\1.m4b": own, "C:\\2.m4b": own } });
    const page = await glint.run(JOIN, "C:\\1.m4b", "C:\\2.m4b");
    assert.equal(page.fields.hasChapters, false);
    await page.press("Join");
    const chapters = asked[0].args.find((arg) => arg.startsWith("data:")) ?? "";
    assert.deepEqual(chapters.match(/title=.*/g), ["title=Own", "title=Own"]);
});

test("what can't be joined is said at once", async () => {
    const small = film([{ ...PICTURE, width: 640 }]);
    const files = Object.fromEntries(
        Array.from({ length: 31 }, (_, at) => [`C:\\${at}.mp4`, at === 0 ? small : minute]),
    );
    const { glint } = await openDesk({ files: { ...files, "C:\\a.mp3": film([SOUND]) } });
    await assert.rejects(glint.run(JOIN, "C:\\0.mp4", "C:\\a.mp3"), /Choose only videos or only sounds/);
    const page = await glint.run(JOIN, ...Object.keys(files));
    assert.ok(page.texts.includes("At most 30 files that differ can be joined at once"));
    await assert.rejects(page.press("Join"), /can't be pressed/);
});
