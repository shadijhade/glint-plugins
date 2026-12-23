// Tests "What is in it…".

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { film, openDesk, PICTURE, SOUND, streamsIn, valueOf, valuesOf, wrongOn } from "./desk.ts";
// As ffprobe 9 wrote it, of six seconds that `ffmpeg -f lavfi -i testsrc2 -f lavfi -i sine` made to look like a phone's:
// ffprobe -v error -print_format json -show_data_hash md5 -show_format -show_streams -show_chapters phone.mov
import phone from "./phone.json" with { type: "json" };

const ABOUT = "What is in it…";

/** The rows of each table on a page. */
const tablesOn = ({ blocks }: Page) => blocks.flatMap(({ table }) => (table ? [table.rows] : []));

test("a phone's video is told in plain names: upright, in HDR, by whom and where", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\phone.mov": JSON.stringify(phone) } });
    const page = await glint.run(ABOUT, "C:\\phone.mov");
    assert.equal(page.title, "phone.mov");
    assert.equal(page.facts.Length, "0:06.006");
    const [streams, tags] = tablesOn(page);
    assert.deepEqual(streams, [
        ["Picture", "H.265", "1080 × 1920, 29.97 pictures a second, 10 bits, HLG", "3,865 kbit/s"],
        ["Sound", "AAC", "Mono, 44.1 kHz", "70 kbit/s"],
    ]);
    assert.deepEqual(tags, [
        ["Device", "iPhone 15", "Device"],
        ["Place", "52.5163, 13.3777", "Place"],
        ["Maker of the device", "Apple", "Device"],
        ["Program", "Lavf63.1.102", null],
    ]);
    assert.deepEqual(page.texts, ["It says where it was recorded"]);
    await page.press("Save a copy without tags");
    // Its H.265 has to keep the name by which Apple's players and Windows' know it.
    assert.equal(valueOf(asked[0].args, "-tag:v:0"), "hvc1");
});

const tagged = film(
    [
        { ...PICTURE, tags: { creation_time: "2026-12-05T10:11:12.000000Z", handler_name: "Core Media Video" } },
        { ...SOUND, tags: { language: "eng" } },
        { ...SOUND, tags: { language: "deu", title: "Dubbed" } },
        { codec_type: "subtitle", codec_name: "subrip", tags: { language: "fra" } },
        { codec_type: "attachment", codec_name: "ttf", tags: { filename: "a.ttf", mimetype: "font/ttf" } },
    ],
    {
        format: "matroska,webm",
        tags: { ARTIST: "Ann", creation_time: "2026-12-05T10:11:12.000000Z" },
        chapters: [
            { from: 0, to: 20, title: "Beginning" },
            { from: 20, to: 60, title: "The rest" },
        ],
    },
);

test("languages, names, fonts and chapters are shown, and what stands there twice only once", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mkv": tagged } });
    const [streams, chapters, tags] = tablesOn(await glint.run(ABOUT, "C:\\a.mkv"));
    assert.deepEqual(
        streams.map(([what, , , language, name]: string[]) => [what, language, name]),
        [
            ["Picture", null, null],
            ["Sound", "English", null],
            ["Sound", "German", "Dubbed"],
            ["Subtitles", "French", null],
            ["Enclosed file", null, "a.ttf"],
        ],
    );
    assert.deepEqual(chapters, [
        ["Beginning", "0:00", "0:20"],
        ["The rest", "0:20", "1:00"],
    ]);
    assert.deepEqual(tags, [
        ["Artist", "Ann", "Person"],
        ["Made at", { date: Date.UTC(2026, 11, 5, 10, 11, 12) }, "Time"],
    ]);
});

