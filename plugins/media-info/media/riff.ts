// RIFF (AVI, WAV, RF64) and IFF (AIFF, AIFC) parsers.

import { formatAspectRatio, layoutFromChannels } from "./codecs.ts";
import { decodeAscii, decodeLatin1, decodeUtf8, type FileSource, SliceReader } from "./reader.ts";
import type { AudioTrack, ChapterInfo, ContainerInfo, SubtitleTrack, TagEntry, VideoTrack } from "./types.ts";

export interface ParsedRiff {
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    subtitles: SubtitleTrack[];
    chapters: ChapterInfo[];
    tags: TagEntry[];
}

const WAVE_FORMATS: Record<number, { name: string; lossless?: boolean }> = {
    0x0001: { name: "PCM", lossless: true },
    0x0002: { name: "ADPCM" },
    0x0003: { name: "PCM (IEEE Float)", lossless: true },
    0x0006: { name: "G.711 A-law" },
    0x0007: { name: "G.711 μ-law" },
    0x0011: { name: "IMA ADPCM" },
    0x0050: { name: "MPEG Audio" },
    0x0055: { name: "MP3" },
    0x00ff: { name: "AAC" },
    0x0160: { name: "WMA v1" },
    0x0161: { name: "WMA v2" },
    0x0162: { name: "WMA Pro" },
    0x0163: { name: "WMA Lossless", lossless: true },
    0x2000: { name: "AC-3" },
    0x2001: { name: "DTS" },
    0xf1ac: { name: "FLAC", lossless: true },
};

const AVI_VIDEO_FOURCC: Record<string, string> = {
    H264: "H.264 / AVC",
    X264: "H.264 / AVC",
    AVC1: "H.264 / AVC",
    HEVC: "H.265 / HEVC",
    H265: "H.265 / HEVC",
    XVID: "Xvid (MPEG-4)",
    DIVX: "DivX (MPEG-4)",
    DX50: "DivX 5 (MPEG-4)",
    MP4V: "MPEG-4 Visual",
    MJPG: "Motion JPEG",
    FFV1: "FFV1",
    HFYU: "HuffYUV",
    UTVIDEO: "Ut Video",
    LAGS: "Lagarith",
    VP80: "VP8",
    VP90: "VP9",
    WMV3: "WMV9",
    WVC1: "VC-1",
    MPG2: "MPEG-2",
};

const RIFF_INFO_KEYS: Record<string, string> = {
    INAM: "Title",
    IART: "Artist",
    IPRD: "Album",
    ICRD: "Date",
    IGNR: "Genre",
    ICMT: "Comment",
    ISFT: "Encoder",
    ICOP: "Copyright",
    IENG: "Engineer",
    ITRK: "Track",
    ISRC: "Source",
};

/** Parses RIFF AVI or WAV/RF64 headers without reading `movi` or `data` sample payloads. */
export async function parseRiff(source: FileSource): Promise<ParsedRiff> {
    const head = await source.read(0, 16);
    const sig = decodeAscii(head.subarray(0, 4));
    const formType = decodeAscii(head.subarray(8, 12));

    if (formType === "AVI ") return parseAvi(source);
    if (formType === "WAVE") return parseWav(source, sig === "RF64");
    return {
        container: { format: "Unknown" },
        video: [],
        audio: [],
        subtitles: [],
        chapters: [],
        tags: [],
    };
}

