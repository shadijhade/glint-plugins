// Formatters for MediaInfo text tree, JSON, CSV, Markdown, OGM chapters, and compact one-line summaries.

import { format } from "glint";
import { say } from "../words.ts";
import { languageLabel, shortLanguage } from "./languages.ts";
import type { AudioTrack, ChapterInfo, MediaReport, SubtitleTrack, TrackFlags, VideoTrack } from "./types.ts";

/** Formats a bitrate in bits/s cleanly as "18.4 Mbit/s" or "320 kbit/s". */
export function formatBitrate(bps?: number): string | undefined {
    if (!bps || !Number.isFinite(bps) || bps <= 0) return undefined;
    if (bps >= 1_000_000) {
        return say("{rate} Mbit/s", { rate: format.number(bps / 1_000_000, bps >= 10_000_000 ? 1 : 2) });
    }
    return say("{rate} kbit/s", { rate: format.number(Math.round(bps / 1_000)) });
}

/** Formats sample rate as "48 kHz" or "44.1 kHz". */
export function formatSampleRate(hz?: number): string | undefined {
    if (!hz || hz <= 0) return undefined;
    const khz = hz / 1000;
    const digits = Number.isInteger(khz) ? 0 : 1;
    return say("{rate} kHz", { rate: format.number(khz, digits) });
}

/** Formats FPS cleanly: 23.976, 29.97, 24, 30, 60. */
export function formatFps(fps?: number): string | undefined {
    if (!fps || !Number.isFinite(fps) || fps <= 0) return undefined;
    const rounded = Math.round(fps);
    const digits = Math.abs(fps - rounded) < 0.01 ? 0 : Math.abs(fps - 23.976) < 0.01 ? 3 : 2;
    return say("{fps} fps", { fps: format.number(digits === 0 ? rounded : fps, digits) });
}

/** Precise timecode HH:MM:SS.mmm for chapters and MediaInfo reports. */
export function formatTimecode(seconds: number): string {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    const ms = Math.round((safe - Math.floor(safe)) * 1000);
    let total = Math.floor(safe);
    if (ms === 1000) total += 1;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const two = (n: number) => String(n).padStart(2, "0");
    return `${two(h)}:${two(m)}:${two(s)}.${String(ms % 1000).padStart(3, "0")}`;
}

/** Compact localized flag labels for a track. */
export function formatFlags(flags: TrackFlags): string {
    const out: string[] = [];
    if (flags.default) out.push(say("Default"));
    if (flags.forced) out.push(say("Forced"));
    if (flags.original) out.push(say("Original"));
    if (flags.commentary) out.push(say("Commentary"));
    if (flags.hearingImpaired) out.push(say("SDH"));
    if (flags.visualImpaired) out.push(say("Audio Description"));
    return format.facts(out);
}

/** Crisp one-line hero summary for the preview pane and clipboard copy. */
export function oneLineSummary(report: MediaReport): string {
    const v = report.video[0];
    const a = report.audio[0];
    const parts: (string | false | undefined)[] = [];

    if (v) {
        parts.push(report.resolutionTier);
        parts.push(shortVideoCodec(v));
        if (v.bitDepth && v.bitDepth > 8) parts.push(say("{bits}-bit", { bits: v.bitDepth }));
        if (v.hdr) parts.push(v.hdr);
        if (v.fps) parts.push(formatFps(v.fps));
    } else if (a) {
        parts.push(a.codec);
        if (a.spatial) parts.push(a.spatial);
        if (a.bitDepth) parts.push(say("{bits}-bit", { bits: a.bitDepth }));
        if (a.sampleRate) parts.push(formatSampleRate(a.sampleRate));
        if (a.channelLayout) parts.push(a.channelLayout);
    } else {
        parts.push(report.container.format);
    }

    if (report.container.bitrate) parts.push(formatBitrate(report.container.bitrate));
    if (report.container.duration) parts.push(format.duration(report.container.duration));
    if (v && report.audio.length > 0) {
        const audioBrief =
            report.audio.length === 1
                ? format.facts([a?.codec, a?.channelLayout])
                : say("{n} audio tracks", { n: report.audio.length });
        parts.push(audioBrief);
    }
    const subCount = report.subtitles.length + report.sidecars.length;
    if (subCount > 0) parts.push(say("{n} subtitles", { n: subCount }));

    return format.facts(parts);
}

