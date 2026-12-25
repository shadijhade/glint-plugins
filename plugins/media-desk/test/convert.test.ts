// Tests "Convert…", and what all commands have in common: broken files, being stopped, and an ffmpeg that is missing.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type Page } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };
import { film, openDesk, pathsIn, PICTURE, SOUND, streamsIn, until, valueOf, wrongOn, type Asked } from "./desk.ts";

const CONVERT = "Convert…";
const minute = film([PICTURE, SOUND]);

/** What becomes of the picture, the sound and the subtitles of the files on a page. */
const fatesOn = (page: Page) => page.rows.map((row) => row.flatMap((cell) => (cell?.chip ? [cell.chip] : [])));

test("what fits into the new type is copied, and only the rest is encoded", async () => {
    const all = film([
        PICTURE,
        { ...SOUND, codec_name: "opus" },
        { codec_type: "subtitle", codec_name: "subrip" },
        { codec_type: "subtitle", codec_name: "hdmv_pgs_subtitle" },
        { codec_type: "attachment", codec_name: "ttf" },
    ]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mkv": all } });
    const page = await glint.run(CONVERT, "C:\\a.mkv");
    assert.deepEqual(fatesOn(page), [["Copied", "Converted", "Converted"]]);
    await page.press("Convert");
    // Pictures of letters can't become text, and an MP4 has no fonts.
    assert.deepEqual(streamsIn(asked[0]), ["0:0 copy", "0:1 aac", "0:2 mov_text"]);
    assert.ok(glint.paths.includes("C:\\a.mp4"));
    assert.deepEqual([page.notices, page.isOpen], [["The file is made"], false]);
});

test("an AVI doesn't say when the pictures of an H.264 are to be seen, so they can't be copied out of it", async () => {
    const files = {
        "C:\\a.avi": film([PICTURE, SOUND], { format: "avi" }),
        "C:\\b.avi": film([{ ...PICTURE, codec_name: "mpeg4" }, SOUND], { format: "avi" }),
    };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    await page.fill("target", "mkv");
    assert.deepEqual(fatesOn(page), [
        ["Converted", "Copied"],
        ["Copied", "Copied"],
    ]);
    await page.press("Convert");
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 libx264", "0:1 copy"],
        ["0:0 copy", "0:1 copy"],
    ]);
    // Those of a DivX are seen in the order in which they are read, so ffmpeg can add when.
    assert.equal(valueOf(asked[1].args, "-fflags"), "+genpts");
});

test("a sound of 24 bits keeps them where nothing is lost", async () => {
    const files = {
        "C:\\deep.wav": film([{ ...SOUND, codec_name: "pcm_s24le", bits_per_sample: 24 }]),
        "C:\\usual.wav": film([{ ...SOUND, codec_name: "pcm_s16le", bits_per_sample: 16 }]),
        "C:\\deep.flac": film([{ ...SOUND, codec_name: "flac", bits_per_sample: 0, bits_per_raw_sample: "24" }]),
    };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    await page.fill("target", "flac");
    await page.press("Convert");
    assert.deepEqual(
        asked.map(({ args }) => valueOf(args, "-sample_fmt:a:0")),
        ["s32", "s16"],
    );
    const other = await glint.run(CONVERT, "C:\\deep.flac");
    await other.fill("target", "wav");
    await other.press("Convert");
    assert.deepEqual(streamsIn(asked[2]), ["0:0 pcm_s24le"]);
    // A WAV above 4 GB is broken without this. That is an audiobook of seven hours.
    assert.equal(valueOf(asked[2].args, "-rf64"), "auto");
});

test("a video in HDR becomes an H.265 with 10 bits, for an H.264 would lose its light", async () => {
    const bright = { ...PICTURE, codec_name: "vp9", pix_fmt: "yuv420p10le", color_transfer: "smpte2084" };
    const { glint, asked } = await openDesk({ files: { "C:\\a.webm": film([bright]) } });
    await (await glint.run(CONVERT, "C:\\a.webm")).press("Convert");
    const [{ args }] = asked;
    assert.deepEqual(streamsIn(asked[0]), ["0:0 libx265"]);
    assert.equal(valueOf(args, "-pix_fmt:v:0"), "yuv420p10le");
    // Without this name, neither Apple's players nor Windows' know it.
    assert.equal(valueOf(args, "-tag:v:0"), "hvc1");
});