async function parseAvi(source: FileSource): Promise<ParsedRiff> {
    const container: ContainerInfo = { format: "AVI" };
    const result: ParsedRiff = { container, video: [], audio: [], subtitles: [], chapters: [], tags: [] };

    let pos = 12;
    let totalFrames = 0;
    let microSecPerFrame = 0;
    let odmlTotalFrames = 0;

    for (let step = 0; step < 64 && pos + 8 <= source.size; step += 1) {
        const hdr = await source.read(pos, 12);
        if (hdr.length < 8) break;
        const r = new SliceReader(hdr);
        const id = r.fourcc();
        const size = r.u32le();
        const padded = size + (size & 1);
        const listType = id === "LIST" && hdr.length >= 12 ? r.fourcc() : "";

        if (id === "LIST" && listType === "hdrl") {
            const buf = await source.read(pos + 12, Math.min(size - 4, 2 * 1024 * 1024));
            const parsed = parseAviHdrl(buf, result);
            totalFrames = parsed.totalFrames;
            microSecPerFrame = parsed.microSecPerFrame;
            odmlTotalFrames = parsed.odmlTotalFrames;
        } else if (id === "LIST" && listType === "INFO") {
            const buf = await source.read(pos + 12, Math.min(size - 4, 128 * 1024));
            parseRiffInfo(buf, result.tags);
        } else if (id === "LIST" && listType === "movi") {
            // Skip media payload completely; check trailing LIST INFO if reachable? Usually before movi or small.
            pos += 8 + padded;
            continue;
        }
        if (padded === 0 && id === "\0\0\0\0") break;
        pos += 8 + padded;
    }

    const frames = odmlTotalFrames || totalFrames;
    const primaryVideo = result.video[0];
    if (primaryVideo && frames > 0 && !primaryVideo.frameCount) primaryVideo.frameCount = frames;
    if (primaryVideo?.fps && frames > 0) {
        container.duration = frames / primaryVideo.fps;
    } else if (microSecPerFrame > 0 && frames > 0) {
        container.duration = (frames * microSecPerFrame) / 1_000_000;
    }
    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }
    for (const tag of result.tags) {
        if (tag.key === "Encoder" && !container.writingApp) container.writingApp = tag.value;
        if (tag.key === "Title" && !container.title) container.title = tag.value;
    }
    return result;
}

function parseAviHdrl(bytes: Uint8Array, result: ParsedRiff) {
    let pos = 0;
    let totalFrames = 0;
    let microSecPerFrame = 0;
    let odmlTotalFrames = 0;

    while (pos + 8 <= bytes.length) {
        const r = new SliceReader(bytes, pos);
        const id = r.fourcc();
        const size = r.u32le();
        const dataStart = pos + 8;
        const dataEnd = Math.min(bytes.length, dataStart + size);
        const padded = size + (size & 1);

        if (id === "avih" && dataEnd - dataStart >= 40) {
            const ar = new SliceReader(bytes, dataStart);
            microSecPerFrame = ar.u32le();
            ar.skip(12);
            totalFrames = ar.u32le();
        } else if (id === "LIST" && dataEnd - dataStart >= 4) {
            const subType = decodeAscii(bytes.subarray(dataStart, dataStart + 4));
            if (subType === "strl") {
                parseAviStrl(bytes.subarray(dataStart + 4, dataEnd), result);
            } else if (subType === "odml") {
                const sub = bytes.subarray(dataStart + 4, dataEnd);
                if (sub.length >= 12 && decodeAscii(sub.subarray(0, 4)) === "dmlh") {
                    odmlTotalFrames = new SliceReader(sub, 8).u32le();
                }
            }
        }
        if (pos + 8 + padded <= pos) break;
        pos += 8 + padded;
    }
    return { totalFrames, microSecPerFrame, odmlTotalFrames };
}