test("in a copy of an AVI, a sound that would play too fast there is encoded anew", async () => {
    const files = { "C:\\a.avi": film([PICTURE, SOUND, { ...SOUND, codec_name: "mp3" }], { tags: { artist: "Ann" } }) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(ABOUT, "C:\\a.avi");
    await page.press("Save a copy without tags");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 libmp3lame", "0:2 copy"]);
});

test("a copy without tags keeps the languages, and the names without which fonts can't be written", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mkv": tagged } });
    const page = await glint.run(ABOUT, "C:\\a.mkv");
    await page.press("Save a copy without tags");
    assert.ok(glint.paths.includes("C:\\a without tags.mkv"));
    const [{ args }] = asked;
    assert.deepEqual(valuesOf(args, "-map_metadata"), ["-1", "-1"]);
    const kept = [
        "language=eng",
        "language=deu",
        "title=Dubbed",
        "language=fra",
        "filename=a.ttf",
        "mimetype=font/ttf",
    ];
    assert.deepEqual(valuesOf(args, "-metadata:s:"), kept);
    // Without this, ffmpeg writes its own name into it.
    assert.equal(valueOf(args, "-fflags"), "+bitexact");
    const names = args.filter((arg) => arg.startsWith("-c:"));
    assert.deepEqual(names, ["-c:v:0", "-c:a:0", "-c:a:1", "-c:s:0", "-c:t:0"]);
    assert.deepEqual(page.notices, ["The file is made"]);
});

test("what a camera writes all along can say where it was, so the person hears of it and a copy goes without", async () => {
    const files = {
        "C:\\dive.mp4": film([
            PICTURE,
            SOUND,
            { codec_type: "data", codec_name: "bin_data", codec_tag_string: "gpmd" },
        ]),
        "C:\\flight.mp4": film([
            PICTURE,
            SOUND,
            { codec_type: "subtitle", codec_name: "mov_text", tags: { handler_name: "DJI.Subtitle" } },
        ]),
    };
    const { glint, asked } = await openDesk({ files });
    for (const path of Object.keys(files)) {
        const page = await glint.run(ABOUT, path);
        assert.deepEqual(page.texts, ["Its camera wrote more into it. That can say where it was recorded"]);
        await page.press("Save a copy without tags");
    }
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 copy", "0:1 copy"],
        ["0:0 copy", "0:1 copy"],
    ]);
});

test("the tags of an Ogg are found, though they belong to its sound", async () => {
    const song = film([{ ...SOUND, codec_name: "vorbis", tags: { title: "Song", artist: "Bob" } }], { format: "ogg" });
    const { glint } = await openDesk({ files: { "C:\\song.ogg": song } });
    const [, tags] = tablesOn(await glint.run(ABOUT, "C:\\song.ogg"));
    assert.deepEqual(tags, [
        ["Title", "Song", null],
        ["Artist", "Bob", "Person"],
    ]);
});

test("several files stand in one table, and each opens to all that is in it", async () => {
    // The pixels of a DVD are wider than high.
    const disc = film([
        { ...PICTURE, codec_name: "mpeg2video", width: 720, height: 576, sample_aspect_ratio: "64:45" },
    ]);
    const files = { "C:\\a.mkv": tagged, "C:\\b.mpg": disc, "C:\\c.mp4": "not a video", "C:\\d.mkv": tagged };
    const { glint } = await openDesk({ files });
    const page = await glint.run(ABOUT, ...Object.keys(files));
    assert.equal(page.title, "What is in 3 files");
    assert.deepEqual(
        page.rows.map(([name, , , size, kind, , tells]) => [name, size, kind, tells?.chip]),
        [
            ["a.mkv", "1920 × 1080", "H.264", "Person, Time"],
            ["b.mpg", "1024 × 576", "MPEG-2", undefined],
            ["d.mkv", "1920 × 1080", "H.264", "Person, Time"],
        ],
    );
    const broken = "It is broken, or only a part of it is there, as after a download that was cut off";
    assert.deepEqual(wrongOn(page), [`c.mp4: ${broken}`]);
    await page.open(0);
    assert.equal(page.title, "a.mkv");
    await page.press("All files");
    assert.equal(page.title, "What is in 3 files");
    // One of them has no tags.
    await page.press("Save 2 copies without tags");
    assert.deepEqual(glint.paths.slice(4), ["C:\\a without tags.mkv", "C:\\d without tags.mkv"]);
});
