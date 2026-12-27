// Unit tests for compatibility matrix, multi-file comparison, organizer plans, and report exporters.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import { evaluateCompat } from "../media/compat.ts";
import { buildComparison, comparisonToMarkdown } from "../media/compare.ts";
import { toMediaInfoCsv, toMediaInfoJson, toMediaInfoMarkdown, toMediaInfoText, toOgmChapters } from "../media/format.ts";
import { inspectMedia } from "../media/inspect.ts";
import { buildRenamePlan, buildSortPlan, renderTemplate } from "../media/organize.ts";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { makeFlac, makeMkv, makeMp4 } from "./fixtures.ts";

test("compatibility matrix flags hev1 on Apple, VFR in NLE, Hi10P on TV, and passes clean H.264 MP4", async () => {
    const files = {
        "C:\\Clips\\clean.mp4": makeMp4({ videoCodec: "avc1", bitDepth: 8, fastStart: true, audio: "aac" }),
        "C:\\Clips\\apple-bad.mp4": makeMp4({ videoCodec: "hev1", vfr: true, fastStart: false }),
        "C:\\Clips\\hi10p.mp4": makeMp4({ videoCodec: "avc1", bitDepth: 10 }),
        "C:\\Clips\\remux.mkv": makeMkv(false),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const clean = await inspectMedia(glint.item("C:\\Clips\\clean.mp4"));
    const appleBad = await inspectMedia(glint.item("C:\\Clips\\apple-bad.mp4"));
    const hi10p = await inspectMedia(glint.item("C:\\Clips\\hi10p.mp4"));
    const remux = await inspectMedia(glint.item("C:\\Clips\\remux.mkv"));

    assert.equal(evaluateCompat(clean, "web").status, "pass");
    assert.equal(evaluateCompat(clean, "apple").status, "pass");
    assert.equal(evaluateCompat(clean, "editing").status, "pass");

    assert.equal(evaluateCompat(appleBad, "apple").status, "fail");
    assert.equal(evaluateCompat(appleBad, "editing").status, "fail");
    assert.equal(evaluateCompat(appleBad, "web").status, "warn");

    assert.equal(evaluateCompat(hi10p, "tv").status, "fail");
    assert.equal(evaluateCompat(hi10p, "messaging").status, "fail");

    assert.equal(evaluateCompat(remux, "apple").status, "fail");
    assert.equal(evaluateCompat(remux, "tv").status, "warn"); // PGS + DTS-HD MA
});

test("comparison engine highlights differences and exports Markdown table", async () => {
    const files = {
        "C:\\Cmp\\a.mp4": makeMp4({ width: 1920, height: 1080, videoCodec: "avc1", bitDepth: 8 }),
        "C:\\Cmp\\b.mkv": makeMkv(false),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const a = await inspectMedia(glint.item("C:\\Cmp\\a.mp4"));
    const b = await inspectMedia(glint.item("C:\\Cmp\\b.mkv"));

    const rows = buildComparison([a, b]);
    assert.ok(rows.some((r) => r.metric === "Resolution" && r.differs));
    assert.ok(rows.some((r) => r.metric === "Container" && r.differs));
    const md = comparisonToMarkdown([a, b], rows);
    assert.match(md, /\| Metric \| a\.mp4 \| b\.mkv \| Status \|/);
});

test("organizer builds safe templates, resolves collisions, and pairs sidecar subtitles", async () => {
    const files = {
        "C:\\Org\\Movie.mkv": makeMkv(false),
        "C:\\Org\\Movie.en.srt": "1\n00:00:01,000 --> 00:00:02,000\nHello\n",
        "C:\\Org\\Song.flac": makeFlac(),
    };
    const glint = await startGlint({ plugin, manifest, files });
    const movieItem = glint.item("C:\\Org\\Movie.mkv");
    const songItem = glint.item("C:\\Org\\Song.flac");
    const movieReport = await inspectMedia(movieItem, { sidecars: true });
    const songReport = await inspectMedia(songItem, { sidecars: false });

    const renamed = renderTemplate("{name} [{res} {codec} {hdr}]", movieItem, movieReport);
    assert.equal(renamed, "Movie [4K HEVC DV].mkv");

    const plan = buildRenamePlan(
        [
            { item: movieItem, report: movieReport },
            { item: songItem, report: songReport },
        ],
        "{name} [{res} {codec}]",
        true,
    );
    assert.equal(plan[0].to, "Movie [4K HEVC].mkv");
    assert.equal(plan[0].sidecarSteps.length, 1);
    assert.deepEqual(plan[0].sidecarSteps[0], { rename: "C:\\Org\\Movie.en.srt", to: "Movie [4K HEVC].en.srt" });
    assert.equal(plan[1].to, "Song [FLAC].flac");

    const sorted = buildSortPlan([{ item: movieItem, report: movieReport }], "hdr", true);
    assert.equal(sorted[0].folder, "Dolby Vision");
    assert.equal(sorted[0].sidecarSteps.length, 1);
});

test("exporters produce valid MediaInfo text, JSON, CSV, Markdown, and OGM chapters", async () => {
    const files = { "C:\\Exp\\film.mkv": makeMkv(false) };
    const glint = await startGlint({ plugin, manifest, files });
    const report = await inspectMedia(glint.item("C:\\Exp\\film.mkv"));

    const txt = toMediaInfoText(report);
    assert.match(txt, /^General\n/);
    assert.match(txt, /Dolby Vision 8\.1/);
    assert.match(txt, /DTS-HD MA/);

    const json = JSON.parse(toMediaInfoJson([report]));
    assert.equal(json.container.format, "Matroska");
    assert.equal(json.video[0].width, 3840);

    const csv = toMediaInfoCsv([report]);
    assert.match(csv, /^File,Container,/);
    assert.match(csv, /film\.mkv,Matroska,/);

    const md = toMediaInfoMarkdown([report]);
    assert.match(md, /^# film\.mkv/);

    const ogm = toOgmChapters(report.chapters);
    assert.match(ogm, /CHAPTER01=00:00:00\.000\nCHAPTER01NAME=Opening/);
});