function parseAviStrl(bytes: Uint8Array, result: ParsedRiff): void {
    let fccType = "";
    let fccHandler = "";
    let scale = 0;
    let rate = 0;
    let length = 0;
    let strf: Uint8Array | undefined;
    let name: string | undefined;

    let pos = 0;
    while (pos + 8 <= bytes.length) {
        const r = new SliceReader(bytes, pos);
        const id = r.fourcc();
        const size = r.u32le();
        const start = pos + 8;
        const end = Math.min(bytes.length, start + size);
        const padded = size + (size & 1);

        if (id === "strh" && end - start >= 48) {
            const sr = new SliceReader(bytes, start);
            fccType = sr.fourcc();
            fccHandler = sr.fourcc();
            sr.skip(12); // flags, priority, language, initialFrames
            scale = sr.u32le();
            rate = sr.u32le();
            sr.skip(4); // start
            length = sr.u32le();
        } else if (id === "strf") {
            strf = bytes.subarray(start, end);
        } else if (id === "strn") {
            name = decodeLatin1(bytes.subarray(start, end));
        }
        if (pos + 8 + padded <= pos) break;
        pos += 8 + padded;
    }

    const fps = scale > 0 && rate > 0 ? rate / scale : undefined;

    if (fccType === "vids" && strf && strf.length >= 40) {
        const vr = new SliceReader(strf);
        vr.skip(4); // biSize
        const width = Math.abs(vr.u32le());
        const height = Math.abs(vr.u32le());
        vr.skip(2); // planes
        const bitCount = vr.u16le();
        const comp = vr.fourcc().toUpperCase().trim();
        const fourcc = comp || fccHandler.toUpperCase().trim();
        result.video.push({
            index: result.video.length + 1,
            codec: AVI_VIDEO_FOURCC[fourcc] ?? (fourcc || "Video"),
            codecId: fourcc || undefined,
            width,
            height,
            displayWidth: width,
            displayHeight: height,
            dar: formatAspectRatio(width, height),
            fps: fps && fps > 0.5 && fps < 1000 ? fps : undefined,
            frameCount: length || undefined,
            bitDepth: bitCount === 24 || bitCount === 32 ? 8 : undefined,
            duration: fps && length > 0 ? length / fps : undefined,
            title: name || undefined,
            flags: { default: result.video.length === 0 },
        });
    } else if (fccType === "auds" && strf && strf.length >= 16) {
        const audio = parseWaveFormatEx(strf, result.audio.length + 1, name);
        result.audio.push(audio);
    } else if (fccType === "txts") {
        result.subtitles.push({
            index: result.subtitles.length + 1,
            format: "AVI Subtitle",
            codecId: fccHandler || undefined,
            title: name || undefined,
            flags: {},
        });
    }
}

export function parseWaveFormatEx(bytes: Uint8Array, index: number, title?: string): AudioTrack {
    const r = new SliceReader(bytes);
    let formatTag = r.u16le();
    const channels = r.u16le();
    const sampleRate = r.u32le();
    const avgBytesPerSec = r.u32le();
    r.skip(2); // blockAlign
    let bitsPerSample = r.u16le();
    let channelMask = 0;

    // WAVE_FORMAT_EXTENSIBLE (0xFFFE) carries true bit depth, channel mask, and subformat GUID.
    if (formatTag === 0xfffe && bytes.length >= 40) {
        r.skip(2); // cbSize
        const validBits = r.u16le();
        if (validBits > 0) bitsPerSample = validBits;
        channelMask = r.u32le();
        formatTag = r.u16le(); // First 16 bits of standard KSDATAFORMAT_SUBTYPE GUID match wFormatTag.
    }

    const fmt = WAVE_FORMATS[formatTag];
    const codec = fmt?.name ?? `Format 0x${formatTag.toString(16).toUpperCase()}`;
    const layout = channelMask ? layoutFromWaveMask(channelMask, channels) : layoutFromChannels(channels);
    return {
        index,
        codec,
        codecId: `0x${formatTag.toString(16).toUpperCase().padStart(4, "0")}`,
        channels: channels || undefined,
        channelLayout: layout,
        sampleRate: sampleRate || undefined,
        bitDepth: bitsPerSample || undefined,
        bitrate: avgBytesPerSec > 0 ? avgBytesPerSec * 8 : undefined,
        bitrateMode: fmt?.lossless ? "Lossless" : undefined,
        title: title || undefined,
        flags: { default: index === 1 },
    };
}

