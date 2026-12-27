// Playback and delivery compatibility evaluator for Web, Apple/QuickTime, TV/Direct Play, Editing (NLE), and Messaging.

import { format } from "glint";
import { say } from "../words.ts";
import type { MediaReport } from "./types.ts";

export type CompatTarget = "web" | "apple" | "tv" | "editing" | "messaging";
export type CompatStatus = "pass" | "warn" | "fail";

export interface CompatResult {
    target: CompatTarget;
    status: CompatStatus;
    reasons: string[];
}

export const ALL_TARGETS: readonly CompatTarget[] = ["web", "apple", "tv", "editing", "messaging"];

export function targetLabel(target: CompatTarget): string {
    switch (target) {
        case "web":
            return say("Web & Browsers");
        case "apple":
            return say("Apple & QuickTime");
        case "tv":
            return say("TV & Direct Play");
        case "editing":
            return say("Video Editing (NLE)");
        case "messaging":
            return say("Messaging & Chat");
    }
}

export function statusChip(status: CompatStatus): { chip: string; tone: "good" | "warn" | "bad" } {
    if (status === "pass") return { chip: say("Ready"), tone: "good" };
    if (status === "warn") return { chip: say("Caution"), tone: "warn" };
    return { chip: say("Incompatible"), tone: "bad" };
}

/** Evaluates a single media report against a playback target. */
export function evaluateCompat(report: MediaReport, target: CompatTarget): CompatResult {
    switch (target) {
        case "web":
            return checkWeb(report);
        case "apple":
            return checkApple(report);
        case "tv":
            return checkTv(report);
        case "editing":
            return checkEditing(report);
        case "messaging":
            return checkMessaging(report);
    }
}

function worst(current: CompatStatus, next: CompatStatus): CompatStatus {
    if (current === "fail" || next === "fail") return "fail";
    if (current === "warn" || next === "warn") return "warn";
    return "pass";
}

function checkWeb(report: MediaReport): CompatResult {
    let status: CompatStatus = "pass";
    const reasons: string[] = [];
    const c = report.container.format;
    const v = report.video[0];
    const a = report.audio[0];

    const webContainers = new Set(["MP4", "WebM", "MP3", "Ogg", "WAV", "FLAC"]);
    if (!webContainers.has(c)) {
        status = worst(status, "fail");
        reasons.push(say("Container {format} is not natively supported in most browsers", { format: c }));
    }
    if (report.container.fastStart === false) {
        status = worst(status, "warn");
        reasons.push(say("The moov header sits at the end, delaying playback start over HTTP"));
    }
    if (v) {
        if (v.codec.includes("HEVC")) {
            status = worst(status, "warn");
            reasons.push(say("HEVC playback depends on browser and OS hardware decoder support"));
        } else if (!v.codec.includes("H.264") && v.codec !== "VP9" && v.codec !== "VP8" && v.codec !== "AV1") {
            status = worst(status, "fail");
            reasons.push(say("Video codec {codec} is not supported in standard web browsers", { codec: v.codec }));
        }
        if (v.codec.includes("H.264") && (v.bitDepth ?? 8) > 8) {
            status = worst(status, "fail");
            reasons.push(say("10-bit H.264 fails in most browser decoders"));
        }
        if (v.chroma && v.chroma !== "4:2:0") {
            status = worst(status, "warn");
            reasons.push(say("Chroma {chroma} can fail on hardware-accelerated browser playback", { chroma: v.chroma }));
        }
    }
    if (a) {
        const webAudio = new Set(["AAC", "Opus", "Vorbis", "MP3", "FLAC", "PCM"]);
        if (!webAudio.has(a.codec) && !a.codec.startsWith("PCM")) {
            status = worst(status, "fail");
            reasons.push(say("Audio codec {codec} is rarely playable in web browsers", { codec: a.codec }));
        }
    }
    if (reasons.length === 0) reasons.push(say("Plays natively in modern desktop and mobile browsers"));
    return { target: "web", status, reasons };
}

function checkApple(report: MediaReport): CompatResult {
    let status: CompatStatus = "pass";
    const reasons: string[] = [];
    const c = report.container.format;
    const v = report.video[0];
    const a = report.audio[0];

    const appleContainers = new Set(["MP4", "QuickTime", "MP3", "WAV", "AIFF", "CAF", "FLAC", "AAC"]);
    if (!appleContainers.has(c)) {
        status = worst(status, "fail");
        reasons.push(say("QuickTime and iOS do not open {format} containers natively", { format: c }));
    }
    if (v) {
        if (v.codecId === "hev1") {
            status = worst(status, "fail");
            reasons.push(say("HEVC uses codec tag hev1; Apple QuickTime and iOS require hvc1"));
        } else if (v.codec === "VP9" || v.codec === "VP8" || v.codec === "Theora") {
            status = worst(status, "fail");
            reasons.push(say("QuickTime does not support {codec} video", { codec: v.codec }));
        } else if (v.codec === "AV1") {
            status = worst(status, "warn");
            reasons.push(say("AV1 hardware decoding requires Apple M3 / A17 Pro or newer"));
        }
        if (v.codec.includes("H.264") && (v.bitDepth ?? 8) > 8) {
            status = worst(status, "fail");
            reasons.push(say("Apple devices do not decode 10-bit H.264"));
        }
    }
    if (a) {
        const appleAudio = new Set(["AAC", "ALAC", "AC-3", "E-AC-3", "MP3", "FLAC", "Opus"]);
        if (!appleAudio.has(a.codec) && !a.codec.startsWith("PCM")) {
            status = worst(status, "fail");
            reasons.push(say("QuickTime does not decode {codec} audio natively", { codec: a.codec }));
        }
    }
    if (reasons.length === 0) reasons.push(say("Compatible with QuickTime, macOS and iOS"));
    return { target: "apple", status, reasons };
}

