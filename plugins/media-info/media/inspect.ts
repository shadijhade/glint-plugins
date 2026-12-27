// Unified media inspector: magic-byte sniffing, container dispatch, derived metrics, and health diagnostics.

import { format, type Item } from "glint";
import { say } from "../words.ts";
import { parseAdtsAac, parseCaf, parseFlac, parseMp3, parseOgg } from "./audio.ts";
import { parseEbml } from "./ebml.ts";
import { parseIso } from "./iso.ts";
import { detectTsPacketSize, parseAsf, parseFlv, parseMpegTs } from "./other.ts";
import { decodeAscii, FileSource, toHex } from "./reader.ts";
import { parseAiff, parseRiff } from "./riff.ts";
import { findSidecarSubtitles } from "./sidecars.ts";
import {
    AUDIO_TYPES,
    type AudioTrack,
    type ContainerFormat,
    type HealthNote,
    type InspectOptions,
    type MediaReport,
    VIDEO_TYPES,
    type VideoTrack,
} from "./types.ts";

const VIDEO_EXT_SET = new Set<string>(VIDEO_TYPES);
const AUDIO_EXT_SET = new Set<string>(AUDIO_TYPES);

/** Expected container format(s) for each file extension, used to spot misnamed containers. */
const EXPECTED_CONTAINERS: Record<string, ContainerFormat[]> = {
    mp4: ["MP4"],
    m4v: ["MP4"],
    m4a: ["MP4"],
    m4b: ["MP4"],
    "3gp": ["MP4"],
    "3g2": ["MP4"],
    f4v: ["MP4", "FLV"],
    mov: ["QuickTime", "MP4"],
    mkv: ["Matroska"],
    mka: ["Matroska"],
    webm: ["WebM", "Matroska"],
    avi: ["AVI"],
    wav: ["WAV"],
    aif: ["AIFF"],
    aiff: ["AIFF"],
    mp3: ["MP3"],
    flac: ["FLAC"],
    ogg: ["Ogg"],
    oga: ["Ogg"],
    ogv: ["Ogg"],
    opus: ["Ogg"],
    wmv: ["ASF"],
    wma: ["ASF"],
    asf: ["ASF"],
    flv: ["FLV"],
    mts: ["MPEG-TS"],
    m2ts: ["MPEG-TS"],
    aac: ["AAC", "MP4"],
    caf: ["CAF"],
};

export function isMediaExtension(ext: string): boolean {
    const lower = ext.toLowerCase();
    return VIDEO_EXT_SET.has(lower) || AUDIO_EXT_SET.has(lower);
}

/** Sniffs the real container format from leading magic bytes, independent of file extension. */
export function sniffContainer(head: Uint8Array, extension: string): ContainerFormat {
    if (head.length >= 12) {
        const b4 = decodeAscii(head.subarray(4, 8));
        if (b4 === "ftyp" || b4 === "moov" || b4 === "mdat" || b4 === "wide" || b4 === "free" || b4 === "skip") {
            const brand = decodeAscii(head.subarray(8, 12));
            return brand === "qt  " ? "QuickTime" : "MP4";
        }
    }
    if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
        const headStr = decodeAscii(head.subarray(0, Math.min(head.length, 64))).toLowerCase();
        return headStr.includes("webm") ? "WebM" : "Matroska";
    }
    if (head.length >= 12) {
        const sig = decodeAscii(head.subarray(0, 4));
        const form = decodeAscii(head.subarray(8, 12));
        if ((sig === "RIFF" || sig === "RF64") && form === "AVI ") return "AVI";
        if ((sig === "RIFF" || sig === "RF64") && form === "WAVE") return "WAV";
        if (sig === "FORM" && (form === "AIFF" || form === "AIFC")) return "AIFF";
        if (sig === "fLaC") return "FLAC";
        if (sig === "OggS") return "Ogg";
        if (sig === "caff") return "CAF";
        if (head[0] === 0x46 && head[1] === 0x4c && head[2] === 0x56 && head[3] === 0x01) return "FLV";
    }
    if (head.length >= 16 && toHex(head.subarray(0, 16)) === "3026b2758e66cf11a6d900aa0062ce6c") {
        return "ASF";
    }
    if (head.length >= 3 && decodeAscii(head.subarray(0, 3)) === "ID3") {
        return extension.toLowerCase() === "aac" ? "AAC" : "MP3";
    }
    if (head.length >= 4 && head[0] === 0xff && (head[1] & 0xf6) === 0xf0 && extension.toLowerCase() === "aac") {
        return "AAC";
    }
    if (head.length >= 4 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) {
        return "MP3";
    }
    if (head.length >= 576 && detectTsPacketSize(head)) {
        return "MPEG-TS";
    }
    return "Unknown";
}

