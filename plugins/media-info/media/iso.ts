// ISOBMFF container parser: MP4, M4V, MOV, M4A, M4B, 3GP, 3G2, F4V.

import {
    colorMatrixName,
    colorPrimariesName,
    colorTransferName,
    formatAspectRatio,
    hdrFromTransfer,
    layoutFromChannels,
    parseAlac,
    parseAv1C,
    parseAvcC,
    parseDac3,
    parseDec3,
    parseDvcC,
    parseEsds,
    parseHvcC,
    parseOpusHead,
    parseVpcC,
} from "./codecs.ts";
import { decodePackedIsoLanguage, normalizeLanguage } from "./languages.ts";
import { decodeLatin1, decodeUtf8, type FileSource, SliceReader } from "./reader.ts";
import type {
    AudioTrack,
    ChapterInfo,
    ContainerFormat,
    ContainerInfo,
    CoverArt,
    GpsLocation,
    SubtitleTrack,
    TagEntry,
    VideoTrack,
} from "./types.ts";

export interface ParsedContainer {
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    subtitles: SubtitleTrack[];
    chapters: ChapterInfo[];
    tags: TagEntry[];
    cover?: CoverArt;
    gps?: GpsLocation;
}

/** Mac epoch (1904-01-01) offset from Unix epoch (1970-01-01) in seconds. */
const MAC_EPOCH_OFFSET = 2082844800;
const MAX_MOOV_BYTES = 12 * 1024 * 1024;

interface BoxHeader {
    type: string;
    start: number;
    dataStart: number;
    end: number;
}

const VIDEO_FOURCC: Record<string, string> = {
    avc1: "H.264 / AVC",
    avc3: "H.264 / AVC",
    hvc1: "H.265 / HEVC",
    hev1: "H.265 / HEVC",
    dvh1: "H.265 / HEVC (Dolby Vision)",
    dvhe: "H.265 / HEVC (Dolby Vision)",
    av01: "AV1",
    vp09: "VP9",
    vp08: "VP8",
    mp4v: "MPEG-4 Visual",
    apch: "Apple ProRes 422 HQ",
    apcn: "Apple ProRes 422",
    apcs: "Apple ProRes 422 LT",
    apco: "Apple ProRes 422 Proxy",
    ap4h: "Apple ProRes 4444",
    ap4x: "Apple ProRes 4444 XQ",
    AVdn: "Avid DNxHD / DNxHR",
    mjpa: "Motion JPEG",
    mjpb: "Motion JPEG",
    jpeg: "Motion JPEG",
    "mjp2": "JPEG 2000",
    "icod": "Apple Intermediate",
    "theo": "Theora",
};

const AUDIO_FOURCC: Record<string, string> = {
    mp4a: "AAC",
    "ac-3": "AC-3",
    "ec-3": "E-AC-3",
    mlpa: "Dolby TrueHD",
    dtsc: "DTS",
    dtsh: "DTS-HD",
    dtsl: "DTS-HD MA",
    dtse: "DTS Express",
    dtsx: "DTS:X",
    alac: "ALAC",
    Opus: "Opus",
    fLaC: "FLAC",
    lpcm: "PCM",
    sowt: "PCM (Little-Endian)",
    twos: "PCM (Big-Endian)",
    fl32: "PCM (32-bit Float)",
    fl64: "PCM (64-bit Float)",
    in24: "PCM (24-bit)",
    in32: "PCM (32-bit)",
    raw: "PCM (Unsigned 8-bit)",
    ulaw: "G.711 μ-law",
    alaw: "G.711 A-law",
    samr: "AMR-NB",
    sawb: "AMR-WB",
    ".mp3": "MP3",
};

const SUBTITLE_FOURCC: Record<string, string> = {
    tx3g: "Timed Text (TX3G)",
    text: "QuickTime Text",
    wvtt: "WebVTT",
    stpp: "TTML / IMSC",
    c608: "CEA-608",
    c708: "CEA-708",
    mp4s: "VobSub",
    sbtl: "Timed Text",
};

const ITUNES_TAGS: Record<string, string> = {
    "\u00a9nam": "Title",
    "\u00a9ART": "Artist",
    aART: "Album Artist",
    "\u00a9alb": "Album",
    "\u00a9day": "Year",
    "\u00a9gen": "Genre",
    "\u00a9too": "Encoder",
    "\u00a9cmt": "Comment",
    "\u00a9wrt": "Composer",
    "\u00a9grp": "Grouping",
    desc: "Description",
    ldes: "Long Description",
    cprt: "Copyright",
    tvsh: "Show",
    tven: "Episode ID",
    tvnn: "Network",
    "\u00a9xyz": "GPS",
    purd: "Purchase Date",
};

const BRAND_PROFILES: Record<string, string> = {
    isom: "ISO Base Media",
    iso2: "ISO Base Media v2",
    mp41: "MP4 v1",
    mp42: "MP4 v2",
    "qt  ": "QuickTime",
    "M4V ": "Apple M4V",
    "M4A ": "Apple M4A",
    "M4B ": "Apple Audiobook",
    "3gp4": "3GPP",
    "3gp5": "3GPP",
    "3gp6": "3GPP",
    "3g2a": "3GPP2",
    dash: "MPEG-DASH",
    av01: "AV1",
};