function layoutFromWaveMask(mask: number, channels: number): string | undefined {
    const hasLfe = (mask & 0x08) !== 0;
    if (channels === 6 && hasLfe) return "5.1";
    if (channels === 8 && hasLfe) return "7.1";
    if (channels === 7 && hasLfe) return "6.1";
    return layoutFromChannels(channels);
}

async function parseWav(source: FileSource, isRf64: boolean): Promise<ParsedRiff> {
    const container: ContainerInfo = { format: "WAV", profile: isRf64 ? "RF64" : "RIFF WAVE" };
    const result: ParsedRiff = { container, video: [], audio: [], subtitles: [], chapters: [], tags: [] };

    let dataSize = 0;
    let rf64DataSize = 0;
    let pos = 12;

    for (let step = 0; step < 128 && pos + 8 <= source.size; step += 1) {
        const hdr = await source.read(pos, 8);
        if (hdr.length < 8) break;
        const r = new SliceReader(hdr);
        const id = r.fourcc();
        const size = r.u32le();
        const padded = size + (size & 1);

        if (id === "ds64" && size >= 28) {
            const buf = await source.read(pos + 8, 28);
            const dr = new SliceReader(buf);
            dr.skip(8); // riffSize
            rf64DataSize = dr.u64le();
        } else if (id === "fmt " && size >= 16) {
            const buf = await source.read(pos + 8, Math.min(size, 256));
            result.audio.push(parseWaveFormatEx(buf, 1));
        } else if (id === "data") {
            dataSize = isRf64 && size === 0xffffffff && rf64DataSize > 0 ? rf64DataSize : size;
            pos += 8 + (dataSize + (dataSize & 1));
            continue;
        } else if (id === "LIST" && size >= 4) {
            const buf = await source.read(pos + 8, Math.min(size, 128 * 1024));
            if (buf.length >= 4 && decodeAscii(buf.subarray(0, 4)) === "INFO") {
                parseRiffInfo(buf.subarray(4), result.tags);
            }
        } else if (id === "bext" && size >= 346) {
            container.profile = "Broadcast Wave (BWF)";
            const buf = await source.read(pos + 8, Math.min(size, 602));
            parseBext(buf, result.tags);
        } else if (id === "cue " && size >= 4) {
            const buf = await source.read(pos + 8, Math.min(size, 64 * 1024));
            parseWavCues(buf, result.audio[0]?.sampleRate, result.chapters);
        }
        if (padded <= 0 && id !== "data") break;
        pos += 8 + padded;
    }

    const audio = result.audio[0];
    if (audio) {
        if (dataSize > 0 && audio.bitrate && audio.bitrate > 0) {
            const dur = (dataSize * 8) / audio.bitrate;
            audio.duration = dur;
            container.duration = dur;
        }
        if (audio.sampleRate && audio.channels && audio.bitDepth && !audio.bitrate) {
            audio.bitrate = audio.sampleRate * audio.channels * audio.bitDepth;
        }
    }
    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }
    return result;
}

function parseRiffInfo(bytes: Uint8Array, tags: TagEntry[]): void {
    let pos = 0;
    while (pos + 8 <= bytes.length) {
        const r = new SliceReader(bytes, pos);
        const key = r.fourcc();
        const size = r.u32le();
        const end = Math.min(bytes.length, pos + 8 + size);
        const value = decodeUtf8(bytes.subarray(pos + 8, end));
        if (value) {
            tags.push({ scope: "General", key: RIFF_INFO_KEYS[key] ?? key, value });
        }
        const padded = size + (size & 1);
        if (pos + 8 + padded <= pos) break;
        pos += 8 + padded;
    }
}

function parseBext(bytes: Uint8Array, tags: TagEntry[]): void {
    const desc = decodeLatin1(bytes.subarray(0, 256));
    const orig = decodeLatin1(bytes.subarray(256, 288));
    const origRef = decodeLatin1(bytes.subarray(288, 320));
    const date = decodeLatin1(bytes.subarray(320, 330));
    const time = decodeLatin1(bytes.subarray(330, 338));
    if (desc) tags.push({ scope: "General", key: "BWF Description", value: desc });
    if (orig) tags.push({ scope: "General", key: "BWF Originator", value: orig });
    if (origRef) tags.push({ scope: "General", key: "BWF Reference", value: origRef });
    if (date) tags.push({ scope: "General", key: "BWF Date", value: time ? `${date} ${time}` : date });
}

