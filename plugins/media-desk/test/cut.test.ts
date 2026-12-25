// Tests "Cut…".

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "glint/test";
import { moved, restOf } from "../making/parts.ts";
import { secondIn, timeText } from "../pages/times.ts";
import { film, openDesk, PICTURE, SOUND, streamsIn, valueOf, valuesOf, type Asked } from "./desk.ts";

const CUT = "Cut…";
const minute = film([PICTURE, SOUND]);

/** The lines of a list for ffmpeg, without the first, which is always the same. */
const listIn = (input = "") => input.split("\n").slice(1);

test("without loss, a part begins at the key frame before it, and the person hears where that is", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": minute }, keys: [0, 8, 16] });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await page.fill("from time", "0:10.5");
    await page.fill("to time", "20");
    assert.deepEqual(page.texts, [
        "Without loss, a video can only begin with certain pictures. This one begins at 0:08, 2.5 s earlier",
    ]);
    await page.press("Cut");
    assert.deepEqual(listIn(asked[0].input), ["file 'C:\\a.mp4'", "inpoint 8.000500", "outpoint 20.000000"]);
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 copy"]);
    assert.ok(glint.paths.includes("C:\\a cut.mp4"));
});

test("a video from a camcorder has no index and a clock of its own, and is cut in the same way", async () => {
    const files = { "C:\\a.mts": film([SOUND, PICTURE], { start: 1.4 }) };
    const { glint, asked } = await openDesk({ files, keys: [0, 8, 16], hasIndex: false });
    const page = await glint.run(CUT, "C:\\a.mts");
    await page.fill("from time", "14");
    await page.fill("to time", "20");
    assert.match(page.texts[0], /This one begins at 0:08, 6 s earlier/);
    await page.press("Cut");
    // ffmpeg finds places only roughly there, so it begins a little before. The list has the moments of the file's clock.
    assert.deepEqual(listIn(asked[0].input).slice(1), ["inpoint 9.300000", "outpoint 21.400000"]);
    // The sound from before the first picture is left out, or it would be too late for the picture.
    assert.match(valueOf(asked[0].args, "-bsf:a:0"), /if\(lt\(\(dts\+d\)\*tb,0\.100000\)\+/);
});

test("the key frames of an AVI are found, though it only says when a picture is to be read", async () => {
    const video = film([PICTURE, { ...SOUND, codec_name: "mp3" }], { format: "avi" });
    const { glint, asked } = await openDesk({ files: { "C:\\a.avi": video }, keys: [0, 8, 16] });
    const page = await glint.run(CUT, "C:\\a.avi");
    await page.fill("from time", "14");
    assert.match(page.texts[0], /This one begins at 0:08, 6 s earlier/);
    await page.press("Cut");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 copy"]);
});

test("a sound that ffmpeg can't copy into an AVI is encoded anew there, which the person reads", async () => {
    const files = { "C:\\a.avi": film([PICTURE, SOUND], { format: "avi" }) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CUT, "C:\\a.avi");
    await page.fill("to time", "14");
    assert.deepEqual(page.texts, ["The sound is encoded anew, as ffmpeg can't copy this kind into an AVI"]);
    await page.press("Cut");
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 libmp3lame"]);
});

test("a cut without loss leaves out what is from before it, and takes tags, cover and chapters from the file", async () => {
    const cover = { codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } };
    const chapters = [{ from: 0, to: 60, title: "All" }];
    const files = { "C:\\a.m4b": film([SOUND, cover], { chapters }) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CUT, "C:\\a.m4b");
    await page.fill("from time", "30");
    await page.press("Cut");
    const text = ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=30000\ntitle=All";
    const [{ args }] = asked;
    assert.deepEqual(args.slice(args.indexOf("-f"), -1), [
        ...["-f", "concat", "-safe", "0", "-protocol_whitelist", "file,pipe,fd", "-i", "pipe:0"],
        ...["-i", "C:\\a.m4b"],
        ...["-f", "ffmetadata", "-i", `data:text/plain,${text}`, "-map_chapters", "2"],
        ...["-map", "0:0", "-c:a:0", "copy", "-bsf:a:0"],
        "noise=drop='if(lt((dts+d)*tb,0.000000)+ld(1)*lt(dts,ld(0)),1,0*st(0,dts)*st(1,1))'",
        ...["-map", "1:1", "-c:v:0", "copy", "-disposition:v:0", "attached_pic"],
        ...["-movflags", "+faststart", "-map_metadata", "1:g"],
        ...["-copyts", "-avoid_negative_ts", "make_zero"],
    ]);
    assert.equal(asked[0].input?.split("\n")[0], "ffconcat version 1.0");
});