/** Parses an ISOBMFF file by walking top-level boxes and skipping multi-GB `mdat` payloads. */
export async function parseIso(source: FileSource, includeCover: boolean): Promise<ParsedContainer> {
    let format: ContainerFormat = "MP4";
    let majorBrand = "";
    const brands: string[] = [];
    let moovOffset = -1;
    let moovSize = 0;
    let mdatOffset = -1;

    let pos = 0;
    for (let step = 0; step < 512 && pos + 8 <= source.size; step += 1) {
        const hdr = await source.read(pos, 16);
        if (hdr.length < 8) break;
        const r = new SliceReader(hdr);
        const size32 = r.u32be();
        const type = r.fourcc();
        let boxSize = size32;
        let headerLen = 8;
        if (size32 === 1 && hdr.length >= 16) {
            boxSize = r.u64be();
            headerLen = 16;
        } else if (size32 === 0) {
            boxSize = source.size - pos;
        }
        if (boxSize < headerLen || pos + boxSize > source.size + 4) break;

        if (type === "ftyp") {
            const ftyp = await source.read(pos + headerLen, Math.min(boxSize - headerLen, 256));
            if (ftyp.length >= 4) {
                const fr = new SliceReader(ftyp);
                majorBrand = fr.fourcc();
                if (majorBrand === "qt  ") format = "QuickTime";
                brands.push(majorBrand.trim());
                fr.skip(4);
                while (fr.has(4)) {
                    const compat = fr.fourcc().trim();
                    if (compat && !brands.includes(compat)) brands.push(compat);
                }
            }
        } else if (type === "moov") {
            moovOffset = pos;
            moovSize = boxSize;
        } else if (type === "mdat" && mdatOffset === -1) {
            mdatOffset = pos;
        }
        pos += boxSize;
        if (moovOffset >= 0 && mdatOffset >= 0) break;
    }

    const container: ContainerInfo = {
        format,
        profile: BRAND_PROFILES[majorBrand] ?? (majorBrand.trim() || undefined),
        brands: brands.length > 0 ? brands : undefined,
        fastStart: moovOffset >= 0 && mdatOffset >= 0 ? moovOffset < mdatOffset : undefined,
    };
    const result: ParsedContainer = {
        container,
        video: [],
        audio: [],
        subtitles: [],
        chapters: [],
        tags: [],
    };

    if (moovOffset < 0 || moovSize <= 8) return result;
    const readLen = Math.min(moovSize, MAX_MOOV_BYTES);
    const moovBytes = await source.read(moovOffset, readLen);
    if (moovBytes.length < 16) return result;

    const moovHeaderLen = new SliceReader(moovBytes).u32be() === 1 ? 16 : 8;
    const boxes = scanBoxes(moovBytes, moovHeaderLen, moovBytes.length);

    let movieTimescale = 1000;
    const chapterTrackIds = new Set<number>();
    const rawTracks: RawTrack[] = [];

    for (const box of boxes) {
        if (box.type === "mvhd") {
            const mvhd = parseMvhd(moovBytes.subarray(box.dataStart, box.end));
            movieTimescale = mvhd.timescale || 1000;
            if (mvhd.duration && mvhd.duration > 0) container.duration = mvhd.duration;
            if (mvhd.created) container.created = mvhd.created;
        } else if (box.type === "udta") {
            parseUdta(moovBytes.subarray(box.dataStart, box.end), result, includeCover);
        } else if (box.type === "meta") {
            parseMeta(moovBytes.subarray(box.dataStart, box.end), result, includeCover);
        }
    }

    for (const box of boxes) {
        if (box.type === "trak") {
            const parsed = parseTrak(moovBytes.subarray(box.dataStart, box.end), movieTimescale);
            if (parsed) {
                for (const id of parsed.chapterRefIds) chapterTrackIds.add(id);
                rawTracks.push(parsed);
            }
        }
    }

    // Separate real tracks from QuickTime chapter text tracks.
    for (const raw of rawTracks) {
        if (raw.trackId !== undefined && chapterTrackIds.has(raw.trackId)) {
            if (result.chapters.length === 0 && raw.chapterOffsets.length > 0) {
                result.chapters = await readQtChapters(source, raw);
            }
            continue;
        }
        if (raw.video) {
            raw.video.index = result.video.length + 1;
            result.video.push(raw.video);
        } else if (raw.audio) {
            raw.audio.index = result.audio.length + 1;
            result.audio.push(raw.audio);
        } else if (raw.subtitle) {
            raw.subtitle.index = result.subtitles.length + 1;
            result.subtitles.push(raw.subtitle);
        }
    }

    // Compute overall bitrate if duration is known.
    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }

    // Pull writingApp/title from tags if not set yet.
    for (const tag of result.tags) {
        if (tag.key === "Encoder" && !container.writingApp) container.writingApp = tag.value;
        if (tag.key === "Title" && !container.title) container.title = tag.value;
    }

    return result;
}

function scanBoxes(bytes: Uint8Array, from: number, to: number): BoxHeader[] {
    const out: BoxHeader[] = [];
    let pos = from;
    const end = Math.min(to, bytes.length);
    while (pos + 8 <= end && out.length < 512) {
        const r = new SliceReader(bytes, pos);
        const size32 = r.u32be();
        const type = r.fourcc();
        let size = size32;
        let hdrLen = 8;
        if (size32 === 1 && pos + 16 <= end) {
            size = r.u64be();
            hdrLen = 16;
        } else if (size32 === 0) {
            size = end - pos;
        }
        if (size < hdrLen || pos + size > end) break;
        out.push({ type, start: pos, dataStart: pos + hdrLen, end: pos + size });
        pos += size;
    }
    return out;
}