test("a sound takes its tags and its cover along", async () => {
    const cover = { codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } };
    const files = {
        "C:\\a.flac": film([{ ...SOUND, codec_name: "flac" }, cover]),
        "C:\\b.ogg": film([{ ...SOUND, codec_name: "vorbis" }], { format: "ogg" }),
    };
    const { glint, asked } = await openDesk({ files });
    const page = await glint.run(CONVERT, "C:\\a.flac", "C:\\b.ogg");
    assert.equal(page.fields.target, "mp3");
    await page.press("Convert");
    assert.deepEqual(asked.map(streamsIn), [["0:0 libmp3lame", "0:1 copy"], ["0:0 libmp3lame"]]);
    // The tags of an Ogg belong to its sound. ffmpeg doesn't look for them there by itself.
    assert.deepEqual(
        asked.map(({ args }) => valueOf(args, "-map_metadata")),
        ["0:g", "0:s:0"],
    );
});

test("a cover that an MP4 can't have becomes a JPEG in it", async () => {
    const cover = { codec_type: "video", codec_name: "webp", disposition: { attached_pic: 1 } };
    const { glint, asked } = await openDesk({
        files: { "C:\\a.flac": film([{ ...SOUND, codec_name: "flac" }, cover]) },
    });
    for (const target of ["m4a", "mp3"]) {
        const page = await glint.run(CONVERT, "C:\\a.flac");
        await page.fill("target", target);
        await page.press("Convert");
    }
    assert.deepEqual(asked.map(streamsIn), [
        ["0:0 aac", "0:1 mjpeg"],
        ["0:0 libmp3lame", "0:1 copy"],
    ]);
});

test("a GIF has the width and the pace that were chosen, and a long one is warned of", async () => {
    const { glint, asked } = await openDesk({ files: { "C:\\a.mp4": minute } });
    const page = await glint.run(CONVERT, "C:\\a.mp4");
    await page.fill("target", "gif");
    assert.match(page.texts[0], /^That is a GIF of 900 pictures, which is very large/);
    await page.fill("framesPerSecond", 5);
    await page.fill("width", 320);
    assert.deepEqual(page.texts, []);
    await page.press("Convert");
    assert.match(valueOf(asked[0].args, "-vf"), /fps=5,scale=320:180:/);
    // Browsers show it over and over then.
    assert.equal(valueOf(asked[0].args, "-loop"), "0");
    assert.ok(glint.paths.includes("C:\\a.gif"));
});

test("a GIF of a video with wide pixels has its shape, and isn't larger than it", async () => {
    // A DVD's picture is 1024 pixels wide on a screen. The pixels of a GIF are always as wide as high.
    const dvd = film([{ ...PICTURE, width: 720, height: 576, sample_aspect_ratio: "64:45" }]);
    const { glint, asked } = await openDesk({ files: { "C:\\a.mpg": dvd } });
    for (const width of [512, 1920]) {
        const page = await glint.run(CONVERT, "C:\\a.mpg");
        await page.fill("target", "gif");
        await page.fill("width", width);
        await page.press("Convert");
    }
    assert.match(valueOf(asked[0].args, "-vf"), /scale=512:288:/);
    assert.match(valueOf(asked[1].args, "-vf"), /scale=1024:576:/);
});

test("a file that can't be converted is left alone, and says why", async () => {
    const files = { "C:\\a.mp4": minute, "C:\\b.mp3": film([SOUND]), "C:\\c.mov": minute };
    const { glint } = await openDesk({ files });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    assert.deepEqual(
        page.rows.map((row) => row.at(-1)),
        ["It is one already", "There is no picture in it", null],
    );
    assert.deepEqual(fatesOn(page), [[], [], ["Copied", "Copied"]]);
    await page.press("Convert");
    assert.deepEqual(
        glint.paths.filter((path) => !(path in files)),
        ["C:\\c.mp4"],
    );
});

test("names go to ffmpeg as they are, whatever is in them", async () => {
    const path = "C:\\-i & 100%d; 'é' $(x).mkv";
    const { glint, asked } = await openDesk({ files: { [path]: minute } });
    await (await glint.run(CONVERT, path)).press("Convert");
    assert.deepEqual(pathsIn(asked[0].args), [path]);
    assert.ok(glint.paths.includes("C:\\-i & 100%d; 'é' $(x).mp4"));
});