test("a part can begin with the next key frame instead of the one before it", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute }, keys: [0, 8, 16] });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await page.fill("from time", "10");
    await page.press("Begin at the next lossless point");
    assert.equal(page.fields["from time"], "0:16");
    assert.deepEqual(page.texts, []);
    await page.fill("from time", "17");
    await assert.rejects(page.press("Begin at the next lossless point"), /There is none after that/);
});

test("exactly as it is set, a part is encoded anew", async () => {
    const video = film([PICTURE, SOUND], { chapters: [{ from: 0, to: 60, title: "All" }] });
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": video }, keys: [0, 8] });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await page.fill("from time", "10.5");
    await page.fill("to time", "20");
    await page.fill("how", "anew");
    assert.deepEqual(page.texts, []);
    await page.press("Cut");
    const [{ args }] = asked;
    assert.deepEqual([valueOf(args, "-ss"), valueOf(args, "-to")], ["10.5", "20"]);
    assert.deepEqual(streamsIn(asked[0]), ["0:0 libx264", "0:1 aac"]);
    // The chapters are the third input, after the video and all else of its file.
    assert.deepEqual(valuesOf(args, "-i").slice(0, 2), ["C:\\a.mp4", "C:\\a.mp4"]);
    assert.equal(valueOf(args, "-map_chapters"), "2");
});

test("what is encoded anew stays of its type, unless nobody would write such a file today", async () => {
    const vp9 = { ...PICTURE, codec_name: "vp9" };
    const files = { "C:\\a.webm": film([vp9]), "C:\\b.wmv": film([{ ...PICTURE, codec_name: "wmv3", width: 641 }]) };
    const { glint, asked } = await openDesk({ files, encoders: ["libvpx-vp9", "h264_nvenc", "libx264"] });
    for (const path of Object.keys(files)) {
        const page = await glint.run(CUT, path);
        await page.fill("how", "anew");
        await page.fill("to time", "10");
        await page.press("Cut");
        assert.ok(!page.isOpen);
    }
    assert.deepEqual(glint.paths.slice(2), ["C:\\a cut.webm", "C:\\b cut.mp4"]);
    assert.deepEqual(asked.flatMap(streamsIn), ["0:0 libvpx-vp9", "0:0 h264_nvenc"]);
    // No H.264 has an odd number of columns or lines.
    assert.equal(valueOf(asked[1].args, "-filter:v:0"), "crop=trunc(iw/2)*2:trunc(ih/2)*2");
});

test("a WMV is always cut exactly, as ffmpeg finds none of the pictures that it could begin with", async () => {
    const files = { "C:\\a.wmv": film([PICTURE, SOUND], { format: "asf" }) };
    const { glint, asked } = await openDesk({ files, keys: [0, 8, 16] });
    const page = await glint.run(CUT, "C:\\a.wmv");
    assert.equal(page.fields.how, "anew");
    await assert.rejects(page.fill("how", "copied"));
    await page.fill("from time", "10");
    assert.deepEqual(page.texts, []);
    await page.press("Cut");
    assert.deepEqual([valueOf(asked[0].args, "-ss"), ...streamsIn(asked[0])], ["10", "0:0 libx264", "0:1 aac"]);
});

test("a camcorder's video is read from before a part, as ffmpeg may find no key frame at its beginning", async () => {
    const files = { "C:\\a.mts": film([PICTURE, SOUND], { format: "mpegts", start: 1.4 }) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CUT, "C:\\a.mts");
    await page.fill("how", "anew");
    await page.fill("from time", "10.5");
    await page.fill("to time", "20");
    await page.press("Cut");
    const [{ args }] = asked;
    assert.deepEqual([valueOf(args, "-ss"), valueOf(args, "-to")], ["5.5", "20"]);
    const graph = valueOf(args, "-filter_complex");
    assert.match(graph, /\[0:0\]trim=5:14\.5,setpts=PTS-5\/TB,/);
    assert.match(graph, /\[0:1\]atrim=5:14\.5,asetpts=PTS-5\/TB,/);
});

