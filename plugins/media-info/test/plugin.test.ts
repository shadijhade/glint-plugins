// End-to-end Glint integration tests for preview pane, columns, marks, all 5 commands, sidebar place, and i18n.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { makeFlac, makeMkv, makeMp3, makeMp4, makeWav } from "./fixtures.ts";

test("preview pane shows all four tabs, discovers external subtitles, and copies reports", async () => {
    const files = {
        "C:\\Movies\\Aurora.mkv": makeMkv(false),
        "C:\\Movies\\Aurora.en.srt": "1\n00:00:01,000 --> 00:00:02,000\nFirst line\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond\n",
        "C:\\Movies\\Subs\\Aurora.ar.forced.ass": "[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Hi\n",
    };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.preview("Media Info", "C:\\Movies\\Aurora.mkv");

    assert.deepEqual(page.tabs, ["Overview", "Tracks", "Chapters & Tags", "Report"]);
    assert.equal(page.openTab, "Overview");
    assert.equal(page.facts.Container, "Matroska");

    // Switch to Tracks and verify embedded + external sidecar subtitles appear.
    await page.tab("Tracks");
    const subRows = page.list("subtitle-tracks").rows;
    assert.equal(subRows.length, 3);
    assert.equal(subRows[0][0], "Embedded");
    assert.equal(subRows[1][0], "External");

    // Switch to Chapters & Tags and copy chapters.
    await page.tab("Chapters & Tags");
    assert.equal(page.list("chapters-table").rows.length, 2);
    await page.press("Copy chapters");
    assert.match(glint.copied[0], /CHAPTER01=00:00:00\.000/);

    // Switch to Report, flip to JSON, and copy JSON.
    await page.tab("Report");
    await page.fill("report-format", "json");
    await page.press("Copy JSON");
    const parsed = JSON.parse(glint.copied[1]);
    assert.equal(parsed.name, "Aurora.mkv");
});

test("columns populate all 10 fields cleanly and skip mdat bytes on large files", async () => {
    const bigMp4 = makeMp4({
        fastStart: true,
        videoCodec: "hvc1",
        width: 3840,
        height: 2160,
        bitDepth: 10,
        hdr: true,
        audio: "atmos",
        subtitle: true,
        mdatBytes: 2 * 1024 * 1024,
    });
    const glint = await startGlint({
        plugin,
        manifest,
        files: { "C:\\Library\\big.mp4": bigMp4 },
    });

    const cols = await glint.columns("C:\\Library\\big.mp4");
    assert.equal(cols.Container, "MP4");
    assert.equal(cols.Resolution, "3840 × 2160");
    assert.equal(cols["Bit depth"], "10-bit");
    assert.equal(cols["Dynamic range"], "HDR10");
    assert.equal(cols["Frame rate"], 24);
    assert.equal(cols.Subtitles, "AR");
    assert.ok(cols.Audio.includes("Atmos"));
    assert.ok(typeof cols["Bitrate (kbit/s)"] === "number" && cols["Bitrate (kbit/s)"] > 0);

    // Header-only read must read far less than the 2 MB mdat payload.
    assert.ok(glint.reads["C:\\Library\\big.mp4"] < 256 * 1024);
});