function parseWavCues(bytes: Uint8Array, sampleRate: number | undefined, chapters: ChapterInfo[]): void {
    if (!sampleRate || sampleRate <= 0 || bytes.length < 4) return;
    const r = new SliceReader(bytes);
    const count = Math.min(r.u32le(), 200);
    for (let i = 0; i < count && r.has(24); i += 1) {
        const id = r.u32le();
        r.skip(16);
        const sampleOffset = r.u32le();
        chapters.push({ index: i + 1, start: sampleOffset / sampleRate, title: `Cue ${id}` });
    }
}

/** Parses IFF AIFF / AIFC audio files. */
export async function parseAiff(source: FileSource): Promise<ParsedRiff> {
    const head = await source.read(0, 16);
    const formType = decodeAscii(head.subarray(8, 12));
    const isAifc = formType === "AIFC";
    const container: ContainerInfo = { format: "AIFF", profile: isAifc ? "AIFF-C" : "AIFF" };
    const result: ParsedRiff = { container, video: [], audio: [], subtitles: [], chapters: [], tags: [] };

    let pos = 12;
    for (let step = 0; step < 64 && pos + 8 <= source.size; step += 1) {
        const hdr = await source.read(pos, 8);
        if (hdr.length < 8) break;
        const r = new SliceReader(hdr);
        const id = r.fourcc();
        const size = r.u32be();
        const padded = size + (size & 1);

        if (id === "COMM" && size >= 18) {
            const buf = await source.read(pos + 8, Math.min(size, 256));
            const cr = new SliceReader(buf);
            const channels = cr.u16be();
            const frames = cr.u32be();
            const bitDepth = cr.u16be();
            const sampleRate = Math.round(cr.f80be());
            let codec = "PCM (Big-Endian)";
            let codecId = "NONE";
            if (isAifc && cr.has(4)) {
                codecId = cr.fourcc();
                if (codecId === "sowt") codec = "PCM (Little-Endian)";
                else if (codecId === "fl32") codec = "PCM (32-bit Float)";
                else if (codecId === "fl64") codec = "PCM (64-bit Float)";
                else if (codecId === "ulaw") codec = "G.711 μ-law";
                else if (codecId === "alaw") codec = "G.711 A-law";
                else if (codecId !== "NONE") codec = codecId;
            }
            const duration = sampleRate > 0 && frames > 0 ? frames / sampleRate : undefined;
            const bitrate = sampleRate > 0 && channels > 0 && bitDepth > 0 ? sampleRate * channels * bitDepth : undefined;
            container.duration = duration;
            result.audio.push({
                index: 1,
                codec,
                codecId,
                channels: channels || undefined,
                channelLayout: layoutFromChannels(channels || undefined),
                sampleRate: sampleRate || undefined,
                bitDepth: bitDepth || undefined,
                bitrate,
                bitrateMode: codec.startsWith("PCM") ? "Lossless" : undefined,
                duration,
                sampleCount: frames || undefined,
                flags: { default: true },
            });
        } else if (id === "NAME" || id === "AUTH" || id === "(c) " || id === "ANNO") {
            const buf = await source.read(pos + 8, Math.min(size, 4096));
            const text = decodeLatin1(buf);
            const key = id === "NAME" ? "Title" : id === "AUTH" ? "Artist" : id === "(c) " ? "Copyright" : "Comment";
            if (text) result.tags.push({ scope: "General", key, value: text });
        }
        if (padded <= 0 && id !== "SSND") break;
        pos += 8 + padded;
    }

    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }
    return result;
}