test("several parts in one file have no subtitles when they are encoded anew, which the person hears", async () => {
    const files = { "C:\\a.mkv": film([PICTURE, SOUND, { codec_type: "subtitle", codec_name: "subrip" }]) };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CUT, "C:\\a.mkv");
    await page.fill("how", "anew");
    await page.fill("to time", "10");
    assert.deepEqual(page.texts, []);
    await page.press("Another part");
    await page.fill("from time", "50");
    assert.deepEqual(page.texts, ["The subtitles can't come along when several parts become one file"]);
    await page.press("Cut");
    assert.deepEqual(streamsIn(asked[0]), ["[v] libx264", "[a0] aac"]);
    // To look for the beginning of a file can lead behind it.
    assert.deepEqual(valuesOf(asked[0].args, "-ss"), ["50"]);
});

test("a part can begin and end at the pictures along the video, and be moved by one picture", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute } });
    const page = await glint.run(CUT, "C:\\a.mp4");
    assert.deepEqual(
        page.tiles.map(({ title }) => title),
        ["0:06", "0:18", "0:30", "0:42", "0:54"],
    );
    await assert.rejects(page.press("Begin here"), /can't be pressed/);
    await page.tick(1);
    await page.press("Begin here");
    await page.tick(3);
    await page.press("End here");
    await page.press("Begin later");
    await page.press("End earlier");
    // One of 30 pictures a second.
    assert.deepEqual([page.fields["from time"], page.fields["to time"]], ["0:18.033", "0:41.967"]);
    const ends = page.blocks.flatMap(({ columns }) => columns ?? []).flatMap(([{ picture }]) => picture.at);
    // The last picture of a part is the one before its end.
    assert.deepEqual(ends, [18.033, 41.967 - 1 / 30]);
});

test("a right click on a picture along the video has the part begin or end there, whichever is ticked", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute } });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await page.tick(4);
    assert.deepEqual(page.menu(1), ["Begin here", "End here"]);
    await page.choose("Begin here", 1);
    await page.choose("End here", 3);
    assert.deepEqual([page.fields["from time"], page.fields["to time"]], ["0:18", "0:42"]);
});

test("several parts become one file, or one each", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp3": film([SOUND]) } });
    const page = await glint.run(CUT, "C:\\a.mp3");
    await page.fill("to time", "10");
    await page.press("Another part");
    await page.fill("from time", "50");
    assert.deepEqual(
        page.rows.map(([, from, to]) => `${from} to ${to}`),
        ["0:00 to 0:10", "0:50 to 1:00"],
    );
    await page.fill("keeps", "each");
    await page.press("Cut");
    assert.deepEqual(glint.paths, ["C:\\a.mp3", "C:\\a part 1.mp3", "C:\\a part 2.mp3"]);
    assert.deepEqual(
        asked.map(({ input }) => listIn(input).slice(1)),
        [["outpoint 10.000000"], ["inpoint 50.000000"]],
    );
});

test("each part has its row, which says where it really begins when nothing is encoded anew", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute }, keys: [0, 8, 16] });
    const page = await glint.run(CUT, "C:\\a.mp4");
    const table = () => page.blocks.find(({ table }) => table)?.table;
    await page.fill("from time", "10");
    await page.press("Another part");
    await page.fill("to time", "4");
    const parts = [
        [1, "0:10", "1:00", "0:50"],
        [2, "0:00", "0:04", "0:04"],
    ];
    assert.equal(table().columns[4].title, "Really begins");
    assert.deepEqual(table().rows, [
        [...parts[0], "0:08"],
        [...parts[1], "0:00"],
    ]);
    // What is left out has no beginning of its own.
    await page.fill("keeps", "rest");
    assert.deepEqual(table().rows, parts);
    await page.fill("keeps", "each");
    await page.fill("how", "anew");
    assert.deepEqual(table().rows, parts);
});

