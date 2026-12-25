import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint, type FileAbout, type FileData } from "glint/test";
import plugin from "../main.ts";
import { integerBytes, latin, type Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };
import {
    chunk,
    cr3Of,
    exifSegment,
    heicOf,
    iptcSegment,
    jfif,
    jpegOf,
    pngOf,
    webpChunk,
    webpOf,
    xmpSegment,
} from "./formats.ts";
import { cameraExif, exifOf, HAMBURG, iptcOf, TAG, text, xmpOf } from "./making.ts";
import { PILLOW_AVIF, PILLOW_JPEG, PILLOW_WEBP, WINDOWS_HEIC } from "./others.ts";
import { PHOTO } from "./showing.ts";

const start = (files: Record<string, FileData | FileAbout>) => startGlint({ plugin, manifest, files });

/** A photo that a camera took at `time`, with that time wherever cameras write it. */
const takenAt = (time: string, model = "X-T5"): Bytes =>
    jpegOf([
        jfif(),
        exifSegment(
            exifOf({
                [TAG.model]: text(model),
                [TAG.changed]: text(time),
                [TAG.shot]: { [TAG.taken]: text(time), [TAG.digitized]: text(time), [TAG.zone]: text("+02:00") },
            }),
        ),
    ]);

/** The bytes of a photo after its clock was set `by` some hours, days or minutes. */
async function moved(bytes: Bytes, by: Record<string, number>, path = "C:\\a.jpg"): Promise<Bytes> {
    const glint = await start({ [path]: bytes });
    const page = await glint.run("Set the clock right…", path);
    for (const [unit, number] of Object.entries(by)) await page.fill(`${unit} later`, number);
    await page.press("Change 1 photo");
    assert.deepEqual([page.texts, glint.log, glint.paths], [["1 photo is changed"], [], [path]]);
    return new Uint8Array(glint.bytes(path));
}

test("the right time of one photo sets all others right", async () => {
    const files = {
        "C:\\b.jpg": takenAt("2026:05:03 23:30:00"),
        "C:\\a.jpg": takenAt("2026:05:03 07:14:09"),
        "C:\\c.jpg": jpegOf([jfif()]),
    };
    const glint = await start(files);
    const page = await glint.run("Set the clock right…", ...Object.keys(files));
    assert.equal(page.fields.right, "2026-05-03 07:14:09");
    assert.ok(page.texts.includes("1 file doesn't say when it was taken, and stays as it is"));
    await page.fill("Right time of “a.jpg”", "2026-05-04 09:15:00");
    assert.deepEqual([page.fields.days, page.fields.hours, page.fields.minutes], [1, 2, 0]);
    assert.deepEqual(page.rows, [
        ["a.jpg", "2026-05-03 07:14:09", "2026-05-04 09:15:00", "X-T5"],
        ["b.jpg", "2026-05-03 23:30:00", "2026-05-05 01:30:51", "X-T5"],
    ]);
    await page.press("Change 2 photos");
    assert.deepEqual(page.texts, ["2 photos are changed"]);
    assert.deepEqual(glint.bytes("C:\\a.jpg"), takenAt("2026:05:04 09:15:00"));
    assert.deepEqual(glint.bytes("C:\\b.jpg"), takenAt("2026:05:05 01:30:51"));
    assert.deepEqual(glint.bytes("C:\\c.jpg"), files["C:\\c.jpg"]);
});