test("marks label HDR, Dolby Vision, Hi-Res, container mismatch, and folder summary", async () => {
    const files = {
        "C:\\Mixed\\hdr.mkv": makeMkv(false),
        "C:\\Mixed\\master.flac": makeFlac(),
        "C:\\Mixed\\disguised.mp4": makeMkv(false),
        "C:\\Mixed\\vfr.mp4": makeMp4({ vfr: true }),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const marks = await glint.marks("C:\\Mixed");

    assert.equal(marks["hdr.mkv"].text, "DV 8.1");
    assert.equal(marks["hdr.mkv"].tone, "good");
    assert.equal(marks["master.flac"].text, "Hi-Res");
    assert.equal(marks["disguised.mp4"].text, "Mismatch");
    assert.equal(marks["disguised.mp4"].tone, "bad");
    assert.equal(marks["vfr.mp4"].text, "VFR");
    assert.equal(marks["vfr.mp4"].tone, "warn");
    assert.ok(marks["."].text.includes("4 media"));
});

test("Inspect media command audits a folder, drills into a file, and saves a CSV catalog", async () => {
    const files = {
        "C:\\Reel\\clip1.mp4": makeMp4({ width: 1920, height: 1080 }),
        "C:\\Reel\\sub\\clip2.mkv": makeMkv(false),
        "C:\\Reel\\song.mp3": makeMp3(),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Inspect media…", "C:\\Reel");

    assert.equal(page.title, "Media Audit (3 files)");
    await page.tab("Files");
    assert.equal(page.list("audit-files").rows.length, 3);

    // Drill into a file and return via Back.
    await page.open(0);
    assert.ok(page.buttons.includes("Back"));
    await page.press("Back");
    assert.equal(page.title, "Media Audit (3 files)");

    // Export CSV catalog into the folder.
    await page.tab("Export");
    await page.press("Save catalog");
    assert.ok(glint.has("C:\\Reel\\media-audit.csv"));
    assert.match(glint.text("C:\\Reel\\media-audit.csv"), /clip1\.mp4/);
});

test("Compare media command diffs files, filters differences, and saves Markdown", async () => {
    const files = {
        "C:\\Diff\\a.mp4": makeMp4({ width: 1920, height: 1080, videoCodec: "avc1" }),
        "C:\\Diff\\b.mkv": makeMkv(false),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Compare media…", "C:\\Diff\\a.mp4", "C:\\Diff\\b.mkv");

    const allCount = page.list("compare-table").rows.length;
    await page.fill("only-diffs", true);
    const diffCount = page.list("compare-table").rows.length;
    assert.ok(diffCount > 0 && diffCount <= allCount);

    await page.press("Save comparison (.md)");
    assert.ok(glint.has("C:\\Diff\\media-comparison.md"));
});

test("Check compatibility, Organize by specs, Export MediaInfo, and sidebar place all work end to end", async () => {
    const files = {
        "C:\\Work\\film.mkv": makeMkv(false),
        "C:\\Work\\film.en.srt": "1\n00:00:01,000 --> 00:00:02,000\nHi\n",
        "C:\\Work\\track.wav": makeWav(),
    };
    const glint = await startGlint({ plugin, manifest, files });

    // Compatibility checker.
    const compat = await glint.run("Check compatibility…", "C:\\Work\\film.mkv");
    await compat.fill("compat-target", "apple");
    assert.equal(compat.list("compat-table").rows.length, 1);

    // Organize by specs -> triggers Glint's undoable plan() with sidecar pairing.
    const org = await glint.run("Organize by specs…", "C:\\Work\\film.mkv");
    await org.press("Rename 1 file");
    assert.equal(glint.plans.length, 1);
    assert.equal(glint.plans[0].steps.length, 2); // film.mkv + film.en.srt
    assert.ok(glint.has("C:\\Work\\film [4K HEVC DV].mkv"));
    assert.ok(glint.has("C:\\Work\\film [4K HEVC DV].en.srt"));

    // Export MediaInfo saves report beside file.
    const exp = await glint.run("Export MediaInfo…", "C:\\Work\\track.wav");
    await exp.press("Save report");
    assert.ok(glint.has("C:\\Work\\track.mediainfo.txt"));

    // Sidebar place handles drag-and-drop for both single and multiple files.
    const place = await glint.place("Media Info");
    await place.drop("C:\\Work\\track.wav");
    assert.equal(place.title, "track.wav");
    await place.drop("C:\\Work\\track.wav", "C:\\Work\\film [4K HEVC DV].mkv");
    assert.equal(place.title, "Media Info (2 files)");
});

test("UI adapts cleanly in Arabic, German, and Chinese", async () => {
    const files = { "C:\\Lang\\demo.mkv": makeMkv(false) };
    for (const [language, expectedTab] of [
        ["ar", "نظرة عامة"],
        ["de", "Übersicht"],
        ["zh-CN", "概览"],
    ] as const) {
        const glint = await startGlint({ plugin, manifest, files, language });
        const page = await glint.preview("Media Info", "C:\\Lang\\demo.mkv");
        assert.equal(page.openTab, expectedTab);
    }
});
