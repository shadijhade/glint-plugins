// Unit tests for binary container parsers, codec decoders, mismatch detection, and corrupt file resilience.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import { parseAv1C, parseDvcC, parseDec3, parseHvcC, parseVpcC } from "../media/codecs.ts";
import { inspectMedia, resolutionTierOf, shortResolutionOf, sniffContainer } from "../media/inspect.ts";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import { makeAv1C, makeDec3Atmos, makeDvcC, makeFlac, makeHvcC, makeMkv, makeMp3, makeMp4, makeMpegTs, makeOggOpus, makeWav } from "./fixtures.ts";

async function inspectVirtual(name: string, bytes: Uint8Array) {
    const path = `C:\\Media\\${name}`;
    const glint = await startGlint({ plugin, manifest, files: { [path]: bytes } });
    return inspectMedia(glint.item(path), { quick: false, cover: true, sidecars: false });
}

test("codec config parsers decode HEVC, AV1, VP9, Dolby Vision, and Dolby Atmos accurately", () => {
    const hevc = parseHvcC(makeHvcC(2, 153, 10, 1));
    assert.equal(hevc.profile, "Main 10");
    assert.equal(hevc.level, "5.1");
    assert.equal(hevc.tier, "High");
    assert.equal(hevc.bitDepth, 10);
    assert.equal(hevc.chroma, "4:2:0");

    const av1 = parseAv1C(makeAv1C(0, 13, true));
    assert.equal(av1.profile, "Main");
    assert.equal(av1.level, "5.1");
    assert.equal(av1.bitDepth, 10);
    assert.equal(av1.chroma, "4:2:0");

    const vp9 = parseVpcC(Uint8Array.of(1, 0, 0, 0, 2, 50, 0xa0, 9, 16, 9), true);
    assert.equal(vp9.profile, "Profile 2");
    assert.equal(vp9.level, "5.0");
    assert.equal(vp9.bitDepth, 10);
    assert.equal(vp9.hdr, "HDR10");

    const dv = parseDvcC(makeDvcC(8, 6, 1));
    assert.equal(dv?.profile, 8);
    assert.equal(dv?.compatId, 1);
    assert.equal(dv?.label, "Dolby Vision 8.1 (HDR10)");

    // Strip 8-byte MP4 box header from dec3 fixture.
    const atmos = parseDec3(makeDec3Atmos().subarray(8));
    assert.equal(atmos.codec, "E-AC-3");
    assert.equal(atmos.channels, 6);
    assert.equal(atmos.spatial, "Dolby Atmos (JOC)");
    assert.equal(atmos.bitrate, 768_000);
});

test("MP4 parser extracts HEVC 10-bit, Dolby Vision, HDR10, Atmos, subtitles, chapters, GPS, Fast Start, and rotation", async () => {
    const mp4 = makeMp4({
        fastStart: true,
        videoCodec: "hvc1",
        width: 3840,
        height: 2160,
        fps: 24,
        durationSec: 120,
        bitDepth: 10,
        hdr: true,
        dolbyVision: true,
        rotation: 90,
        audio: "atmos",
        subtitle: true,
        chapters: [
            { start: 0, title: "Intro" },
            { start: 60, title: "Climax" },
        ],
        gps: "+59.9139+010.7522/",
        title: "Aurora 4K",
    });

    const report = await inspectVirtual("aurora.mp4", mp4);
    assert.equal(report.container.format, "MP4");
    assert.equal(report.container.fastStart, true);
    assert.equal(report.container.title, "Aurora 4K");
    assert.equal(report.container.duration, 120);
    assert.equal(report.resolutionTier, "4K UHD");

    const v = report.video[0];
    assert.equal(v.codec, "H.265 / HEVC");
    assert.equal(v.codecId, "hvc1");
    assert.equal(v.bitDepth, 10);
    assert.equal(v.dolbyVision?.profile, 8);
    assert.equal(v.maxCll, 1000);
    assert.equal(v.rotation, 90);
    assert.equal(v.displayWidth, 2160);
    assert.equal(v.displayHeight, 3840);
    assert.equal(v.fpsMode, "CFR");

    const a = report.audio[0];
    assert.equal(a.codec, "E-AC-3");
    assert.equal(a.spatial, "Dolby Atmos (JOC)");
    assert.equal(a.channels, 6);
    assert.equal(a.language, "en");

    assert.equal(report.subtitles.length, 1);
    assert.equal(report.subtitles[0].language, "ar");
    assert.equal(report.chapters.length, 2);
    assert.equal(report.chapters[1].title, "Climax");
    assert.ok(report.gps);
    assert.ok(Math.abs(report.gps.lat - 59.9139) < 0.001);
    assert.ok(report.health.some((h) => h.code === "gps-location"));
    assert.ok(report.health.some((h) => h.code === "fast-start"));
});

test("MP4 parser flags moov-at-end, VFR, Apple hev1 tag, and missing audio", async () => {
    const mp4 = makeMp4({
        fastStart: false,
        videoCodec: "hev1",
        vfr: true,
        audio: "none",
    });
    const report = await inspectVirtual("clip.mp4", mp4);
    assert.equal(report.container.fastStart, false);
    assert.equal(report.video[0].fpsMode, "VFR");
    assert.ok(report.health.some((h) => h.code === "moov-at-end"));
    assert.ok(report.health.some((h) => h.code === "vfr"));
    assert.ok(report.health.some((h) => h.code === "apple-hev1"));
    assert.ok(report.health.some((h) => h.code === "no-audio"));
});