test("one that fails doesn't stop the others, and ffmpeg's reason is in plain words", async () => {
    const files = { "C:\\a.mkv": minute, "C:\\b.mkv": minute, "C:\\c.mkv": "no video", "C:\\d.mkv": minute };
    const { glint } = await openDesk({
        files,
        makes({ args }) {
            const [path] = pathsIn(args);
            if (path === "C:\\a.mkv") return { errors: "[out#0/mp4 @ 0a1b] Error: No space left on device", code: 1 };
            return path === "C:\\b.mkv" ? { errors: "[mp4 @ 0a1b] [x] It rains\nThen more", code: 1 } : {};
        },
    });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    await page.press("Convert");
    assert.ok(page.texts.includes("1 of 3 files are made"));
    // The first table is on what couldn't be read at all.
    assert.match(wrongOn(page).join(), /^c\.mkv: It is broken/);
    const reasons = page.blocks.flatMap(({ table }) => table?.rows ?? []).map(([, reason]) => reason);
    assert.ok(reasons.includes("There is no room left on the drive"));
    assert.ok(reasons.includes("ffmpeg can't do it: It rains"));
    assert.ok(glint.paths.includes("C:\\d.mp4"));
});

test("ffmpeg makes a short file without a word when a video breaks off, but the person hears of it", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mkv": minute }, makes: () => ({ seconds: 20 }) });
    const page = await glint.run(CONVERT, "C:\\a.mkv");
    await page.press("Convert");
    const text = "Only 0:20 of 1:00 could be made. The file breaks off, as after a download that was cut off";
    assert.deepEqual(wrongOn(page), [`a.mkv: ${text}`]);
    assert.ok(page.texts.includes("The file isn't made"));
    assert.ok(glint.paths.includes("C:\\a.mp4"));
});

test("a sound or a picture that ends before the other does isn't said to break off", async () => {
    const files = {
        "C:\\a.mp4": film([PICTURE, { ...SOUND, duration: "20.01" }]),
        "C:\\b.mkv": film([PICTURE, { ...SOUND, tags: { DURATION: "00:00:20.010000000" } }]),
        "C:\\c.mp4": film([{ ...PICTURE, duration: "20.01" }, SOUND]),
    };
    const { glint } = await openDesk({ files, makes: () => ({ seconds: 20 }) });
    const [a, b, c] = Object.keys(files);
    for (const [command, field, value, button, ...paths] of [
        [CONVERT, "target", "mp3", "Convert", a, b],
        [CONVERT, "target", "gif", "Convert", c],
        ["Sound…", "deed", "take", "Take out", a, b],
        ["Sound…", "deed", "remove", "Take away", c],
    ]) {
        const page = await glint.run(command, ...paths);
        await page.fill(field, value);
        await page.press(button);
        assert.deepEqual([value, wrongOn(page)], [value, []]);
    }
});

test("a recording that doesn't say how long it is gets measured", async () => {
    const recorded = JSON.parse(minute);
    delete recorded.format.duration;
    const commands: string[][] = [];
    const makes = ({ args }: Asked) => {
        commands.push(args);
        return { seconds: 12.5 };
    };
    const { glint } = await openDesk({ files: { "C:\\a.webm": JSON.stringify(recorded) }, makes });
    const page = await glint.run(CONVERT, "C:\\a.webm");
    assert.deepEqual(page.rows[0][1], { duration: 12.5 });
    // ffmpeg reads all of it for that, and decodes nothing.
    const reading = ["-i", "C:\\a.webm", "-map", "0:v?", "-map", "0:a?", "-c", "copy", "-f", "null", "-"];
    assert.deepEqual(commands[0].slice(commands[0].indexOf("-i")), reading);
});

test("a sound whose length ffprobe only guesses gets measured, too", async () => {
    const warning = "[mp3 @ 0a1b] Estimating duration from bitrate, this may be inaccurate";
    const guessed = JSON.stringify({ ...JSON.parse(film([SOUND], { seconds: 22 })), warning });
    const { glint } = await openDesk({ files: { "C:\\a.mp3": guessed }, makes: () => ({ seconds: 60 }) });
    const page = await glint.run(CONVERT, "C:\\a.mp3");
    assert.deepEqual(page.rows[0][1], { duration: 60 });
});