function parseMacDate(seconds: number): Date | undefined {
    if (!seconds || seconds <= MAC_EPOCH_OFFSET) return undefined;
    const ms = (seconds - MAC_EPOCH_OFFSET) * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) && d.getUTCFullYear() >= 1971 && d.getUTCFullYear() <= 2100 ? d : undefined;
}

function parseMvhd(bytes: Uint8Array): { timescale: number; duration?: number; created?: Date } {
    const r = new SliceReader(bytes);
    if (!r.has(20)) return { timescale: 1000 };
    const version = r.u8();
    r.skip(3); // flags
    let creationTime = 0;
    let timescale = 1000;
    let durationRaw = 0;
    if (version === 1 && r.has(28)) {
        creationTime = r.u64be();
        r.skip(8); // modification time
        timescale = r.u32be();
        durationRaw = r.u64be();
    } else if (r.has(16)) {
        creationTime = r.u32be();
        r.skip(4);
        timescale = r.u32be();
        durationRaw = r.u32be();
    }
    return {
        timescale,
        duration: timescale > 0 && durationRaw > 0 ? durationRaw / timescale : undefined,
        created: parseMacDate(creationTime),
    };
}

interface RawTrack {
    trackId?: number;
    chapterRefIds: number[];
    video?: VideoTrack;
    audio?: AudioTrack;
    subtitle?: SubtitleTrack;
    chapterOffsets: { offset: number; size: number; start: number }[];
}

function parseTrak(bytes: Uint8Array, movieTimescale: number): RawTrack | null {
    const boxes = scanBoxes(bytes, 0, bytes.length);
    let trackId: number | undefined;
    let enabled = true;
    let tkhdWidth = 0;
    let tkhdHeight = 0;
    let tkhdDuration = 0;
    let rotation = 0;
    let trackName: string | undefined;
    const chapterRefIds: number[] = [];

    for (const box of boxes) {
        if (box.type === "tkhd") {
            const tkhd = parseTkhd(bytes.subarray(box.dataStart, box.end), movieTimescale);
            trackId = tkhd.id;
            enabled = tkhd.enabled;
            tkhdWidth = tkhd.width;
            tkhdHeight = tkhd.height;
            tkhdDuration = tkhd.duration;
            rotation = tkhd.rotation;
        } else if (box.type === "tref") {
            for (const ref of scanBoxes(bytes, box.dataStart, box.end)) {
                if (ref.type === "chap") {
                    const r = new SliceReader(bytes, ref.dataStart);
                    while (r.offset + 4 <= ref.end) chapterRefIds.push(r.u32be());
                }
            }
        } else if (box.type === "udta") {
            for (const sub of scanBoxes(bytes, box.dataStart, box.end)) {
                if (sub.type === "name") {
                    const name = decodeUtf8(bytes.subarray(sub.dataStart, sub.end));
                    if (name) trackName = name;
                }
            }
        }
    }

    const mdiaBox = boxes.find((b) => b.type === "mdia");
    if (!mdiaBox) return null;
    const mdiaBoxes = scanBoxes(bytes, mdiaBox.dataStart, mdiaBox.end);

    let mediaTimescale = 0;
    let mediaDuration = 0;
    let language: string | undefined;
    let handlerType = "";
    let handlerName: string | undefined;

    for (const box of mdiaBoxes) {
        if (box.type === "mdhd") {
            const mdhd = parseMdhd(bytes.subarray(box.dataStart, box.end));
            mediaTimescale = mdhd.timescale;
            mediaDuration = mdhd.duration;
            language = mdhd.language;
        } else if (box.type === "elng") {
            const elng = decodeUtf8(bytes.subarray(box.dataStart + 4, box.end));
            language = normalizeLanguage(elng) ?? language;
        } else if (box.type === "hdlr") {
            const r = new SliceReader(bytes, box.dataStart);
            if (r.has(12)) {
                r.skip(8); // version+flags + pre_defined
                handlerType = r.fourcc();
                r.skip(12); // reserved
                const rawName = decodeUtf8(bytes.subarray(r.offset, box.end)).replace(/^\x00+/, "");
                // Ignore generic Apple/GPAC default handler strings.
                if (rawName && !/^(VideoHandler|SoundHandler|Core Media |IsoMedia|GPAC)/i.test(rawName)) {
                    handlerName = rawName;
                }
            }
        }
    }

    const minfBox = mdiaBoxes.find((b) => b.type === "minf");
    const stblBox = minfBox ? scanBoxes(bytes, minfBox.dataStart, minfBox.end).find((b) => b.type === "stbl") : undefined;
    if (!stblBox) return null;
    const stblBoxes = scanBoxes(bytes, stblBox.dataStart, stblBox.end);

    const stsdBox = stblBoxes.find((b) => b.type === "stsd");
    const sttsBox = stblBoxes.find((b) => b.type === "stts");
    const stszBox = stblBoxes.find((b) => b.type === "stsz");
    const stcoBox = stblBoxes.find((b) => b.type === "stco" || b.type === "co64");

    const stts = sttsBox ? parseStts(bytes.subarray(sttsBox.dataStart, sttsBox.end), mediaTimescale) : undefined;
    const stsz = stszBox ? parseStsz(bytes.subarray(stszBox.dataStart, stszBox.end)) : undefined;
    const duration = mediaDuration || tkhdDuration || stts?.duration || 0;
    const calcBitrate = stsz && stsz.totalBytes > 0 && duration > 0 ? Math.round((stsz.totalBytes * 8) / duration) : undefined;
    const title = trackName ?? handlerName;
    const flags = { enabled, default: enabled };

    // Chapter track sample offsets if this turns out to be referenced by `tref/chap`.
    const chapterOffsets: { offset: number; size: number; start: number }[] = [];
    if ((handlerType === "text" || handlerType === "sbtl") && stcoBox && stsz && stts) {
        const offsets = parseChunkOffsets(bytes.subarray(stcoBox.dataStart, stcoBox.end), stcoBox.type === "co64");
        const count = Math.min(offsets.length, stsz.sampleSizes.length, stts.sampleTimes.length, 200);
        for (let i = 0; i < count; i += 1) {
            chapterOffsets.push({ offset: offsets[i], size: stsz.sampleSizes[i], start: stts.sampleTimes[i] });
        }
    }

    if (!stsdBox || stsdBox.end - stsdBox.dataStart < 16) return null;
    const entries = scanBoxes(bytes, stsdBox.dataStart + 8, stsdBox.end);
    const entry = entries[0];
    if (!entry) return null;
    const entryBytes = bytes.subarray(entry.dataStart, entry.end);
    const fourcc = entry.type;

    if (handlerType === "vide") {
        const video = parseVideoEntry(fourcc, entryBytes, {
            id: trackId,
            tkhdWidth,
            tkhdHeight,
            rotation,
            duration,
            calcBitrate,
            streamBytes: stsz?.totalBytes,
            stts,
            language,
            title,
            flags,
        });
        return { trackId, chapterRefIds, video, chapterOffsets };
    }

    if (handlerType === "soun") {
        const audio = parseAudioEntry(fourcc, entryBytes, {
            id: trackId,
            duration,
            calcBitrate,
            streamBytes: stsz?.totalBytes,
            language,
            title,
            flags,
        });
        return { trackId, chapterRefIds, audio, chapterOffsets };
    }

    if (handlerType === "sbtl" || handlerType === "subt" || handlerType === "text" || handlerType === "clcp" || handlerType === "subp") {
        const subtitle: SubtitleTrack = {
            index: 0,
            id: trackId,
            format: SUBTITLE_FOURCC[fourcc] ?? fourcc,
            codecId: fourcc,
            language,
            title,
            frameCount: stsz?.sampleCount,
            flags,
        };
        return { trackId, chapterRefIds, subtitle, chapterOffsets };
    }

    return null;
}