function checkTv(report: MediaReport): CompatResult {
    let status: CompatStatus = "pass";
    const reasons: string[] = [];
    const v = report.video[0];
    const a = report.audio[0];

    if (v) {
        if (v.codec.includes("H.264") && (v.bitDepth ?? 8) > 8) {
            status = worst(status, "fail");
            reasons.push(say("10-bit H.264 triggers transcoding on almost all TVs and streaming boxes"));
        }
        if (v.codec.includes("ProRes") || v.codec.includes("DNxHD")) {
            status = worst(status, "fail");
            reasons.push(say("Editing codec {codec} cannot be direct-played on TVs", { codec: v.codec }));
        }
        const levelNum = v.level ? Number(v.level) : 0;
        if (levelNum > 5.1) {
            status = worst(status, "warn");
            reasons.push(say("Codec level {level} exceeds Level 5.1 supported by many TVs", { level: v.level! }));
        }
        if (v.dolbyVision && v.dolbyVision.profile === 7) {
            status = worst(status, "warn");
            reasons.push(say("Dolby Vision Profile 7 (UHD Blu-ray) often falls back to HDR10 on TV apps"));
        }
        if (v.scanType === "Interlaced") {
            status = worst(status, "warn");
            reasons.push(say("Interlaced video may force server-side transcoding"));
        }
    }
    if (a) {
        if (a.codec.includes("TrueHD") || a.codec.includes("DTS-HD")) {
            status = worst(status, "warn");
            reasons.push(say("{codec} requires eARC or an AVR; TV apps often transcode it", { codec: a.codec }));
        }
    }
    if (report.subtitles.some((s) => s.format.includes("PGS") || s.format.includes("VobSub"))) {
        status = worst(status, "warn");
        reasons.push(say("Image-based subtitles (PGS/VobSub) can trigger video burn-in on some TVs"));
    }
    if (reasons.length === 0) reasons.push(say("Ready for hardware Direct Play on modern TVs and media servers"));
    return { target: "tv", status, reasons };
}

function checkEditing(report: MediaReport): CompatResult {
    let status: CompatStatus = "pass";
    const reasons: string[] = [];
    const v = report.video[0];
    const a = report.audio[0];

    if (report.container.format === "Matroska" || report.container.format === "WebM" || report.container.format === "FLV") {
        status = worst(status, "warn");
        reasons.push(say("{format} is poorly supported in some NLE timelines; remuxing to MP4/MOV helps", { format: report.container.format }));
    }
    if (v?.fpsMode === "VFR") {
        status = worst(status, "fail");
        reasons.push(say("Variable frame rate causes audio drift in Premiere Pro, Resolve and Final Cut"));
    }
    if (v?.codec === "AV1" || v?.codec === "VP9") {
        status = worst(status, "warn");
        reasons.push(say("Long-GOP {codec} scrubs slowly on editing timelines without proxies", { codec: v.codec }));
    }
    if (v?.scanType === "Interlaced") {
        status = worst(status, "warn");
        reasons.push(say("Interlaced footage needs a matching field order or deinterlacing"));
    }
    if (v && a?.sampleRate && a.sampleRate !== 48000 && a.sampleRate !== 96000) {
        status = worst(status, "warn");
        reasons.push(say("Audio is {rate} kHz instead of the 48 kHz video-editing standard", { rate: format.number(a.sampleRate / 1000, 1) }));
    }
    if (reasons.length === 0) reasons.push(say("Constant frame rate and editing-friendly container and audio"));
    return { target: "editing", status, reasons };
}

function checkMessaging(report: MediaReport): CompatResult {
    let status: CompatStatus = "pass";
    const reasons: string[] = [];
    const v = report.video[0];
    const a = report.audio[0];

    if (v && report.container.format !== "MP4" && report.container.format !== "QuickTime") {
        status = worst(status, "fail");
        reasons.push(say("Chat apps expect MP4 for inline video playback, not {format}", { format: report.container.format }));
    }
    if (v && !v.codec.includes("H.264")) {
        status = worst(status, "warn");
        reasons.push(say("{codec} may fail inline preview in Discord, WhatsApp or Telegram", { codec: v.codec }));
    }
    if (v && ((v.bitDepth ?? 8) > 8 || (v.chroma && v.chroma !== "4:2:0"))) {
        status = worst(status, "fail");
        reasons.push(say("Messaging apps expect 8-bit 4:2:0 video for reliable inline playback"));
    }
    if (a && v && a.codec !== "AAC" && a.codec !== "MP3" && a.codec !== "Opus") {
        status = worst(status, "warn");
        reasons.push(say("Audio codec {codec} may play without sound in chat previews", { codec: a.codec }));
    }
    if (report.size > 25 * 1024 * 1024) {
        status = worst(status, "warn");
        reasons.push(say("File size ({size}) exceeds typical 10–25 MB chat upload limits", { size: format.size(report.size) }));
    }
    if (reasons.length === 0) reasons.push(say("Plays inline reliably across chat and messaging apps"));
    return { target: "messaging", status, reasons };
}
