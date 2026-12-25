// Tests "Sound…".

import assert from "node:assert/strict";
import { test } from "node:test";
import { film, openDesk, pathsIn, PICTURE, SOUND, streamsIn, valueOf, valuesOf, wrongOn, type Asked } from "./desk.ts";

const TITLE = "Sound…";
const minute = film([PICTURE, SOUND]);
const song = film([{ ...SOUND, codec_name: "mp3" }]);

test("each sound becomes a file of the type that takes it as it is, and its language tells it apart", async () => {
    const dubbed = film([
        PICTURE,
        { ...SOUND, codec_name: "opus", tags: { language: "eng" } },
        { ...SOUND, codec_name: "ac3", channels: 6, channel_layout: "5.1(side)", tags: { language: "deu" } },
        { ...SOUND, codec_name: "pcm_s16le" },
        { ...SOUND, codec_name: "truehd" },
    ]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mkv": dubbed, "C:\\b.mp4": minute } });
    const page = await glint.run(TITLE, "C:\\a.mkv", "C:\\b.mp4");
    assert.deepEqual(
        page.rows.map(([, kind, speakers]) => `${kind}, ${speakers}`),
        ["Opus, Stereo", "Dolby Digital, 5.1", "Uncompressed, Stereo", "Dolby TrueHD, Stereo", "AAC, Stereo"],
    );
    await page.press("Take out");
    const made = ["a English.opus", "a German.ac3", "a 3.wav", "a 4.mka", "b.m4a"];
    assert.deepEqual(
        glint.paths.slice(2),
        made.map((name) => `C:\\${name}`),
    );
    assert.deepEqual(asked.flatMap(streamsIn), ["0:1 copy", "0:2 copy", "0:3 copy", "0:4 copy", "0:1 copy"]);
});

test("one sound of a video that can't be taken out is named, and only that one is tried again", async () => {
    let isBroken = true;
    const makes = ({ args }: Asked) =>
        isBroken && args.includes("0:1") ? { errors: "Invalid data found when processing input", code: 1 } : {};
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": film([PICTURE, SOUND, SOUND]) }, makes });
    const page = await glint.run(TITLE, "C:\\a.mp4");
    await page.press("Take out");
    assert.match(wrongOn(page).join(), /^a\.mp4: It is broken/);
    assert.ok(page.texts.includes("1 of 2 files are made"));
    assert.deepEqual([page.notices, page.isOpen], [[], true]);
    isBroken = false;
    await page.press("Take out");
    assert.deepEqual(asked.flatMap(streamsIn), ["0:1 copy", "0:2 copy", "0:1 copy"]);
    assert.deepEqual([page.notices, page.isOpen], [["2 files are made"], false]);
});

test("a language that can't be in the name of a file doesn't keep a sound from being taken out", async () => {
    const languages = ["en/US", "..\\..\\French", 'English: "Director"\n', "???", "long ".repeat(1_000)];
    const video = film([PICTURE, ...languages.map((language) => ({ ...SOUND, tags: { language } }))]);
    const { glint } = await openDesk({ files: { "C:\\Films\\a.mp4": video } });
    const page = await glint.run(TITLE, "C:\\Films\\a.mp4");
    await page.press("Take out");
    const made = ["a en US", "a .. .. French", "a English Director", "a 4", `a ${"long ".repeat(8).trim()}`];
    assert.deepEqual(
        glint.paths.slice(1),
        made.map((name) => `C:\\Films\\${name}.m4a`),
    );
});

test("as an MP3, only the sounds that are none yet are encoded", async () => {
    const files = { "C:\\a.mp4": minute, "C:\\b.avi": film([PICTURE, { ...SOUND, codec_name: "mp3" }]) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(TITLE, ...Object.keys(files));
    await page.fill("kind", "mp3");
    await page.press("Take out");
    assert.deepEqual(asked.flatMap(streamsIn), ["0:1 libmp3lame", "0:1 copy"]);
    assert.deepEqual(glint.paths.slice(2), ["C:\\a.mp3", "C:\\b.mp3"]);
});

test("of videos without a sound the page only says how one comes in", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": film([PICTURE]), "C:\\b.mp4": film([PICTURE]) } });
    const page = await glint.run(TITLE, "C:\\a.mp4");
    assert.deepEqual(page.texts, [
        "There is no sound in it. To put one in, choose it together with a file of sound, and then this command",
    ]);
    assert.deepEqual([Object.keys(page.fields), page.buttons], [[], []]);
    const both = await glint.run(TITLE, "C:\\a.mp4", "C:\\b.mp4");
    assert.match(both.texts[0], /^There is no sound in them\. To put one in, choose them together/);
});

test("without its sound, a video keeps all else as it is", async () => {
    const video = film([PICTURE, SOUND, SOUND, { codec_type: "subtitle", codec_name: "mov_text" }]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": video } });
    const page = await glint.run(TITLE, "C:\\a.mp4");
    await page.fill("deed", "remove");
    await page.press("Take away");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:3 copy"]);
    assert.ok(glint.paths.includes("C:\\a silent.mp4"));
});

test("another sound is put in the place of a video's own, over and over until the video ends", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": minute, "C:\\song.mp3": song } });
    const page = await glint.run(TITLE, "C:\\a.mp4", "C:\\song.mp3");
    assert.equal(page.fields.deed, "add");
    await page.fill("volume", 50);
    await page.press("Put in");
    const [{ args }] = asked;
    assert.deepEqual(pathsIn(args), ["C:\\a.mp4", "C:\\song.mp3"]);
    assert.deepEqual([valueOf(args, "-stream_loop"), valueOf(args, "-t")], ["-1", "60"]);
    assert.equal(valueOf(args, "-filter_complex"), "[1:0]volume=0.5[sound]");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "[sound] aac"]);
    assert.equal(valueOf(args, "-ac:a:0"), "2");
});