function parseTkhd(bytes: Uint8Array, movieTimescale: number) {
    const r = new SliceReader(bytes);
    const version = r.u8();
    const flagBytes = r.u24be();
    const enabled = (flagBytes & 1) !== 0;
    let id = 0;
    let durationRaw = 0;
    if (version === 1 && r.has(32)) {
        r.skip(16);
        id = r.u32be();
        r.skip(4);
        durationRaw = r.u64be();
    } else if (r.has(20)) {
        r.skip(8);
        id = r.u32be();
        r.skip(4);
        durationRaw = r.u32be();
    }
    r.skip(16); // reserved + layer + alt_group + volume + reserved
    // 3x3 transformation matrix (a, b, u, c, d, v, tx, ty, w) as 16.16 fixed point.
    const a = r.i32be() / 65536;
    const b = r.i32be() / 65536;
    r.skip(4);
    const c = r.i32be() / 65536;
    const d = r.i32be() / 65536;
    r.skip(16);
    const width = Math.round(r.u32be() / 65536);
    const height = Math.round(r.u32be() / 65536);
    let rotation = Math.round((Math.atan2(b, a) * 180) / Math.PI);
    if (rotation < 0) rotation += 360;
    if (rotation === 360 || (Math.abs(a) < 0.01 && Math.abs(b) < 0.01 && Math.abs(c) < 0.01 && Math.abs(d) < 0.01)) {
        rotation = 0;
    }
    return {
        id,
        enabled,
        duration: movieTimescale > 0 && durationRaw > 0 ? durationRaw / movieTimescale : 0,
        width,
        height,
        rotation,
    };
}

function parseMdhd(bytes: Uint8Array): { timescale: number; duration: number; language?: string } {
    const r = new SliceReader(bytes);
    if (!r.has(20)) return { timescale: 0, duration: 0 };
    const version = r.u8();
    r.skip(3);
    let timescale = 0;
    let durationRaw = 0;
    if (version === 1 && r.has(28)) {
        r.skip(16);
        timescale = r.u32be();
        durationRaw = r.u64be();
    } else {
        r.skip(8);
        timescale = r.u32be();
        durationRaw = r.u32be();
    }
    const packedLang = r.u16be();
    return {
        timescale,
        duration: timescale > 0 && durationRaw > 0 ? durationRaw / timescale : 0,
        language: decodePackedIsoLanguage(packedLang),
    };
}

interface SttsInfo {
    fps?: number;
    fpsMode?: "CFR" | "VFR";
    frameCount: number;
    duration: number;
    sampleTimes: number[];
}