export function shortVideoCodec(v: VideoTrack): string {
    if (v.codec.includes("HEVC")) return v.profile ? `HEVC ${v.profile}` : "HEVC";
    if (v.codec.includes("H.264")) return v.profile ? `H.264 ${v.profile}` : "H.264";
    return v.profile ? `${v.codec} ${v.profile}` : v.codec;
}

export function shortAudioSummary(tracks: readonly AudioTrack[]): string | undefined {
    const first = tracks[0];
    if (!first) return undefined;
    const base = format.facts([
        first.spatial ? `${first.codec} Atmos` : first.codec,
        first.channelLayout?.replace(" (2.0)", "").replace(" (1.0)", ""),
        tracks.length === 1 && first.sampleRate && first.bitrateMode === "Lossless"
            ? formatSampleRate(first.sampleRate)
            : undefined,
    ]);
    return tracks.length > 1 ? `${base} (+${tracks.length - 1})` : base;
}

export function shortSubtitlesSummary(report: MediaReport): string | undefined {
    const total = report.subtitles.length + report.sidecars.length;
    if (total === 0) return undefined;
    const langs: string[] = [];
    for (const s of report.subtitles) {
        const code = shortLanguage(s.language);
        if (code && !langs.includes(code)) langs.push(code);
    }
    for (const s of report.sidecars) {
        const code = shortLanguage(s.language);
        if (code && !langs.includes(code)) langs.push(code);
    }
    if (langs.length === 0) return String(total);
    const shown = langs.slice(0, 3).join(", ");
    return total > 1 ? `${shown} (${total})` : shown;
}