/**
 * Inspects a media `Item` using bounded header reads (never reading multi-GB media payloads).
 * In `quick` mode, caps read budget tightly for responsive file-list columns and marks.
 */
export async function inspectMedia(item: Item, options: InspectOptions = {}): Promise<MediaReport> {
    const quick = options.quick ?? false;
    const includeCover = options.cover ?? !quick;
    const wantSidecars = options.sidecars ?? !quick;

    const budget = quick ? 2 * 1024 * 1024 : 16 * 1024 * 1024;
    const source = new FileSource(item, { budget, chunkSize: quick ? 32 * 1024 : 64 * 1024 });
    const head = await source.read(0, Math.min(source.size, 1024));
    const detected = sniffContainer(head, item.type);

    const report: MediaReport = {
        path: item.path,
        name: item.name,
        extension: item.type.toLowerCase(),
        size: item.size,
        modified: item.modified,
        container: { format: detected },
        video: [],
        audio: [],
        subtitles: [],
        sidecars: [],
        chapters: [],
        attachments: [],
        tags: [],
        health: [],
        quick,
    };

    if (item.size === 0) return report;

    if (detected === "MP4" || detected === "QuickTime") {
        const parsed = await parseIso(source, includeCover);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.subtitles = parsed.subtitles;
        report.chapters = parsed.chapters;
        report.tags = parsed.tags;
        report.cover = parsed.cover;
        report.gps = parsed.gps;
    } else if (detected === "Matroska" || detected === "WebM") {
        const parsed = await parseEbml(source, includeCover, quick);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.subtitles = parsed.subtitles;
        report.chapters = parsed.chapters;
        report.attachments = parsed.attachments;
        report.tags = parsed.tags;
        report.cover = parsed.cover;
    } else if (detected === "AVI" || detected === "WAV") {
        const parsed = await parseRiff(source);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.subtitles = parsed.subtitles;
        report.chapters = parsed.chapters;
        report.tags = parsed.tags;
    } else if (detected === "AIFF") {
        const parsed = await parseAiff(source);
        report.container = parsed.container;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
    } else if (detected === "MP3") {
        const parsed = await parseMp3(source, includeCover);
        report.container = parsed.container;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
        report.cover = parsed.cover;
    } else if (detected === "FLAC") {
        const parsed = await parseFlac(source, includeCover);
        report.container = parsed.container;
        report.audio = parsed.audio;
        report.chapters = parsed.chapters;
        report.tags = parsed.tags;
        report.cover = parsed.cover;
    } else if (detected === "Ogg") {
        const parsed = await parseOgg(source);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
    } else if (detected === "AAC") {
        const parsed = await parseAdtsAac(source);
        report.container = parsed.container;
        report.audio = parsed.audio;
    } else if (detected === "CAF") {
        const parsed = await parseCaf(source);
        report.container = parsed.container;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
    } else if (detected === "ASF") {
        const parsed = await parseAsf(source);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
    } else if (detected === "FLV") {
        const parsed = await parseFlv(source);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.tags = parsed.tags;
    } else if (detected === "MPEG-TS") {
        const parsed = await parseMpegTs(source);
        report.container = parsed.container;
        report.video = parsed.video;
        report.audio = parsed.audio;
        report.subtitles = parsed.subtitles;
        report.tags = parsed.tags;
    }

    // Check external subtitle sidecars for video files when requested.
    if (wantSidecars && (report.video.length > 0 || VIDEO_EXT_SET.has(report.extension))) {
        report.sidecars = await findSidecarSubtitles(item, !quick);
    }

    enrichReport(report);
    return report;
}