function parseStts(bytes: Uint8Array, timescale: number): SttsInfo | undefined {
    const r = new SliceReader(bytes);
    if (!r.has(8) || timescale <= 0) return undefined;
    r.skip(4); // version+flags
    const count = Math.min(r.u32be(), 100_000);
    let totalSamples = 0;
    let totalDelta = 0;
    let distinctDeltas = 0;
    let mainDelta = -1;
    let mainCount = 0;
    const sampleTimes: number[] = [];
    for (let i = 0; i < count && r.has(8); i += 1) {
        const sampleCount = r.u32be();
        const sampleDelta = r.u32be();
        if (sampleTimes.length < 200) {
            for (let s = 0; s < sampleCount && sampleTimes.length < 200; s += 1) {
                sampleTimes.push((totalDelta + s * sampleDelta) / timescale);
            }
        }
        if (sampleDelta > 0) {
            if (sampleCount > mainCount) {
                mainCount = sampleCount;
                mainDelta = sampleDelta;
            }
            if (sampleDelta !== mainDelta && sampleCount > 1) distinctDeltas += 1;
        }
        totalSamples += sampleCount;
        totalDelta += sampleCount * sampleDelta;
    }
    if (totalSamples === 0 || totalDelta <= 0) return undefined;
    const duration = totalDelta / timescale;
    const fps = duration > 0 ? totalSamples / duration : undefined;
    // Allow minor last-frame or 29.97/23.976 pulldown jitter without flagging CFR as VFR.
    const isVfr = distinctDeltas >= 2 && mainCount / totalSamples < 0.92;
    return {
        fps: fps && fps > 0.5 && fps < 1000 ? fps : undefined,
        fpsMode: totalSamples >= 5 ? (isVfr ? "VFR" : "CFR") : undefined,
        frameCount: totalSamples,
        duration,
        sampleTimes,
    };
}

function parseStsz(bytes: Uint8Array): { totalBytes: number; sampleCount: number; sampleSizes: number[] } | undefined {
    const r = new SliceReader(bytes);
    if (!r.has(12)) return undefined;
    r.skip(4);
    const fixedSize = r.u32be();
    const count = r.u32be();
    if (fixedSize > 0) {
        return {
            totalBytes: fixedSize * count,
            sampleCount: count,
            sampleSizes: Array.from({ length: Math.min(count, 200) }, () => fixedSize),
        };
    }
    let total = 0;
    const sampleSizes: number[] = [];
    const limit = Math.min(count, 500_000);
    for (let i = 0; i < limit && r.has(4); i += 1) {
        const s = r.u32be();
        total += s;
        if (sampleSizes.length < 200) sampleSizes.push(s);
    }
    return { totalBytes: total, sampleCount: count, sampleSizes };
}

function parseChunkOffsets(bytes: Uint8Array, is64: boolean): number[] {
    const r = new SliceReader(bytes);
    if (!r.has(8)) return [];
    r.skip(4);
    const count = Math.min(r.u32be(), 200);
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) {
        if (is64 && r.has(8)) out.push(r.u64be());
        else if (!is64 && r.has(4)) out.push(r.u32be());
    }
    return out;
}

function parseVideoEntry(
    fourcc: string,
    entryBytes: Uint8Array,
    ctx: {
        id?: number;
        tkhdWidth: number;
        tkhdHeight: number;
        rotation: number;
        duration: number;
        calcBitrate?: number;
        streamBytes?: number;
        stts?: SttsInfo;
        language?: string;
        title?: string;
        flags: VideoTrack["flags"];
    },
): VideoTrack {
    // VisualSampleEntry fixed fields are 78 bytes after box header.
    const r = new SliceReader(entryBytes);
    r.skip(24);
    const width = r.u16be() || ctx.tkhdWidth;
    const height = r.u16be() || ctx.tkhdHeight;
    r.skip(14); // horiz/vert res + reserved + frame_count
    const compLen = r.u8();
    const compressor = compLen > 0 && compLen <= 31 ? decodeLatin1(r.slice(compLen)) : "";
    r.seek(78);

    const video: VideoTrack = {
        index: 0,
        id: ctx.id,
        codec: VIDEO_FOURCC[fourcc] ?? (compressor || fourcc),
        codecId: fourcc,
        width,
        height,
        rotation: ctx.rotation || undefined,
        fps: ctx.stts?.fps,
        fpsMode: ctx.stts?.fpsMode,
        frameCount: ctx.stts?.frameCount,
        bitrate: ctx.calcBitrate,
        duration: ctx.duration || undefined,
        streamBytes: ctx.streamBytes,
        language: ctx.language,
        title: ctx.title,
        flags: ctx.flags,
    };

    // ProRes bit depths & chroma subsampling are defined by FourCC.
    if (fourcc === "ap4h" || fourcc === "ap4x") {
        video.bitDepth = 12;
        video.chroma = "4:4:4";
    } else if (fourcc.startsWith("ap")) {
        video.bitDepth = 10;
        video.chroma = "4:2:2";
    }

    let paspNum = 1;
    let paspDen = 1;

    for (const child of scanBoxes(entryBytes, 78, entryBytes.length)) {
        const sub = entryBytes.subarray(child.dataStart, child.end);
        if (child.type === "avcC") {
            Object.assign(video, mergeVideoConfig(video, parseAvcC(sub)));
        } else if (child.type === "hvcC") {
            Object.assign(video, mergeVideoConfig(video, parseHvcC(sub)));
        } else if (child.type === "av1C") {
            Object.assign(video, mergeVideoConfig(video, parseAv1C(sub)));
        } else if (child.type === "vpcC") {
            Object.assign(video, mergeVideoConfig(video, parseVpcC(sub, true)));
        } else if (child.type === "dvcC" || child.type === "dvvC" || child.type === "dvwC") {
            const dv = parseDvcC(sub);
            if (dv) {
                video.dolbyVision = dv;
                video.hdr = dv.label;
            }
        } else if (child.type === "colr") {
            parseColr(sub, video);
        } else if (child.type === "pasp" && sub.length >= 8) {
            const pr = new SliceReader(sub);
            paspNum = pr.u32be() || 1;
            paspDen = pr.u32be() || 1;
            if (paspNum !== paspDen) video.sar = `${paspNum}:${paspDen}`;
        } else if (child.type === "mdcv" && sub.length >= 24) {
            const mr = new SliceReader(sub);
            mr.skip(16);
            const maxLum = mr.u32be() / 10000;
            const minLum = mr.u32be() / 10000;
            if (maxLum > 0) video.mastering = { maxLuminance: maxLum, minLuminance: minLum };
        } else if (child.type === "clli" && sub.length >= 4) {
            const cr = new SliceReader(sub);
            const cll = cr.u16be();
            const fall = cr.u16be();
            if (cll > 0) video.maxCll = cll;
            if (fall > 0) video.maxFall = fall;
        } else if (child.type === "btrt" && sub.length >= 12) {
            const br = new SliceReader(sub);
            br.skip(4);
            const maxBr = br.u32be();
            const avgBr = br.u32be();
            if (!video.bitrate) video.bitrate = avgBr || maxBr || undefined;
        }
    }

    const dispW = Math.round((video.width * paspNum) / paspDen);
    const dispH = video.height;
    const turned = ctx.rotation === 90 || ctx.rotation === 270;
    video.displayWidth = turned ? dispH : dispW;
    video.displayHeight = turned ? dispW : dispH;
    video.dar = formatAspectRatio(video.displayWidth, video.displayHeight);
    return video;
}