test("a clock can also be set back, by days, hours and minutes", async () => {
    const glint = await start({ "C:\\a.jpg": takenAt("2026:03:01 00:10:00") });
    const page = await glint.run("Set the clock right…", "C:\\a.jpg");
    await assert.rejects(page.press("Change 1 photo"), /can't be pressed/);
    await page.fill("Minutes later", -20);
    await page.fill("Days later", -365);
    assert.equal(page.fields.right, "2025-02-28 23:50:00");
    // The time that is typed shows as the same three numbers.
    await page.fill("right", "2026-02-27 22:09:00");
    assert.deepEqual([page.fields.days, page.fields.hours, page.fields.minutes], [-1, -2, -1]);
    await page.fill("Hours later", null);
    await page.press("Change 1 photo");
    assert.deepEqual(glint.bytes("C:\\a.jpg"), takenAt("2026:02:28 00:09:00"));
});

test("a time that can't be read is said, and changes nothing", async () => {
    const glint = await start({ "C:\\a.jpg": takenAt("2026:05:03 07:14:09") });
    const page = await glint.run("Set the clock right…", "C:\\a.jpg");
    for (const typed of [
        "yesterday",
        "",
        "2026-02-30 10:00:00",
        "10:00",
        "2026-05-03 8:14:09",
        "2026-05-03 08:14 PM",
    ]) {
        await page.fill("right", typed);
        assert.ok(page.texts.includes("Type it like this: 2026-05-03 07:14:09"), typed);
        assert.equal(page.fields.right, typed);
        await assert.rejects(page.press("Change 1 photo"), /can't be pressed/);
    }
    // It can have a zone, as what is copied from elsewhere. The camera has none, and so that says nothing here.
    await page.fill("right", "2026-05-03T08:14:09+02:00");
    assert.equal(page.texts.length, 1);
    await page.press("Change 1 photo");
    assert.deepEqual(glint.bytes("C:\\a.jpg"), takenAt("2026:05:03 08:14:09"));
});

test("a number that is far too large still gives a time that can be written", async () => {
    const page = await (await start({ [PHOTO]: takenAt("2026:05:03 07:14:09") })).run("Set the clock right…", PHOTO);
    for (const number of [1e9, -1e9]) {
        for (const unit of ["Days", "Hours", "Minutes"]) await page.fill(`${unit} later`, number);
        assert.match(String(page.rows[0][2]), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    }
});

test("another photo can be the one whose time is known", async () => {
    const files = { "C:\\a.jpg": takenAt("2026:05:03 07:00:00"), "C:\\b.jpg": takenAt("2026:05:03 09:00:00") };
    const page = await (await start(files)).run("Set the clock right…", ...Object.keys(files));
    await page.fill("right", "2026-05-03 07:30:00");
    await page.tick(1);
    assert.equal(page.fields.right, "2026-05-03 09:30:00");
    await page.fill("Right time of “b.jpg”", "2026-05-03 09:10:00");
    assert.deepEqual(
        page.rows.map((row) => row[2]),
        ["2026-05-03 07:10:00", "2026-05-03 09:10:00"],
    );
});

test("only the photos of one camera can be changed", async () => {
    const files = {
        "C:\\a.jpg": takenAt("2026:05:03 07:00:00", "X-T5"),
        "C:\\b.jpg": takenAt("2026:05:03 08:00:00", "iPhone 17 Pro"),
        "C:\\c.jpg": takenAt("2026:05:03 09:00:00", "X-T5"),
    };
    const glint = await start(files);
    const page = await glint.run("Set the clock right…", ...Object.keys(files));
    await page.fill("Photos of", "X-T5");
    await page.fill("Hours later", 1);
    await page.press("Change 2 photos");
    assert.deepEqual(glint.bytes("C:\\a.jpg"), takenAt("2026:05:03 08:00:00", "X-T5"));
    assert.deepEqual(glint.bytes("C:\\b.jpg"), files["C:\\b.jpg"]);
    assert.deepEqual(glint.bytes("C:\\c.jpg"), takenAt("2026:05:03 10:00:00", "X-T5"));
});

test("what is filled in right before the button is pressed counts, too", async () => {
    const files = {
        "C:\\a.jpg": takenAt("2026:05:03 07:00:00", "X-T5"),
        "C:\\b.jpg": takenAt("2026:05:03 08:00:00", "iPhone 17 Pro"),
    };
    const glint = await start(files);
    const page = await glint.run("Set the clock right…", ...Object.keys(files));
    const pressAfter = async (label: string, value: string) => {
        const filling = page.fill(label, value);
        // Glint does that when a button is pressed meanwhile.
        page.stop();
        await page.press("Change 2 photos");
        await filling;
    };
    await page.fill("Hours later", 1);
    await pressAfter("right", "yesterday");
    assert.ok(page.texts.includes("Type it like this: 2026-05-03 07:00:00"));
    assert.deepEqual(glint.bytes("C:\\a.jpg"), files["C:\\a.jpg"]);
    await page.fill("Hours later", 2);
    await pressAfter("Photos of", "X-T5");
    assert.deepEqual([page.texts, page.rows], [["1 photo is changed"], [["a.jpg"]]]);
    assert.deepEqual(glint.bytes("C:\\a.jpg"), takenAt("2026:05:03 09:00:00", "X-T5"));
    assert.deepEqual(glint.bytes("C:\\b.jpg"), files["C:\\b.jpg"]);
});

test("the parts of a second stay, though nobody sees them", async () => {
    const photo = (time: string) =>
        jpegOf([exifSegment(exifOf({ [TAG.shot]: { [TAG.taken]: text(time), [TAG.takenPart]: text("37") } }))]);
    const glint = await start({ "C:\\a.jpg": photo("2026:05:03 07:14:09") });
    const page = await glint.run("Set the clock right…", "C:\\a.jpg");
    await page.fill("right", "2026-05-03 09:15:00");
    assert.equal(page.rows[0][2], "2026-05-03 09:15:00");
    await page.press("Change 1 photo");
    assert.deepEqual(glint.bytes("C:\\a.jpg"), photo("2026:05:03 09:15:00"));
});

test("all places of the same time move, each in its own way of writing it", async () => {
    const photo = (day: string, hour: string) => {
        const [year, month, date] = day.split("-");
        // A title is what a person has typed, whatever it says.
        const elements = `<dc:title>2026-05-03 07:14:09</dc:title><exif:DateTimeDigitized>
            ${day}T${hour}:14:09
        </exif:DateTimeDigitized>`;
        const attributes = `xmp:CreateDate="${day}T${hour}:14:09.37+02:00" photoshop:DateCreated="${day}T${hour}:14"
            xmp:ModifyDate="2026-05-09T20:15:00+02:00" exif:DateTimeOriginal="${day}"`;
        const written = `${year}${month}${date}`;
        const own = iptcOf([55, written], [60, `${hour}1409+0200`], [62, written]);
        const exif = exifOf({
            [TAG.changed]: text("2026:05:09 20:15:00"),
            [TAG.shot]: { [TAG.taken]: text(`${year}:${month}:${date} ${hour}:14:09`) },
        });
        return jpegOf([exifSegment(exif), iptcSegment(own), xmpSegment(xmpOf(elements, attributes))]);
    };
    // A program changed the file some days later, on a PC whose clock was right, so that time stays.
    assert.deepEqual(await moved(photo("2026-05-03", "07"), { Days: 1, Hours: 10 }), photo("2026-05-04", "17"));
    assert.deepEqual(await moved(photo("2026-05-03", "07"), { Hours: -10 }), photo("2026-05-02", "21"));
});

test("a photo from before 1970 has its day set right also where only that is written", async () => {
    const photo = (year: string, month: string, day: string) =>
        jpegOf([
            exifSegment(exifOf({ [TAG.shot]: { [TAG.taken]: text(`${year}:${month}:${day} 07:14:09`) } })),
            iptcSegment(iptcOf([55, year + month + day])),
            xmpSegment(xmpOf("", `exif:DateTimeOriginal="${year}-${month}-${day}"`)),
        ]);
    assert.deepEqual(await moved(photo("1965", "05", "03"), { Days: 2 }), photo("1965", "05", "05"));
});

test("a time that is said to be longer than it is moves, and so does the one behind it", async () => {
    const photo = (time: string) => {
        const exif = exifOf({ [TAG.shot]: { [TAG.taken]: text(time), [TAG.digitized]: text(time) } });
        // How many letters the first one has. There are 20.
        exif.set(integerBytes(32, 4), latin(exif).indexOf("\x90\x03\0\x02") + 4);
        return jpegOf([exifSegment(exif)]);
    };
    assert.deepEqual(await moved(photo("2026:05:03 07:14:09"), { Days: 2, Hours: 2 }), photo("2026:05:05 09:14:09"));
});

test("a time is changed in all formats, and in raw files", async () => {
    const exif = (hour: string) => {
        const time = text(`2026:05:03 ${hour}:14:09`);
        return cameraExif({ [TAG.taken]: time, [TAG.digitized]: time }, { [TAG.changed]: time });
    };
    const made: Record<string, (hour: string) => Bytes> = {
        "C:\\a.png": (hour) =>
            pngOf([chunk("tEXt", `Creation Time\0${`2026:05:03 ${hour}:14:09`}`), chunk("eXIf", exifOf(exif(hour)))]),
        "C:\\a.webp": (hour) => webpOf([webpChunk("EXIF", exifOf(exif(hour), { isLittle: true }))], 0x08),
        "C:\\a.heic": (hour) =>
            heicOf({ exif: exifOf(exif(hour)), xmp: xmpOf("", `xmp:CreateDate="2026-05-03T${hour}:14:09"`) }),
        "C:\\a.nef": (hour) => exifOf(exif(hour), { isLittle: true }),
        "C:\\a.cr3": (hour) =>
            cr3Of(
                {
                    CMT1: exifOf({ [TAG.changed]: text(`2026:05:03 ${hour}:14:09`) }),
                    CMT2: exifOf({ [TAG.taken]: text(`2026:05:03 ${hour}:14:09`) }),
                    CMT4: exifOf(HAMBURG),
                },
                xmpOf(""),
            ),
    };
    for (const [path, photo] of Object.entries(made))
        assert.deepEqual(await moved(photo("07"), { Hours: 3 }, path), photo("10"), path);
});

test("in photos of other programs nothing but the time is another one", async () => {
    const photos = {
        "C:\\a.jpg": PILLOW_JPEG,
        "C:\\a.webp": PILLOW_WEBP,
        "C:\\a.avif": PILLOW_AVIF,
        "C:\\a.heic": WINDOWS_HEIC,
    };
    for (const [path, bytes] of Object.entries(photos)) {
        const written = latin(await moved(bytes, { Days: 2 }, path));
        const before = latin(bytes);
        assert.ok(before.includes("2026:05:03") && !written.includes("2026:05:03"), path);
        assert.equal(
            written.replaceAll("2026:05:05", "2026:05:03").replaceAll("2026-05-05", "2026-05-03"),
            before,
            path,
        );
    }
});

test("a time that is written in a way of its own is said, and the others are changed", async () => {
    const odd = jpegOf([xmpSegment(xmpOf("", `exif:DateTimeOriginal="2026&#45;05-03T07:14:09"`))]);
    const files = { "C:\\a.jpg": takenAt("2026:05:03 07:14:09"), "C:\\b.jpg": odd };
    const glint = await start(files);
    const page = await glint.run("Set the clock right…", ...Object.keys(files));
    await page.fill("Hours later", 1);
    await page.press("Change 2 photos");
    assert.deepEqual(page.texts, ["1 photo is changed", "1 file could not be done"]);
    assert.deepEqual([page.rows, page.list("failures").rows], [[["a.jpg"]], [["b.jpg", "Its time can't be changed"]]]);
    assert.deepEqual(glint.bytes("C:\\b.jpg"), odd);
    const alone = await glint.run("Set the clock right…", "C:\\b.jpg");
    await alone.fill("Hours later", 1);
    await alone.press("Change 1 photo");
    assert.deepEqual(alone.texts, ["1 file could not be done"]);
});

test("photos that don't say their time can't be set right", async () => {
    const glint = await start({ "C:\\a.jpg": jpegOf([jfif()]), "C:\\b.jpg": "text" });
    await assert.rejects(glint.run("Set the clock right…", "C:\\a.jpg", "C:\\b.jpg"), {
        message: "None of them says when it was taken",
    });
});

test("when it is stopped, it says which photos are changed, as a second time would change them again", async () => {
    const photo = takenAt("2026:05:03 07:14:09");
    const glint = await start(Object.fromEntries(Array.from({ length: 9 }, (_, at) => [`C:\\${at}.jpg`, photo])));
    const page = await glint.run("Set the clock right…", ...glint.paths);
    await page.fill("Days later", 1);
    // It takes eight at a time.
    page.stop(({ done }) => done === 8);
    await page.press("Change 9 photos");
    const isChanged = (path: string) => latin(new Uint8Array(glint.bytes(path))).includes("2026:05:04");
    const changed = glint.paths.filter(isChanged).map((path) => [path.slice(3)]);
    assert.deepEqual([page.texts, page.rows, changed.length], [["8 photos are changed"], changed, 8]);
});