test("another sound stands before the fonts for subtitles, as ffmpeg can't write one behind them", async () => {
    const video = film([
        PICTURE,
        SOUND,
        { codec_type: "subtitle", codec_name: "ass" },
        { codec_type: "attachment", codec_name: "ttf" },
    ]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mkv": video, "C:\\song.mp3": song } });
    const page = await glint.run(TITLE, "C:\\a.mkv", "C:\\song.mp3");
    await page.press("Put in");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:2 copy", "[sound] aac", "0:3 copy"]);
});

test("it can be mixed with the video's own sound, unless there is none", async () => {
    const files = { "C:\\a.mp4": minute, "C:\\b.mp4": film([PICTURE]), "C:\\1.mp3": song, "C:\\2.mp3": song };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(TITLE, ...Object.keys(files));
    await page.fill("song", 1);
    await page.fill("own", "mixed");
    await page.press("Put in");
    const graphs = asked.map(({ args }) => valueOf(args, "-filter_complex"));
    assert.match(graphs[0], /^\[0:1\]apad\[own\];\[1:0\]volume=1,apad\[other\];\[own\]\[other\]amix/);
    assert.equal(graphs[1], "[1:0]volume=1[sound]");
    assert.deepEqual(pathsIn(asked[0].args), ["C:\\a.mp4", "C:\\2.mp3"]);
});

test("without another sound, it says how to choose one", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute } });
    const page = await glint.run(TITLE, "C:\\a.mp4");
    await page.fill("deed", "add");
    assert.deepEqual(page.texts, ["Choose the video and the other sound together, and then this command"]);
    await assert.rejects(page.press("Put in"), /can't be pressed/);
});

/** What ffmpeg's `loudnorm` says at the end of all else, when it has measured a sound. */
const measured = (loudness: string, range = "13.10") => `size=N/A time=00:00:30.00 bitrate=N/A speed= 300x
[Parsed_loudnorm_0 @ 000001d4a4f1c0c0]
{
	"input_i" : "${loudness}",
	"input_tp" : "-31.82",
	"input_lra" : "${range}",
	"input_thresh" : "-61.92",
	"output_i" : "-14.42",
	"output_tp" : "-1.50",
	"output_lra" : "2.60",
	"output_thresh" : "-24.68",
	"normalization_type" : "dynamic",
	"target_offset" : "0.42"
}
`;