function mergeVideoConfig(target: VideoTrack, cfg: ReturnType<typeof parseAvcC>): Partial<VideoTrack> {
    return {
        profile: cfg.profile ?? target.profile,
        level: cfg.level ?? target.level,
        tier: cfg.tier ?? target.tier,
        bitDepth: cfg.bitDepth ?? target.bitDepth,
        chroma: cfg.chroma ?? target.chroma,
        scanType: cfg.scanType ?? target.scanType,
        refFrames: cfg.refFrames ?? target.refFrames,
        sar: cfg.sar ?? target.sar,
        colorPrimaries: cfg.colorPrimaries ?? target.colorPrimaries,
        transfer: cfg.transfer ?? target.transfer,
        matrix: cfg.matrix ?? target.matrix,
        colorRange: cfg.colorRange ?? target.colorRange,
        hdr: target.dolbyVision ? target.hdr : (cfg.hdr ?? target.hdr),
    };
}

function parseColr(bytes: Uint8Array, video: VideoTrack): void {
    const r = new SliceReader(bytes);
    if (!r.has(10)) return;
    const colorType = r.fourcc();
    if (colorType === "nclx" || colorType === "nclc") {
        const primaries = r.u16be();
        const transfer = r.u16be();
        const matrix = r.u16be();
        video.colorPrimaries = colorPrimariesName(primaries) ?? video.colorPrimaries;
        video.transfer = colorTransferName(transfer) ?? video.transfer;
        video.matrix = colorMatrixName(matrix) ?? video.matrix;
        if (colorType === "nclx" && r.has(1)) {
            video.colorRange = (r.u8() & 0x80) !== 0 ? "Full" : "Limited";
        }
        if (!video.dolbyVision) {
            video.hdr = hdrFromTransfer(transfer, video.transfer) ?? video.hdr;
        }
    }
}