test("a part can be chosen in the table and removed, and the one before it is shown then", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp3": film([SOUND]) } });
    const page = await glint.run(CUT, "C:\\a.mp3");
    const shown = () => [page.rows.length, page.fields["from time"], page.fields["to time"]];
    await page.fill("to time", "10");
    await page.press("Another part");
    await page.fill("to time", "20");
    await page.press("Another part");
    assert.deepEqual(shown(), [3, "0:20", "1:00"]);
    await page.tick(1);
    assert.deepEqual(shown(), [3, "0:10", "0:20"]);
    await page.press("Remove this part");
    assert.deepEqual(shown(), [2, "0:00", "0:10"]);
    await page.fill("keeps", "each");
    await page.press("Remove this part");
    // One part can't be kept as several files.
    assert.deepEqual([page.fields["from time"], page.fields.keeps], ["0:20", "one"]);
    assert.ok(!page.buttons.includes("Remove this part"));
});

test("a part can be removed with a right click, and the fields stay with theirs", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp3": film([SOUND]) } });
    const page = await glint.run(CUT, "C:\\a.mp3");
    await page.fill("to time", "10");
    await page.press("Another part");
    await page.fill("to time", "20");
    await page.press("Another part");
    const shown = () => [page.rows.map(([, from]) => from), page.fields["from time"]];
    assert.deepEqual(shown(), [["0:00", "0:10", "0:20"], "0:20"]);
    await page.choose("Remove this part", 0);
    assert.deepEqual(shown(), [["0:10", "0:20"], "0:20"]);
    await page.choose("Remove this part", 1);
    assert.deepEqual(shown(), [[], "0:10"]);
});

test("a sound shows how loud it is, and what of it is chosen", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp3": film([SOUND]) } });
    const page = await glint.run(CUT, "C:\\a.mp3");
    await page.fill("from time", "15");
    await page.fill("to time", "45");
    const [{ steps }] = page.blocks.flatMap(({ picture }) => picture ?? []);
    const [{ put: all }, { put: part }] = steps;
    // All of it is pale, and what is chosen lies over that as it is.
    assert.deepEqual([all[3], part[0].steps, part[1]], [30, [{ crop: [400, 0, 800, 200] }], 400]);
});

test("a sound that can't be played is still cut, without its waves, and one without a length is broken", async () => {
    const files = { "C:\\a.mp3": film([SOUND]), "C:\\b.wav": film([SOUND], { seconds: 0 }) };
    const makes = ({ args }: Asked) => {
        if (args.includes("image2pipe")) return { errors: "Header missing", code: 69 };
        return { seconds: args.includes("null") ? 0 : 20 };
    };
    const { glint, asked } = await openDesk({ files, makes });
    const pictures = ({ blocks }: Page) => blocks.flatMap(({ picture }) => picture ?? []);
    const page = await glint.run(CUT, "C:\\a.mp3");
    assert.deepEqual(pictures(page), []);
    await page.fill("to time", "20");
    await page.press("Cut");
    assert.deepEqual([asked.flatMap(streamsIn), page.notices], [["0:0 copy"], ["The file is made"]]);
    const empty = await openDesk({ files, makes: () => ({ seconds: 0 }) });
    await assert.rejects(empty.glint.run(CUT, "C:\\b.wav"), /^Error: It is broken, or only a part of it is there/);
});

test("what stands before and behind a part is kept without it, and nothing of the part with it", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": minute }, keys: [0, 8, 16, 24] });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await page.fill("from time", "10");
    await page.fill("to time", "20");
    await page.fill("keeps", "rest");
    const text = "Without loss, a video can only begin with certain pictures. 4 s more are left out";
    assert.deepEqual(page.texts, [text]);
    // It can begin again right where the part ends.
    await page.fill("to time", "16");
    assert.deepEqual(page.texts, []);
    await page.fill("to time", "20");
    await page.press("Cut");
    const file = "file 'C:\\a.mp4'";
    assert.deepEqual(listIn(asked[0].input), [file, "outpoint 10.000000", file, "inpoint 24.000500"]);
});