test("Matroska MKV parser reads HDR10, Dolby Vision, per-track BPS tags, chapters, forced PGS subs, and attachments", async () => {
    const report = await inspectVirtual("movie.mkv", makeMkv(false));
    assert.equal(report.container.format, "Matroska");
    assert.equal(report.container.title, "Fjord Demo");
    assert.equal(report.container.writingApp, "mkvmerge v86.0");
    assert.equal(report.container.duration, 120);

    const v = report.video[0];
    assert.equal(v.codec, "H.265 / HEVC");
    assert.equal(v.width, 3840);
    assert.equal(v.height, 2160);
    assert.equal(v.bitDepth, 10);
    assert.equal(v.dolbyVision?.profile, 8);
    assert.equal(v.maxCll, 1000);
    assert.equal(v.bitrate, 18_500_000);
    assert.equal(v.frameCount, 2877);

    const a = report.audio[0];
    assert.equal(a.codec, "DTS-HD MA");
    assert.equal(a.channels, 8);
    assert.equal(a.bitDepth, 24);
    assert.equal(a.bitrate, 3_200_000);
    assert.equal(a.bitrateMode, "Lossless");

    assert.equal(report.subtitles[0].format, "PGS (Blu-ray)");
    assert.equal(report.subtitles[0].flags.forced, true);
    assert.equal(report.subtitles[0].language, "ar");
    assert.equal(report.chapters.length, 2);
    assert.equal(report.attachments[0].name, "OpenSans.ttf");
});

test("Audio parsers decode FLAC Hi-Res, WAV 24/96, MP3 VBR/LAME, Ogg Opus, and MPEG-TS", async () => {
    const flac = await inspectVirtual("dawn.flac", makeFlac());
    assert.equal(flac.container.format, "FLAC");
    assert.equal(flac.audio[0].bitDepth, 24);
    assert.equal(flac.audio[0].sampleRate, 96000);
    assert.equal(flac.audio[0].replayGainTrack, "-5.20 dB");
    assert.equal(flac.audioTier, "Hi-Res Lossless");
    assert.ok(flac.container.md5);

    const wav = await inspectVirtual("master.wav", makeWav(96000, 24, 2, 10));
    assert.equal(wav.container.format, "WAV");
    assert.equal(wav.audio[0].bitDepth, 24);
    assert.equal(wav.audio[0].sampleRate, 96000);
    assert.equal(wav.audioTier, "Hi-Res Lossless");

    const mp3 = await inspectVirtual("drive.mp3", makeMp3());
    assert.equal(mp3.container.format, "MP3");
    assert.equal(mp3.audio[0].bitrateMode, "VBR");
    assert.equal(mp3.audio[0].encoder, "LAME3.100");
    assert.equal(mp3.container.title, "Night Drive");

    const opus = await inspectVirtual("voice.opus", makeOggOpus(30));
    assert.equal(opus.container.format, "Ogg");
    assert.equal(opus.audio[0].codec, "Opus");
    assert.equal(opus.container.duration, 30);

    const ts = await inspectVirtual("broadcast.mts", makeMpegTs());
    assert.equal(ts.container.format, "MPEG-TS");
    assert.equal(ts.video[0].codec, "H.265 / HEVC");
    assert.equal(ts.audio[0].codec, "AC-3");
    assert.equal(ts.audio[0].language, "en");
    assert.equal(ts.subtitles[0].format, "PGS (Blu-ray)");
    assert.equal(ts.container.duration, 60);
});

test("container sniffer detects misnamed containers and survives empty or corrupt bytes", async () => {
    // MKV bytes disguised with a .mp4 extension.
    const misnamed = await inspectVirtual("fake.mp4", makeMkv(false));
    assert.equal(misnamed.container.format, "Matroska");
    assert.equal(misnamed.container.extensionMismatch, true);
    assert.ok(misnamed.health.some((h) => h.code === "extension-mismatch"));

    // Empty and garbage bytes never throw RangeError.
    const empty = await inspectVirtual("empty.mp4", new Uint8Array(0));
    assert.equal(empty.container.format, "Unknown");
    const garbage = await inspectVirtual("corrupt.mkv", Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0xff, 0xff, 0x99));
    assert.equal(garbage.container.format, "Matroska");
    assert.equal(sniffContainer(Uint8Array.of(1, 2, 3), "mp4"), "Unknown");
});

test("resolution tier labels standard broadcast sizes accurately without mislabeling desktop captures", () => {
    assert.equal(resolutionTierOf(3840, 2160), "4K UHD");
    assert.equal(resolutionTierOf(2160, 3840), "4K UHD");
    assert.equal(resolutionTierOf(2560, 1440), "1440p QHD");
    assert.equal(resolutionTierOf(1920, 1080), "1080p FHD");
    assert.equal(resolutionTierOf(1080, 1920), "1080p FHD");
    assert.equal(resolutionTierOf(1600, 1000), "1600 × 1000");
    assert.equal(resolutionTierOf(1440, 900), "1440 × 900");
    assert.equal(resolutionTierOf(1280, 720), "720p HD");
    assert.equal(resolutionTierOf(854, 480), "480p SD");
    assert.equal(shortResolutionOf(1600, 1000), "1000p");
    assert.equal(shortResolutionOf(1280, 720), "720p");
    assert.equal(shortResolutionOf(1920, 1080), "1080p");
});