/** Computes derived quality tiers, BPP efficiency, mismatch flags, and diagnostic health notes. */
export function enrichReport(report: MediaReport): void {
    const expected = EXPECTED_CONTAINERS[report.extension];
    if (expected && report.container.format !== "Unknown" && !expected.includes(report.container.format)) {
        report.container.extensionMismatch = true;
    }

    const v = report.video[0];
    if (v && v.width > 0 && v.height > 0) {
        const dispW = v.displayWidth ?? v.width;
        const dispH = v.displayHeight ?? v.height;
        report.resolutionTier = resolutionTierOf(dispW, dispH);

        const vBitrate = v.bitrate ?? estimateVideoBitrate(report);
        if (vBitrate && v.fps && v.fps > 0) {
            report.bpp = vBitrate / (v.width * v.height * v.fps);
        }
    }

    const a = report.audio[0];
    if (a) {
        report.audioTier = audioTierOf(a);
    }

    report.health = buildHealthNotes(report);
}

/** Classifies resolution using long & short edges while avoiding mislabeling non-standard desktop captures. */
export function resolutionTierOf(width: number, height: number): string {
    const longEdge = Math.max(width, height);
    const shortEdge = Math.min(width, height);
    if (longEdge >= 7680 || shortEdge >= 4320) return "8K UHD";
    if (longEdge >= 5120 || shortEdge >= 2880) return "5K";
    if (longEdge >= 3840 || shortEdge >= 2160) return "4K UHD";
    if (longEdge >= 2560 || shortEdge >= 1440) return "1440p QHD";
    if (longEdge >= 1920 || shortEdge >= 1080) return "1080p FHD";
    if (shortEdge > 768) return `${width} × ${height}`;
    if (longEdge >= 1280 || shortEdge >= 720) return "720p HD";
    if (shortEdge >= 576) return "576p SD";
    if (shortEdge >= 480) return "480p SD";
    if (shortEdge >= 360) return "360p";
    return `${width} × ${height}`;
}

/** Short resolution tag for compact badges and rename tokens ("4K", "1080p", "1000p", "720p"). */
export function shortResolutionOf(width: number, height: number): string {
    const longEdge = Math.max(width, height);
    const shortEdge = Math.min(width, height);
    if (longEdge >= 7680 || shortEdge >= 4320) return "8K";
    if (longEdge >= 5120 || shortEdge >= 2880) return "5K";
    if (longEdge >= 3840 || shortEdge >= 2160) return "4K";
    if (longEdge >= 2560 || shortEdge >= 1440) return "1440p";
    if (longEdge >= 1920 || shortEdge >= 1080) return "1080p";
    if (shortEdge > 768) return `${shortEdge}p`;
    if (longEdge >= 1280 || shortEdge >= 720) return "720p";
    if (shortEdge >= 576) return "576p";
    if (shortEdge >= 480) return "480p";
    if (shortEdge >= 360) return "360p";
    return `${shortEdge}p`;
}

export function audioTierOf(track: AudioTrack): string {
    if (track.spatial) return track.spatial;
    if (track.bitrateMode === "Lossless") {
        if ((track.bitDepth ?? 0) >= 24 || (track.sampleRate ?? 0) > 48000) return "Hi-Res Lossless";
        return "Lossless";
    }
    if ((track.bitrate ?? 0) >= 256_000) return "High Bitrate";
    return "Standard";
}

function estimateVideoBitrate(report: MediaReport): number | undefined {
    const overall = report.container.bitrate;
    if (!overall) return undefined;
    const audioSum = report.audio.reduce((sum, a) => sum + (a.bitrate ?? 0), 0);
    const est = overall - audioSum;
    return est > 0 ? est : overall;
}