test("the chapters that are in a part come along, from where it begins", async () => {
    const chapters = [
        { from: 0, to: 15, title: "One" },
        { from: 15, to: 30, title: "Two; or #2" },
        { from: 30, to: 60, title: "Three" },
    ];
    const { glint, asked } = await openDesk({ files: { "C:\\a.m4b": film([SOUND], { chapters, start: 2 }) } });
    const page = await glint.run(CUT, "C:\\a.m4b");
    await page.fill("from time", "10");
    await page.fill("to time", "25");
    await page.press("Another part");
    await page.fill("from time", "50");
    await page.press("Cut");
    const text = asked[0].args.find((arg) => arg.startsWith("data:")) ?? "";
    // The format has its own meaning for some signs.
    assert.deepEqual(text.match(/(START|END|title)=.*/g), [
        ...["START=0", "END=5000", "title=One"],
        ...["START=5000", "END=15000", "title=Two\\; or \\#2"],
        ...["START=15000", "END=25000", "title=Three"],
    ]);
});

test("more chapters than ffmpeg can be told of are lost, which the person hears before", async () => {
    const chapters = Array.from({ length: 600 }, (_, at) => ({
        from: at / 10,
        to: (at + 1) / 10,
        title: `Page ${at}`,
    }));
    const { glint, asked } = await openDesk({ files: { "C:\\a.m4b": film([SOUND], { chapters }) } });
    const page = await glint.run(CUT, "C:\\a.m4b");
    const text = "There are too many chapters for a new file. It gets none of them";
    assert.deepEqual(page.texts, [text]);
    await page.fill("to time", "10");
    assert.deepEqual(page.texts, []);
    await page.fill("to time", "59");
    assert.deepEqual(page.texts, [text]);
    await page.press("Cut");
    assert.equal(valueOf(asked[0].args, "-map_chapters"), "-1");
});

test("a name with quotes gets into the list as ffmpeg reads it", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\it's 100%.mp3": film([SOUND]) } });
    const page = await glint.run(CUT, "C:\\it's 100%.mp3");
    await page.fill("to time", "10");
    await page.press("Cut");
    assert.equal(listIn(asked[0].input)[0], "file 'C:\\it'\\''s 100%.mp3'");
});

test("there is nothing to cut as long as all of it is kept, and two files are too many", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute, "C:\\b.mp4": minute } });
    const page = await glint.run(CUT, "C:\\a.mp4");
    await assert.rejects(page.press("Cut"), /can't be pressed/);
    await assert.rejects(glint.run(CUT, "C:\\a.mp4", "C:\\b.mp4"), /Choose only one file to cut/);
});

test("the ends of a part never cross each other, nor leave the video", () => {
    const part = { from: 10, to: 20 };
    assert.deepEqual(moved(part, "from", 30, 60), { from: 30, to: 60 });
    assert.deepEqual(moved(part, "to", 5, 60), { from: 0, to: 5 });
    assert.deepEqual(moved(part, "from", -3, 60), { from: 0, to: 20 });
    assert.deepEqual(moved(part, "to", 99, 60), { from: 10, to: 60 });
    // No part is shorter than 0.05 seconds.
    assert.deepEqual(moved(part, "from", 99, 60), { from: 59.95, to: 60 });
    assert.deepEqual(moved(part, "from", 19.98, 60), { from: 19.98, to: 60 });
    assert.deepEqual(moved(part, "to", 10.02, 60), { from: 0, to: 10.02 });
});

test("what is left between parts is found when they overlap or stand in any order", () => {
    const parts = [
        { from: 40, to: 60 },
        { from: 0, to: 10 },
        { from: 5, to: 20 },
    ];
    assert.deepEqual(restOf(parts, 60), [{ from: 20, to: 40 }]);
    assert.deepEqual(restOf([{ from: 0, to: 60 }], 60), []);
});

test("moments are read as people type them, and a wrong one is answered with an example", () => {
    assert.deepEqual(["62.5", "1:02,5", " 0:01:02.5 ", "1:00:00"].map(secondIn), [62.5, 62.5, 62.5, 3_600]);
    assert.deepEqual([0, 62.5, 3_602, 59.9996].map(timeText), ["0:00", "1:02.5", "1:00:02", "1:00"]);
    for (const text of ["", "abc", "-5", "1:2:3:4"]) assert.throws(() => secondIn(text), /One looks like 1:02\.5/);
});