test("when the person stops it, what is done stays, and of the rest there is nothing", async () => {
    const files = { "C:\\a.mkv": minute, "C:\\b.mkv": minute, "C:\\c.mkv": minute };
    const never = new Promise<never>(() => {});
    const makes = ({ args }: Asked) => (pathsIn(args)[0] === "C:\\b.mkv" ? never : { seconds: 60 });
    const { glint, asked } = await openDesk({ files, makes });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    void page.press("Convert");
    await until(() => asked.length === 2);
    // ffmpeg was 30 times as fast as the video, and there are two minutes more.
    assert.deepEqual(page.progress.slice(-3), [
        { done: 0, of: 180, text: "a.mkv" },
        { done: 60, of: 180, text: "a.mkv, 0:04 left" },
        { done: 60, of: 180, text: "b.mkv" },
    ]);
    page.stop();
    await until(() => page.texts.includes("1 of 3 files are made"));
    assert.deepEqual(glint.paths, ["C:\\a.mkv", "C:\\b.mkv", "C:\\c.mkv", "C:\\a.mp4"]);
    assert.equal(asked.length, 2);
});

test("after a stop, only what is left is done, unless something else is to be made then", async () => {
    const files = { "C:\\a.mkv": minute, "C:\\b.mkv": minute, "C:\\c.mkv": minute };
    let isSlow = true;
    const makes = ({ args }: Asked) => (isSlow && pathsIn(args)[0] === "C:\\b.mkv" ? new Promise<never>(() => {}) : {});
    const { glint, asked } = await openDesk({ files, makes });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    const stopAtSecond = async () => {
        const { length } = asked;
        isSlow = true;
        void page.press("Convert");
        await until(() => asked.length === length + 2);
        page.stop();
        await until(() => page.texts.includes("1 of 3 files are made"));
        isSlow = false;
    };
    await stopAtSecond();
    await page.fill("target", "mov");
    await stopAtSecond();
    await page.press("Convert");
    assert.deepEqual(
        asked.slice(-4).map(({ args }) => pathsIn(args)[0]),
        ["C:\\a.mkv", "C:\\b.mkv", "C:\\b.mkv", "C:\\c.mkv"],
    );
    assert.deepEqual(glint.paths.slice(3), ["C:\\a.mp4", "C:\\a.mov", "C:\\b.mov", "C:\\c.mov"]);
    assert.deepEqual(page.notices, ["3 files are made"]);
});

test("a file that has just been made when the person stops isn't made again", async () => {
    let isRead = false;
    const makes = ({ args }: Asked) => {
        if (args.at(-1) !== "-") return { seconds: isRead ? 60 : 0 };
        // The first new file has no length, so it is read to its end.
        isRead = true;
        return new Promise<never>(() => {});
    };
    const files = { "C:\\a.mkv": minute, "C:\\b.mkv": minute };
    const { glint, asked } = await openDesk({ files, makes });
    const page = await glint.run(CONVERT, ...Object.keys(files));
    void page.press("Convert");
    await until(() => isRead);
    page.stop();
    await until(() => page.texts.includes("1 of 2 files are made"));
    await page.press("Convert");
    assert.deepEqual(
        asked.map(({ args }) => pathsIn(args)[0]),
        ["C:\\a.mkv", "C:\\b.mkv"],
    );
});

test("the settings that were used last are there again", async () => {
    const { glint } = await openDesk({ files: { "C:\\a.mp4": minute }, encoders: ["libvpx-vp9"] });
    const page = await glint.run(CONVERT, "C:\\a.mp4");
    await page.fill("target", "webm");
    await page.fill("quality", "small");
    await page.press("Convert");
    const again = await glint.run(CONVERT, "C:\\a.mp4");
    assert.deepEqual([again.fields.target, again.fields.quality], ["webm", "small"]);
});

test("an ffmpeg without the encoder that it takes is said to be the reason", async () => {
    const { glint } = await openDesk({
        files: { "C:\\a.webm": film([{ ...PICTURE, codec_name: "vp9" }]) },
        encoders: [],
    });
    const page = await glint.run(CONVERT, "C:\\a.webm");
    await page.press("Convert");
    assert.deepEqual(wrongOn(page), ["a.webm: This ffmpeg can't write that. The one in Glint's Settings, Tools, can"]);
});

test("without ffmpeg, it says how to get it", async () => {
    const glint = await startGlint({ plugin, manifest, files: { "C:\\a.mp4": minute } });
    const how = /This needs ffmpeg\. Glint's Settings have it under Tools, with one click/;
    await assert.rejects(glint.run(CONVERT, "C:\\a.mp4"), how);
});