/** Classic MediaInfo-style structured text report. */
export function toMediaInfoText(report: MediaReport, includeTagsAndChapters = true): string {
    const sections: string[] = [];
    const pad = (key: string, val: string | number | undefined) =>
        val === undefined || val === "" ? null : `${key.padEnd(24, " ")} : ${val}`;

    const general = [
        "General",
        pad("Complete name", report.path),
        pad("Format", report.container.profile ? `${report.container.format} (${report.container.profile})` : report.container.format),
        pad("Brands", report.container.brands?.join(", ")),
        pad("File size", `${format.size(report.size)} (${format.number(report.size)} bytes)`),
        pad("Duration", report.container.duration ? `${formatTimecode(report.container.duration)} (${format.duration(report.container.duration)})` : undefined),
        pad("Overall bit rate", formatBitrate(report.container.bitrate)),
        pad("Fast Start", report.container.fastStart === undefined ? undefined : report.container.fastStart ? "Yes (moov before mdat)" : "No (moov at end)"),
        pad("Title", report.container.title),
        pad("Encoded date", report.container.created?.toISOString()),
        pad("Writing application", report.container.writingApp),
        pad("Muxing library", report.container.muxingApp),
        pad("Audio MD5", report.container.md5),
    ].filter((line): line is string => line !== null);
    sections.push(general.join("\n"));

    for (const v of report.video) {
        const lines = [
            report.video.length > 1 ? `Video #${v.index}` : "Video",
            pad("ID", v.id),
            pad("Format", v.codec),
            pad("Codec ID", v.codecId),
            pad("Format profile", [v.profile, v.level && `@L${v.level}`, v.tier && `@${v.tier}`].filter(Boolean).join("") || undefined),
            pad("HDR format", v.hdr),
            pad("Width", v.width ? `${v.width} pixels` : undefined),
            pad("Height", v.height ? `${v.height} pixels` : undefined),
            pad("Display resolution", v.displayWidth && (v.displayWidth !== v.width || v.displayHeight !== v.height) ? `${v.displayWidth} x ${v.displayHeight}` : undefined),
            pad("Display aspect ratio", v.dar),
            pad("Sample aspect ratio", v.sar),
            pad("Rotation", v.rotation ? `${v.rotation}°` : undefined),
            pad("Frame rate mode", v.fpsMode),
            pad("Frame rate", formatFps(v.fps)),
            pad("Frame count", v.frameCount ? format.number(v.frameCount) : undefined),
            pad("Bit depth", v.bitDepth ? `${v.bitDepth} bits` : undefined),
            pad("Chroma subsampling", v.chroma),
            pad("Scan type", v.scanType),
            pad("Reference frames", v.refFrames),
            pad("Bit rate", formatBitrate(v.bitrate)),
            pad("Bits/(Pixel*Frame)", v.index === 1 && report.bpp ? report.bpp.toFixed(3) : undefined),
            pad("Color range", v.colorRange),
            pad("Color primaries", v.colorPrimaries),
            pad("Transfer characteristics", v.transfer),
            pad("Matrix coefficients", v.matrix),
            pad("Mastering luminance", v.mastering?.maxLuminance ? `min: ${v.mastering.minLuminance ?? 0} cd/m2, max: ${v.mastering.maxLuminance} cd/m2` : undefined),
            pad("Maximum Content Light Level", v.maxCll ? `${v.maxCll} cd/m2` : undefined),
            pad("Maximum Frame-Average Light", v.maxFall ? `${v.maxFall} cd/m2` : undefined),
            pad("Language", languageLabel(v.language)),
            pad("Title", v.title),
            pad("Flags", formatFlags(v.flags)),
            pad("Writing library", v.encoder),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    for (const a of report.audio) {
        const lines = [
            report.audio.length > 1 ? `Audio #${a.index}` : "Audio",
            pad("ID", a.id),
            pad("Format", a.codec),
            pad("Codec ID", a.codecId),
            pad("Format profile", a.profile),
            pad("Spatial audio", a.spatial),
            pad("Bit rate mode", a.bitrateMode),
            pad("Bit rate", formatBitrate(a.bitrate)),
            pad("Channel(s)", a.channels ? `${a.channels} (${a.channelLayout ?? a.channels})` : undefined),
            pad("Sampling rate", formatSampleRate(a.sampleRate)),
            pad("Bit depth", a.bitDepth ? `${a.bitDepth} bits` : undefined),
            pad("Compression ratio", a.compressionRatio ? `${(a.compressionRatio * 100).toFixed(1)}% of PCM` : undefined),
            pad("ReplayGain track", a.replayGainTrack),
            pad("ReplayGain album", a.replayGainAlbum),
            pad("Language", languageLabel(a.language)),
            pad("Title", a.title),
            pad("Flags", formatFlags(a.flags)),
            pad("Writing library", a.encoder),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    for (const s of report.subtitles) {
        const lines = [
            report.subtitles.length > 1 ? `Text #${s.index}` : "Text",
            pad("ID", s.id),
            pad("Format", s.format),
            pad("Codec ID", s.codecId),
            pad("Language", languageLabel(s.language)),
            pad("Title", s.title),
            pad("Count of elements", s.frameCount ? format.number(s.frameCount) : undefined),
            pad("Flags", formatFlags(s.flags)),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    if (report.sidecars.length > 0) {
        const lines = [
            "External Subtitles",
            ...report.sidecars.map((sc) =>
                pad(
                    sc.subfolder ? `${sc.subfolder}/${sc.name}` : sc.name,
                    format.facts([
                        sc.format,
                        languageLabel(sc.language),
                        sc.forced && "Forced",
                        sc.sdh && "SDH",
                        sc.cueCount && `${sc.cueCount} cues`,
                    ]),
                ),
            ),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    if (includeTagsAndChapters && report.chapters.length > 0) {
        const lines = [
            "Menu / Chapters",
            ...report.chapters.map((ch) => pad(formatTimecode(ch.start), ch.title ?? `Chapter ${ch.index}`)),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    if (report.attachments.length > 0) {
        const lines = [
            "Attachments",
            ...report.attachments.map((att) => pad(att.name, format.facts([att.mimeType, format.size(att.size)]))),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    if (includeTagsAndChapters && report.tags.length > 0) {
        const lines = [
            "Metadata Tags",
            ...report.tags.map((t) => pad(t.scope === "General" ? t.key : `${t.scope} / ${t.key}`, t.value)),
        ].filter((line): line is string => line !== null);
        sections.push(lines.join("\n"));
    }

    return `${sections.join("\n\n")}\n`;
}

/** Exports clean JSON without raw binary cover bytes. */
export function toMediaInfoJson(reports: readonly MediaReport[], includeTagsAndChapters = true): string {
    const clean = (r: MediaReport) => ({
        name: r.name,
        path: r.path,
        size: r.size,
        container: r.container,
        resolutionTier: r.resolutionTier,
        audioTier: r.audioTier,
        bpp: r.bpp !== undefined ? Number(r.bpp.toFixed(4)) : undefined,
        video: r.video,
        audio: r.audio,
        subtitles: r.subtitles,
        sidecars: r.sidecars,
        attachments: r.attachments,
        chapters: includeTagsAndChapters ? r.chapters : undefined,
        tags: includeTagsAndChapters ? r.tags : undefined,
        gps: r.gps,
        health: r.health,
    });
    return JSON.stringify(reports.length === 1 ? clean(reports[0]) : reports.map(clean), null, 2);
}

/** Exports one or many reports as RFC 4180 CSV. */
export function toMediaInfoCsv(reports: readonly MediaReport[]): string {
    const headers = [
        "File",
        "Container",
        "Size (bytes)",
        "Duration (s)",
        "Overall Bitrate (kbps)",
        "Resolution",
        "Tier",
        "Video Codec",
        "Profile",
        "FPS",
        "FPS Mode",
        "Bit Depth",
        "Chroma",
        "HDR",
        "BPP",
        "Audio Codec",
        "Channels",
        "Sample Rate (Hz)",
        "Audio Bitrate (kbps)",
        "Audio Tracks",
        "Subtitles",
        "Chapters",
        "Fast Start",
    ];
    const esc = (v: unknown): string => {
        const s = v === undefined || v === null ? "" : String(v);
        return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const rows = reports.map((r) => {
        const v = r.video[0];
        const a = r.audio[0];
        return [
            r.name,
            r.container.format,
            r.size,
            r.container.duration !== undefined ? r.container.duration.toFixed(3) : "",
            r.container.bitrate ? Math.round(r.container.bitrate / 1000) : "",
            v && v.width ? `${v.width}x${v.height}` : "",
            r.resolutionTier ?? "",
            v?.codec ?? "",
            v?.profile ?? "",
            v?.fps !== undefined ? v.fps.toFixed(3) : "",
            v?.fpsMode ?? "",
            v?.bitDepth ?? a?.bitDepth ?? "",
            v?.chroma ?? "",
            v?.hdr ?? (v ? "SDR" : ""),
            r.bpp !== undefined ? r.bpp.toFixed(3) : "",
            a?.codec ?? "",
            a?.channelLayout ?? a?.channels ?? "",
            a?.sampleRate ?? "",
            a?.bitrate ? Math.round(a.bitrate / 1000) : "",
            r.audio.length,
            r.subtitles.length + r.sidecars.length,
            r.chapters.length,
            r.container.fastStart === undefined ? "" : r.container.fastStart ? "Yes" : "No",
        ]
            .map(esc)
            .join(",");
    });
    return `${headers.join(",")}\n${rows.join("\n")}\n`;
}

/** Exports one or many reports as a Markdown table or detailed single-file report. */
export function toMediaInfoMarkdown(reports: readonly MediaReport[]): string {
    if (reports.length === 1) {
        const r = reports[0];
        return `# ${r.name}\n\n${oneLineSummary(r)}\n\n\`\`\`text\n${toMediaInfoText(r)}\`\`\`\n`;
    }
    const header = "| File | Container | Duration | Size | Video | Resolution | Bitrate | Audio | Subtitles |";
    const sep = "| :--- | :--- | ---: | ---: | :--- | :--- | ---: | :--- | :--- |";
    const lines = reports.map((r) => {
        const v = r.video[0];
        const vid = v ? format.facts([shortVideoCodec(v), v.bitDepth && `${v.bitDepth}-bit`, v.hdr]) : "—";
        const res = v && v.width ? `${v.width} × ${v.height}` : "—";
        const dur = r.container.duration ? format.duration(r.container.duration) : "—";
        const br = formatBitrate(r.container.bitrate) ?? "—";
        const aud = shortAudioSummary(r.audio) ?? "—";
        const sub = shortSubtitlesSummary(r) ?? "—";
        const safe = (s: string) => s.replaceAll("|", "\\|");
        return `| ${safe(r.name)} | ${safe(r.container.format)} | ${dur} | ${format.size(r.size)} | ${safe(vid)} | ${res} | ${br} | ${safe(aud)} | ${safe(sub)} |`;
    });
    return `${header}\n${sep}\n${lines.join("\n")}\n`;
}

/** Exports chapters in standard OGM chapter format (`CHAPTER01=00:00:00.000` / `CHAPTER01NAME=...`). */
export function toOgmChapters(chapters: readonly ChapterInfo[]): string {
    return (
        chapters
            .map((ch, idx) => {
                const n = String(idx + 1).padStart(2, "0");
                return `CHAPTER${n}=${formatTimecode(ch.start)}\nCHAPTER${n}NAME=${ch.title ?? `Chapter ${idx + 1}`}`;
            })
            .join("\n") + "\n"
    );
}