function parseAudioEntry(
    fourcc: string,
    entryBytes: Uint8Array,
    ctx: {
        id?: number;
        duration: number;
        calcBitrate?: number;
        streamBytes?: number;
        language?: string;
        title?: string;
        flags: AudioTrack["flags"];
    },
): AudioTrack {
    const r = new SliceReader(entryBytes);
    r.skip(8); // reserved + data_ref_idx
    const version = r.u16be();
    r.skip(6); // revision + vendor
    const channels = r.u16be();
    const sampleSize = r.u16be();
    r.skip(4); // compression_id + packet_size
    const sampleRate = Math.round(r.u32be() / 65536);

    // QuickTime SoundSampleEntry v1 adds 16 bytes; v2 adds 36 bytes before child boxes.
    let childOffset = 28;
    let v2Channels = channels;
    let v2Rate = sampleRate;
    let v2Bits = sampleSize;
    if (version === 1) {
        childOffset = 44;
    } else if (version === 2 && entryBytes.length >= 64) {
        childOffset = 64;
        const r2 = new SliceReader(entryBytes, 28);
        r2.skip(4); // struct size
        v2Rate = Math.round(r2.f64be()) || sampleRate;
        v2Channels = r2.u32be() || channels;
        r2.skip(4);
        v2Bits = r2.u32be() || sampleSize;
    }

    const audio: AudioTrack = {
        index: 0,
        id: ctx.id,
        codec: AUDIO_FOURCC[fourcc] ?? fourcc,
        codecId: fourcc,
        channels: v2Channels || undefined,
        channelLayout: layoutFromChannels(v2Channels || undefined),
        sampleRate: v2Rate || undefined,
        bitDepth: fourcc === "lpcm" || fourcc === "sowt" || fourcc === "twos" || fourcc === "in24" || fourcc === "in32"
            ? v2Bits || undefined
            : undefined,
        bitrate: ctx.calcBitrate,
        bitrateMode: fourcc === "alac" || fourcc === "fLaC" || fourcc === "lpcm" || fourcc === "sowt" || fourcc === "twos"
            ? "Lossless"
            : undefined,
        duration: ctx.duration || undefined,
        streamBytes: ctx.streamBytes,
        language: ctx.language,
        title: ctx.title,
        flags: ctx.flags,
    };

    for (const child of scanBoxes(entryBytes, childOffset, entryBytes.length)) {
        const sub = entryBytes.subarray(child.dataStart, child.end);
        if (child.type === "esds") {
            const cfg = parseEsds(sub);
            audio.codec = cfg.codec ?? audio.codec;
            audio.profile = cfg.profile ?? audio.profile;
            audio.channels = cfg.channels ?? audio.channels;
            audio.channelLayout = cfg.channelLayout ?? audio.channelLayout;
            audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
            audio.bitrate = audio.bitrate ?? cfg.bitrate;
        } else if (child.type === "dac3") {
            Object.assign(audio, parseDac3(sub));
        } else if (child.type === "dec3") {
            const cfg = parseDec3(sub);
            audio.codec = cfg.codec ?? audio.codec;
            audio.profile = cfg.profile ?? audio.profile;
            audio.channels = cfg.channels ?? audio.channels;
            audio.channelLayout = cfg.channelLayout ?? audio.channelLayout;
            audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
            audio.bitrate = audio.bitrate ?? cfg.bitrate;
            audio.spatial = cfg.spatial ?? audio.spatial;
        } else if (child.type === "alac") {
            const cfg = parseAlac(sub);
            audio.codec = "ALAC";
            audio.channels = cfg.channels ?? audio.channels;
            audio.channelLayout = cfg.channelLayout ?? audio.channelLayout;
            audio.bitDepth = cfg.bitDepth ?? audio.bitDepth;
            audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
            audio.bitrate = audio.bitrate ?? cfg.bitrate;
            audio.bitrateMode = "Lossless";
        } else if (child.type === "dOps") {
            const cfg = parseOpusHead(sub, true);
            audio.codec = "Opus";
            audio.channels = cfg.channels ?? audio.channels;
            audio.channelLayout = cfg.channelLayout ?? audio.channelLayout;
            audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
        } else if (child.type === "dfLa" && sub.length >= 42) {
            // FullBox (4) + FLAC STREAMINFO block header (4) + 34 bytes STREAMINFO.
            const sr = new SliceReader(sub, 18);
            const packed = sr.u32be();
            const rate = (packed >> 12) & 0xfffff;
            const ch = ((packed >> 9) & 0x7) + 1;
            const bps = ((packed >> 4) & 0x1f) + 1;
            audio.codec = "FLAC";
            audio.sampleRate = rate || audio.sampleRate;
            audio.channels = ch;
            audio.channelLayout = layoutFromChannels(ch);
            audio.bitDepth = bps;
            audio.bitrateMode = "Lossless";
        } else if (child.type === "btrt" && sub.length >= 12 && !audio.bitrate) {
            const br = new SliceReader(sub);
            br.skip(4);
            const maxBr = br.u32be();
            const avgBr = br.u32be();
            audio.bitrate = avgBr || maxBr || undefined;
        }
    }
    return audio;
}

function parseUdta(bytes: Uint8Array, result: ParsedContainer, includeCover: boolean): void {
    for (const box of scanBoxes(bytes, 0, bytes.length)) {
        if (box.type === "meta") {
            parseMeta(bytes.subarray(box.dataStart, box.end), result, includeCover);
        } else if (box.type === "chpl") {
            parseChpl(bytes.subarray(box.dataStart, box.end), result.chapters);
        } else if (box.type === "\u00a9xyz") {
            const raw = readQtString(bytes.subarray(box.dataStart, box.end));
            const gps = parseIso6709(raw);
            if (gps) {
                result.gps = gps;
                result.tags.push({ scope: "General", key: "GPS", value: raw });
            }
        } else if (ITUNES_TAGS[box.type]) {
            const text = readQtString(bytes.subarray(box.dataStart, box.end));
            if (text) result.tags.push({ scope: "General", key: ITUNES_TAGS[box.type], value: text });
        }
    }
}