test("a sound is measured first, and then made louder by the same from its beginning to its end", async () => {
    const commands: string[][] = [];
    const makes = ({ args }: Asked) => {
        commands.push(args);
        return { errors: measured("-51.75") };
    };
    const { glint, asked } = await openDesk({ files: { "C:\\talk.mp4": minute }, makes });
    const page = await glint.run(TITLE, "C:\\talk.mp4");
    await page.fill("deed", "level");
    await page.fill("loudness", -16);
    await page.press("Make as loud");
    const [measuring] = commands;
    assert.deepEqual(measuring.slice(measuring.indexOf("-i")), [
        ...["-i", "C:\\talk.mp4", "-map", "0:1"],
        ...["-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
    ]);
    const filter =
        "loudnorm=I=-16:TP=-1.5:LRA=13.1:measured_I=-51.75:measured_TP=-31.82:measured_LRA=13.10:measured_thresh=-61.92" +
        ":linear=true";
    // After that filter it would have four times as many samples. An encoder that can't have as many as before takes
    // less.
    assert.equal(valueOf(asked[0].args, "-filter:a:0"), `${filter},aresample=48000`);
    assert.ok(!asked[0].args.includes("-ar:a:0"));
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 aac"]);
});

test("quiet and loud parts stay as far apart as they are, as long as ffmpeg can do that", async () => {
    const kept: string[] = [];
    for (const range of ["3.00", "13.10", "25.00"]) {
        const makes = () => ({ errors: measured("-20.00", range) });
        const { glint, asked } = await openDesk({ files: { "C:\\a.mp3": song }, makes });
        // Nothing else can be done with a sound that is no video's.
        await (await glint.run(TITLE, "C:\\a.mp3")).press("Make as loud");
        kept.push(valueOf(asked[0].args, "-filter:a:0").split(":")[2]);
    }
    assert.deepEqual(kept, ["LRA=11", "LRA=13.1", "LRA=20"]);
});

test("silence can't be made louder. In a file with other sounds it stays, and one that has no other is named", async () => {
    const files = { "C:\\a.mp4": film([PICTURE, SOUND, SOUND]), "C:\\b.mp3": song };
    const makes = ({ args }: Asked) => ({ errors: measured(args.includes("0:1") ? "-20.00" : "-inf") });
    const { glint, asked } = await openDesk({ files, makes });
    const page = await glint.run(TITLE, "C:\\a.mp4", "C:\\b.mp3");
    await page.fill("deed", "level");
    await page.press("Make as loud");
    const filters = valuesOf(asked[0].args, "-filter:a:");
    assert.match(filters[0], /measured_I=-20\.00/);
    assert.equal(filters[1], "anull");
    assert.deepEqual(wrongOn(page), ["b.mp3: There is only silence in it"]);
});

test("a sound begins later or earlier without being encoded", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": minute } });
    for (const later of [0.5, -1.25]) {
        const page = await glint.run(TITLE, "C:\\a.mp4");
        await page.fill("deed", "shift");
        await assert.rejects(page.press("Move"), /can't be pressed/);
        await page.fill("later", later);
        await page.press("Move");
    }
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 copy", "1:1 copy"],
        ["0:0 copy", "1:1 copy"],
    ]);
    // The file is read twice: once for all that stays, and once for its sound.
    assert.deepEqual(
        asked.map(({ args }) => pathsIn(args)),
        [
            ["C:\\a.mp4", "C:\\a.mp4"],
            ["C:\\a.mp4", "C:\\a.mp4"],
        ],
    );
    assert.equal(valueOf(asked[0].args, "-itsoffset"), "0.5");
    assert.equal(valueOf(asked[1].args, "-ss"), "1.25");
});

test("an AVI can't say that its sound begins later, so silence is put before it", async () => {
    const files = { "C:\\a.avi": film([{ ...PICTURE, codec_name: "mpeg4" }, SOUND], { format: "avi" }) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(TITLE, "C:\\a.avi");
    await page.fill("deed", "shift");
    await page.fill("later", 0.5);
    await page.press("Move");
    assert.equal(valueOf(asked[0].args, "-filter:a:0"), "adelay=500:all=1");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 libmp3lame"]);
});