function buildHealthNotes(report: MediaReport): HealthNote[] {
    const notes: HealthNote[] = [];
    const v: VideoTrack | undefined = report.video[0];
    const a: AudioTrack | undefined = report.audio[0];

    if (report.container.extensionMismatch) {
        notes.push({
            code: "extension-mismatch",
            severity: "bad",
            label: say("Container mismatch"),
            detail: say("Its extension is .{ext}, but its bytes are {format}", {
                ext: report.extension,
                format: report.container.format,
            }),
        });
    }

    if (v?.dolbyVision) {
        notes.push({
            code: "dolby-vision",
            severity: "good",
            label: v.dolbyVision.label,
            detail: say("Dynamic HDR metadata detected (Level {level})", { level: v.dolbyVision.level }),
        });
    } else if (v?.hdr) {
        notes.push({
            code: "hdr",
            severity: "good",
            label: v.hdr,
            detail: v.maxCll
                ? say("High dynamic range video (MaxCLL {cll} nits)", { cll: format.number(v.maxCll) })
                : say("High dynamic range video"),
        });
    }

    if (a?.spatial) {
        notes.push({
            code: "spatial-audio",
            severity: "good",
            label: a.spatial,
            detail: say("Object-based spatial audio track"),
        });
    } else if (report.audioTier === "Hi-Res Lossless" && a) {
        notes.push({
            code: "hires-audio",
            severity: "good",
            label: say("Hi-Res Lossless"),
            detail: format.facts([
                a.bitDepth && say("{bits}-bit", { bits: a.bitDepth }),
                a.sampleRate && say("{rate} kHz", { rate: format.number(a.sampleRate / 1000, 1) }),
            ]),
        });
    } else if (report.audioTier === "Lossless" && report.video.length === 0) {
        notes.push({
            code: "lossless-audio",
            severity: "info",
            label: say("Lossless audio"),
            detail: say("No lossy compression"),
        });
    }

    if (report.container.fastStart === true) {
        notes.push({
            code: "fast-start",
            severity: "good",
            label: say("Fast Start"),
            detail: say("The moov header comes before media data, so streaming begins at once"),
        });
    } else if (report.container.fastStart === false) {
        notes.push({
            code: "moov-at-end",
            severity: "warn",
            label: say("No Fast Start"),
            detail: say("The moov header sits at the end of the file, which slows web playback"),
        });
    }

    if (v?.fpsMode === "VFR") {
        notes.push({
            code: "vfr",
            severity: "warn",
            label: say("Variable frame rate"),
            detail: say("Frame timings vary across the clip; video editors can drift out of sync"),
        });
    }

    if (v?.scanType === "Interlaced") {
        notes.push({
            code: "interlaced",
            severity: "warn",
            label: say("Interlaced video"),
            detail: say("Interlaced fields require deinterlacing on progressive displays"),
        });
    }

    if (v && report.audio.length === 0) {
        notes.push({
            code: "no-audio",
            severity: "info",
            label: say("No audio track"),
            detail: say("This video file contains no audio streams"),
        });
    }

    if (v?.codecId === "hev1" && (report.container.format === "MP4" || report.container.format === "QuickTime")) {
        notes.push({
            code: "apple-hev1",
            severity: "info",
            label: say("HEVC tag hev1"),
            detail: say("Apple QuickTime and iOS expect the hvc1 codec tag for HEVC playback"),
        });
    }

    if (v && v.codec.includes("H.264") && (v.bitDepth ?? 8) >= 10) {
        notes.push({
            code: "hi10p",
            severity: "warn",
            label: say("H.264 10-bit (Hi10P)"),
            detail: say("Most TVs, phones and hardware decoders do not support 10-bit H.264"),
        });
    }

    if (report.gps) {
        notes.push({
            code: "gps-location",
            severity: "warn",
            label: say("Embedded GPS location"),
            detail: say("This file stores recording coordinates ({lat}, {lon})", {
                lat: report.gps.lat.toFixed(4),
                lon: report.gps.lon.toFixed(4),
            }),
        });
    }

    if (report.sidecars.length > 0) {
        notes.push({
            code: "external-subtitles",
            severity: "info",
            label: say("{n} external subtitles", { n: report.sidecars.length }),
            detail: say("Matching subtitle files were found next to this video"),
        });
    }

    return notes;
}