function parseMeta(bytes: Uint8Array, result: ParsedContainer, includeCover: boolean): void {
    // MP4 `meta` is a FullBox (4-byte version+flags); QuickTime `meta` sometimes omits the 4 bytes.
    const start = bytes.length >= 12 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 0 ? 4 : 0;
    const boxes = scanBoxes(bytes, start, bytes.length);
    const keys: string[] = [];

    for (const box of boxes) {
        if (box.type === "keys") {
            const r = new SliceReader(bytes, box.dataStart);
            if (r.has(8)) {
                r.skip(4); // version+flags
                const count = Math.min(r.u32be(), 256);
                for (let i = 0; i < count && r.has(8); i += 1) {
                    const keySize = r.u32be();
                    r.skip(4); // namespace ("mdta")
                    if (keySize >= 8) keys.push(r.utf8(keySize - 8));
                }
            }
        }
    }

    const ilst = boxes.find((b) => b.type === "ilst");
    if (!ilst) return;
    for (const item of scanBoxes(bytes, ilst.dataStart, ilst.end)) {
        const subBoxes = scanBoxes(bytes, item.dataStart, item.end);
        const dataBox = subBoxes.find((b) => b.type === "data");
        if (!dataBox || dataBox.end - dataBox.dataStart < 8) continue;
        const dr = new SliceReader(bytes, dataBox.dataStart);
        const dataType = dr.u32be();
        dr.skip(4); // locale
        const payload = bytes.subarray(dr.offset, dataBox.end);

        if (item.type === "covr") {
            if (includeCover && !result.cover && payload.length > 0 && payload.length <= 2 * 1024 * 1024) {
                const mimeType = dataType === 14 ? "image/png" : "image/jpeg";
                result.cover = { mimeType, bytes: payload.slice() };
            }
            continue;
        }

        let label = ITUNES_TAGS[item.type];
        if (item.type === "----") {
            const nameBox = subBoxes.find((b) => b.type === "name");
            if (nameBox && nameBox.end - nameBox.dataStart > 4) {
                label = decodeUtf8(bytes.subarray(nameBox.dataStart + 4, nameBox.end));
            }
        } else if (!label && keys.length > 0) {
            const keyIdx = new SliceReader(bytes, item.start + 4).u32be();
            if (keyIdx >= 1 && keyIdx <= keys.length) {
                label = cleanMdtaKey(keys[keyIdx - 1]);
            }
        }
        if (!label) continue;

        let value = "";
        if (dataType === 1) value = decodeUtf8(payload);
        else if (item.type === "trkn" || item.type === "disk") {
            if (payload.length >= 6) {
                const tr = new SliceReader(payload);
                tr.skip(2);
                const num = tr.u16be();
                const tot = tr.u16be();
                if (num > 0) value = tot > 0 ? `${num}/${tot}` : String(num);
            }
        } else if (dataType === 21 && payload.length <= 4) {
            value = String(payload.reduce((acc, b) => (acc << 8) | b, 0));
        }

        if (!value) continue;
        if (label === "GPS" || label.toLowerCase().includes("location")) {
            const gps = parseIso6709(value);
            if (gps) result.gps = gps;
        }
        result.tags.push({ scope: "General", key: label, value });
    }
}

function cleanMdtaKey(key: string): string {
    const map: Record<string, string> = {
        "com.apple.quicktime.location.ISO6709": "GPS",
        "com.apple.quicktime.make": "Camera Make",
        "com.apple.quicktime.model": "Camera Model",
        "com.apple.quicktime.software": "Software",
        "com.apple.quicktime.creationdate": "Recorded",
        "com.apple.quicktime.title": "Title",
        "com.apple.quicktime.author": "Author",
        "com.apple.quicktime.comment": "Comment",
    };
    return map[key] ?? key.replace(/^com\.apple\.quicktime\./, "");
}

function readQtString(bytes: Uint8Array): string {
    if (bytes.length >= 4) {
        const r = new SliceReader(bytes);
        const len = r.u16be();
        r.skip(2); // lang code
        if (len > 0 && 4 + len <= bytes.length) return decodeUtf8(bytes.subarray(4, 4 + len));
    }
    return decodeUtf8(bytes);
}

/** Parses ISO 6709 coordinates like "+48.8566+002.3522+035.0/" found in phone videos. */
export function parseIso6709(text: string): GpsLocation | undefined {
    const match = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/.exec(text.trim());
    if (!match) return undefined;
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
    const altitude = match[3] !== undefined ? Number(match[3]) : undefined;
    return { lat, lon, altitude: Number.isFinite(altitude) ? altitude : undefined };
}

function parseChpl(bytes: Uint8Array, out: ChapterInfo[]): void {
    const r = new SliceReader(bytes);
    if (!r.has(9)) return;
    const version = r.u8();
    r.skip(3); // flags
    if (version === 1) r.skip(4); // reserved
    const count = Math.min(r.u8(), 200);
    for (let i = 0; i < count && r.has(9); i += 1) {
        const start100ns = r.u64be();
        const titleLen = r.u8();
        const title = r.utf8(titleLen);
        out.push({ index: i + 1, start: start100ns / 10_000_000, title: title || undefined });
    }
    for (let i = 0; i + 1 < out.length; i += 1) out[i].end = out[i + 1].start;
}

async function readQtChapters(source: FileSource, raw: RawTrack): Promise<ChapterInfo[]> {
    const out: ChapterInfo[] = [];
    for (let i = 0; i < raw.chapterOffsets.length && i < 100; i += 1) {
        const entry = raw.chapterOffsets[i];
        if (entry.size < 2 || entry.size > 1024) continue;
        const buf = await source.read(entry.offset, entry.size);
        if (buf.length < 2) continue;
        const textLen = (buf[0] << 8) | buf[1];
        const title = textLen > 0 && 2 + textLen <= buf.length ? decodeUtf8(buf.subarray(2, 2 + textLen)) : "";
        out.push({ index: out.length + 1, start: entry.start, title: title || undefined });
    }
    for (let i = 0; i + 1 < out.length; i += 1) out[i].end = out[i + 1].start;
    return out;
}
