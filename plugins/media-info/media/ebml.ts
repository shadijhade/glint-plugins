// Matroska / WebM (EBML) container parser with SeekHead jumping, HDR/DV, chapters, per-track stats tags, and attachments.

import {
    colorMatrixName,
    colorPrimariesName,
    colorTransferName,
    formatAspectRatio,
    hdrFromTransfer,
    layoutFromChannels,
    parseAudioSpecificConfig,
    parseAv1C,
    parseAvcC,
    parseDvcC,
    parseHvcC,
    parseOpusHead,
    parseVorbisIdent,
    parseVpcC,
} from "./codecs.ts";
import { normalizeLanguage } from "./languages.ts";
import { decodeAscii, decodeUtf8, type FileSource, SliceReader } from "./reader.ts";
import type {
    AttachmentInfo,
    AudioTrack,
    ChapterInfo,
    ContainerFormat,
    ContainerInfo,
    CoverArt,
    SubtitleTrack,
    TagEntry,
    TrackFlags,
    VideoTrack,
} from "./types.ts";

export interface ParsedEbml {
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    subtitles: SubtitleTrack[];
    chapters: ChapterInfo[];
    attachments: AttachmentInfo[];
    tags: TagEntry[];
    cover?: CoverArt;
}

// Key EBML / Matroska Element IDs.
const ID_EBML = 0x1a45dfa3;
const ID_DOCTYPE = 0x4282;
const ID_SEGMENT = 0x18538067;
const ID_SEEKHEAD = 0x114d9b74;
const ID_SEEK = 0x4dbb;
const ID_SEEK_ID = 0x53ab;
const ID_SEEK_POS = 0x53ac;
const ID_INFO = 0x1549a966;
const ID_TRACKS = 0x1654ae6b;
const ID_CLUSTER = 0x1f43b675;
const ID_CHAPTERS = 0x1043a770;
const ID_ATTACHMENTS = 0x1941a469;
const ID_TAGS = 0x1254c367;

const MAX_SECTION_BYTES = 4 * 1024 * 1024;
/** Matroska DateUTC epoch: 2001-01-01T00:00:00Z in Unix ms. */
const MKV_EPOCH_MS = Date.UTC(2001, 0, 1, 0, 0, 0);

const MKV_VIDEO_CODECS: Record<string, string> = {
    V_MPEG4: "MPEG-4 Visual",
    "V_MPEG4/ISO/AVC": "H.264 / AVC",
    "V_MPEGH/ISO/HEVC": "H.265 / HEVC",
    V_AV1: "AV1",
    V_VP9: "VP9",
    V_VP8: "VP8",
    V_MPEG2: "MPEG-2",
    V_MPEG1: "MPEG-1",
    V_THEORA: "Theora",
    V_PRORES: "Apple ProRes",
    V_FFV1: "FFV1",
    "V_MS/VFW/FOURCC": "VfW Video",
};

const MKV_AUDIO_CODECS: Record<string, string> = {
    A_AAC: "AAC",
    "A_AAC/MPEG4/LC": "AAC",
    "A_AAC/MPEG4/LC/SBR": "AAC",
    "A_AAC/MPEG2/LC": "AAC",
    A_AC3: "AC-3",
    A_EAC3: "E-AC-3",
    A_TRUEHD: "Dolby TrueHD",
    A_DTS: "DTS",
    "A_DTS/EXPRESS": "DTS Express",
    "A_DTS/LOSSLESS": "DTS-HD MA",
    A_FLAC: "FLAC",
    A_OPUS: "Opus",
    A_VORBIS: "Vorbis",
    "A_MPEG/L3": "MP3",
    "A_MPEG/L2": "MP2",
    A_ALAC: "ALAC",
    "A_PCM/INT/LIT": "PCM",
    "A_PCM/INT/BIG": "PCM",
    "A_PCM/FLOAT/IEEE": "PCM (Float)",
    A_WAVPACK4: "WavPack",
};

const MKV_SUB_CODECS: Record<string, string> = {
    "S_TEXT/UTF8": "SubRip (SRT)",
    "S_TEXT/ASCII": "SubRip (SRT)",
    "S_TEXT/ASS": "ASS",
    "S_TEXT/SSA": "SSA",
    "S_TEXT/WEBVTT": "WebVTT",
    "S_TEXT/USF": "USF",
    "S_HDMV/PGS": "PGS (Blu-ray)",
    "S_HDMV/TEXTST": "HDMV TextST",
    S_VOBSUB: "VobSub",
    S_DVBSUB: "DVB Subtitle",
    S_KATE: "Kate",
};

interface EbmlElem {
    id: number;
    dataStart: number;
    dataEnd: number;
    unknownSize: boolean;
}

function readVintId(bytes: Uint8Array, pos: number): { id: number; len: number } | null {
    if (pos >= bytes.length) return null;
    const first = bytes[pos];
    if (first === 0) return null;
    let len = 1;
    let mask = 0x80;
    while (len <= 4 && (first & mask) === 0) {
        len += 1;
        mask >>= 1;
    }
    if (len > 4 || pos + len > bytes.length) return null;
    let id = 0;
    for (let i = 0; i < len; i += 1) id = id * 256 + bytes[pos + i];
    return { id, len };
}

function readVintSize(bytes: Uint8Array, pos: number): { size: number; len: number; unknown: boolean } | null {
    if (pos >= bytes.length) return null;
    const first = bytes[pos];
    if (first === 0) return null;
    let len = 1;
    let mask = 0x80;
    while (len <= 8 && (first & mask) === 0) {
        len += 1;
        mask >>= 1;
    }
    if (len > 8 || pos + len > bytes.length) return null;
    let size = first & (mask - 1);
    let allOnes = size === mask - 1;
    for (let i = 1; i < len; i += 1) {
        const b = bytes[pos + i];
        size = size * 256 + b;
        if (b !== 0xff) allOnes = false;
    }
    return { size, len, unknown: allOnes };
}

function iterChildren(bytes: Uint8Array, from: number, to: number): EbmlElem[] {
    const out: EbmlElem[] = [];
    let pos = from;
    const end = Math.min(to, bytes.length);
    while (pos < end && out.length < 4096) {
        const idRead = readVintId(bytes, pos);
        if (!idRead) break;
        const sizeRead = readVintSize(bytes, pos + idRead.len);
        if (!sizeRead) break;
        const dataStart = pos + idRead.len + sizeRead.len;
        const dataEnd = sizeRead.unknown ? end : Math.min(end, dataStart + sizeRead.size);
        out.push({ id: idRead.id, dataStart, dataEnd, unknownSize: sizeRead.unknown });
        if (sizeRead.unknown || dataEnd <= pos) break;
        pos = dataEnd;
    }
    return out;
}

function readUint(bytes: Uint8Array, from: number, to: number): number {
    let v = 0;
    const len = Math.min(to - from, 7);
    for (let i = 0; i < len; i += 1) v = v * 256 + bytes[from + i];
    return v;
}

function readInt(bytes: Uint8Array, from: number, to: number): number {
    const len = Math.min(to - from, 7);
    if (len <= 0) return 0;
    let v = bytes[from] >= 0x80 ? bytes[from] - 256 : bytes[from];
    for (let i = 1; i < len; i += 1) v = v * 256 + bytes[from + i];
    return v;
}

function readFloat(bytes: Uint8Array, from: number, to: number): number {
    const len = to - from;
    const r = new SliceReader(bytes, from);
    if (len === 4) return r.f32be();
    if (len === 8) return r.f64be();
    return 0;
}

/** Parses an MKV / MKA / WebM file via SeekHead jumping without scanning Clusters. */
export async function parseEbml(source: FileSource, includeCover: boolean, quick: boolean): Promise<ParsedEbml> {
    const head = await source.read(0, Math.min(source.size, 64 * 1024));
    let docType = "matroska";
    let pos = 0;

    // 1. Parse EBML header.
    const ebmlId = readVintId(head, pos);
    if (ebmlId?.id === ID_EBML) {
        const ebmlSize = readVintSize(head, pos + ebmlId.len);
        if (ebmlSize) {
            const dataStart = pos + ebmlId.len + ebmlSize.len;
            const dataEnd = Math.min(head.length, dataStart + ebmlSize.size);
            for (const child of iterChildren(head, dataStart, dataEnd)) {
                if (child.id === ID_DOCTYPE) {
                    docType = decodeAscii(head.subarray(child.dataStart, child.dataEnd)).toLowerCase();
                }
            }
            pos = dataEnd;
        }
    }

    const format: ContainerFormat = docType === "webm" ? "WebM" : "Matroska";
    const container: ContainerInfo = { format, profile: docType === "webm" ? "WebM" : "Matroska" };
    const result: ParsedEbml = {
        container,
        video: [],
        audio: [],
        subtitles: [],
        chapters: [],
        attachments: [],
        tags: [],
    };

    // 2. Locate Segment header.
    const segId = readVintId(head, pos);
    if (segId?.id !== ID_SEGMENT) return result;
    const segSize = readVintSize(head, pos + segId.len);
    if (!segSize) return result;
    const segmentDataOffset = pos + segId.len + segSize.len;

    // Map of wanted top-level section ID -> absolute file offset.
    const targets = new Map<number, number>();
    const seekHeadsVisited = new Set<number>();

    // Walk top-level children already buffered in `head` until we hit Cluster.
    let scanPos = segmentDataOffset;
    while (scanPos + 4 <= head.length) {
        const cid = readVintId(head, scanPos);
        if (!cid) break;
        const csz = readVintSize(head, scanPos + cid.len);
        if (!csz) break;
        if (cid.id === ID_CLUSTER) break;
        const dataStart = scanPos + cid.len + csz.len;
        const dataEnd = csz.unknown ? head.length : dataStart + csz.size;
        if (cid.id === ID_SEEKHEAD && dataEnd <= head.length) {
            seekHeadsVisited.add(scanPos);
            collectSeekHead(head.subarray(dataStart, dataEnd), segmentDataOffset, targets);
        } else if (
            cid.id === ID_INFO ||
            cid.id === ID_TRACKS ||
            cid.id === ID_CHAPTERS ||
            cid.id === ID_TAGS ||
            cid.id === ID_ATTACHMENTS
        ) {
            if (!targets.has(cid.id)) targets.set(cid.id, scanPos);
        }
        if (csz.unknown || dataEnd <= scanPos) break;
        scanPos = dataEnd;
    }

    // Follow a secondary SeekHead (often at the end of an MKV, pointing to Chapters/Tags).
    if (!quick && targets.has(ID_SEEKHEAD)) {
        const nextSeek = targets.get(ID_SEEKHEAD)!;
        if (!seekHeadsVisited.has(nextSeek)) {
            seekHeadsVisited.add(nextSeek);
            const sec = await readElementPayload(source, nextSeek, ID_SEEKHEAD, 64 * 1024);
            if (sec) collectSeekHead(sec, segmentDataOffset, targets);
        }
    }

    // 3. Parse Info.
    let timestampScale = 1_000_000;
    const infoPos = targets.get(ID_INFO);
    if (infoPos !== undefined) {
        const payload = await readElementPayload(source, infoPos, ID_INFO, 256 * 1024);
        if (payload) {
            timestampScale = parseInfo(payload, container);
        }
    }

    // 4. Parse Tracks.
    const trackUidToObj = new Map<
        number,
        | { kind: "video"; track: VideoTrack }
        | { kind: "audio"; track: AudioTrack }
        | { kind: "subtitle"; track: SubtitleTrack }
    >();
    const tracksPos = targets.get(ID_TRACKS);
    if (tracksPos !== undefined) {
        const payload = await readElementPayload(source, tracksPos, ID_TRACKS, MAX_SECTION_BYTES);
        if (payload) {
            parseTracks(payload, result, trackUidToObj);
        }
    }

    // 5. Parse Tags (useful even in quick mode? Only if small! Gives track bitrates `BPS`!).
    const tagsPos = targets.get(ID_TAGS);
    if (tagsPos !== undefined) {
        const limit = quick ? 128 * 1024 : 2 * 1024 * 1024;
        const payload = await readElementPayload(source, tagsPos, ID_TAGS, limit);
        if (payload) {
            parseTags(payload, result, trackUidToObj);
        }
    }

    if (!quick) {
        // 6. Parse Chapters.
        const chapPos = targets.get(ID_CHAPTERS);
        if (chapPos !== undefined) {
            const payload = await readElementPayload(source, chapPos, ID_CHAPTERS, 1024 * 1024);
            if (payload) parseChapters(payload, result.chapters);
        }

        // 7. Parse Attachments (fonts & embedded cover art).
        const attPos = targets.get(ID_ATTACHMENTS);
        if (attPos !== undefined) {
            const payload = await readElementPayload(source, attPos, ID_ATTACHMENTS, MAX_SECTION_BYTES);
            if (payload) parseAttachments(payload, result, includeCover);
        }
    }

    // Suppress unused variable warning for timestampScale (used in duration calc inside parseInfo).
    void timestampScale;

    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }

    return result;
}

function collectSeekHead(bytes: Uint8Array, segmentDataOffset: number, targets: Map<number, number>): void {
    for (const child of iterChildren(bytes, 0, bytes.length)) {
        if (child.id !== ID_SEEK) continue;
        let seekId = 0;
        let seekPos = -1;
        for (const sub of iterChildren(bytes, child.dataStart, child.dataEnd)) {
            if (sub.id === ID_SEEK_ID) seekId = readUint(bytes, sub.dataStart, sub.dataEnd);
            else if (sub.id === ID_SEEK_POS) seekPos = readUint(bytes, sub.dataStart, sub.dataEnd);
        }
        if (seekId && seekPos >= 0 && !targets.has(seekId)) {
            targets.set(seekId, segmentDataOffset + seekPos);
        }
    }
}

async function readElementPayload(
    source: FileSource,
    offset: number,
    expectedId: number,
    maxBytes: number,
): Promise<Uint8Array | null> {
    const peek = await source.read(offset, 16);
    if (peek.length < 2) return null;
    const idRead = readVintId(peek, 0);
    if (!idRead || idRead.id !== expectedId) return null;
    const sizeRead = readVintSize(peek, idRead.len);
    if (!sizeRead || sizeRead.unknown || sizeRead.size <= 0) return null;
    const len = Math.min(sizeRead.size, maxBytes);
    const dataStart = offset + idRead.len + sizeRead.len;
    const data = await source.read(dataStart, len);
    return data.length > 0 ? data : null;
}

function parseInfo(bytes: Uint8Array, container: ContainerInfo): number {
    let scale = 1_000_000;
    let rawDuration = 0;
    for (const child of iterChildren(bytes, 0, bytes.length)) {
        switch (child.id) {
            case 0x2ad7b1: // TimestampScale
                scale = readUint(bytes, child.dataStart, child.dataEnd) || 1_000_000;
                break;
            case 0x4489: // Duration
                rawDuration = readFloat(bytes, child.dataStart, child.dataEnd);
                break;
            case 0x4d80: // MuxingApp
                container.muxingApp = decodeUtf8(bytes.subarray(child.dataStart, child.dataEnd));
                break;
            case 0x5741: // WritingApp
                container.writingApp = decodeUtf8(bytes.subarray(child.dataStart, child.dataEnd));
                break;
            case 0x7ba9: // Title
                container.title = decodeUtf8(bytes.subarray(child.dataStart, child.dataEnd));
                break;
            case 0x4461: {
                // DateUTC (signed nanoseconds since 2001-01-01)
                const ns = readInt(bytes, child.dataStart, child.dataEnd);
                const d = new Date(MKV_EPOCH_MS + ns / 1_000_000);
                if (Number.isFinite(d.getTime()) && d.getUTCFullYear() >= 1970 && d.getUTCFullYear() <= 2100) {
                    container.created = d;
                }
                break;
            }
        }
    }
    if (rawDuration > 0) {
        container.duration = (rawDuration * scale) / 1_000_000_000;
    }
    return scale;
}

function parseTracks(
    bytes: Uint8Array,
    result: ParsedEbml,
    trackUidToObj: Map<
        number,
        | { kind: "video"; track: VideoTrack }
        | { kind: "audio"; track: AudioTrack }
        | { kind: "subtitle"; track: SubtitleTrack }
    >,
): void {
    for (const entry of iterChildren(bytes, 0, bytes.length)) {
        if (entry.id !== 0xae) continue; // TrackEntry
        let trackNum = 0;
        let trackUid = 0;
        let trackType = 0;
        let codecId = "";
        let codecName: string | undefined;
        let codecPrivate: Uint8Array | undefined;
        let defaultDuration = 0;
        let lang: string | undefined;
        let langIetf: string | undefined;
        let name: string | undefined;
        const flags: TrackFlags = { enabled: true, default: true };
        let videoBytes: Uint8Array | undefined;
        let audioBytes: Uint8Array | undefined;
        let dvData: Uint8Array | undefined;

        for (const field of iterChildren(bytes, entry.dataStart, entry.dataEnd)) {
            switch (field.id) {
                case 0xd7:
                    trackNum = readUint(bytes, field.dataStart, field.dataEnd);
                    break;
                case 0x73c5:
                    trackUid = readUint(bytes, field.dataStart, field.dataEnd);
                    break;
                case 0x83:
                    trackType = readUint(bytes, field.dataStart, field.dataEnd);
                    break;
                case 0x86:
                    codecId = decodeAscii(bytes.subarray(field.dataStart, field.dataEnd));
                    break;
                case 0x258688:
                    codecName = decodeUtf8(bytes.subarray(field.dataStart, field.dataEnd));
                    break;
                case 0x63a2:
                    codecPrivate = bytes.subarray(field.dataStart, field.dataEnd);
                    break;
                case 0x23e383:
                    defaultDuration = readUint(bytes, field.dataStart, field.dataEnd);
                    break;
                case 0x22b59c:
                    lang = normalizeLanguage(decodeAscii(bytes.subarray(field.dataStart, field.dataEnd)));
                    break;
                case 0x22b59d:
                    langIetf = normalizeLanguage(decodeAscii(bytes.subarray(field.dataStart, field.dataEnd)));
                    break;
                case 0x536e:
                    name = decodeUtf8(bytes.subarray(field.dataStart, field.dataEnd));
                    break;
                case 0x88:
                    flags.default = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0x55aa:
                    flags.forced = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0xb9:
                    flags.enabled = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0x55ab:
                    flags.hearingImpaired = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0x55ac:
                    flags.visualImpaired = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0x55ae:
                    flags.original = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0x55af:
                    flags.commentary = readUint(bytes, field.dataStart, field.dataEnd) === 1;
                    break;
                case 0xe0:
                    videoBytes = bytes.subarray(field.dataStart, field.dataEnd);
                    break;
                case 0xe1:
                    audioBytes = bytes.subarray(field.dataStart, field.dataEnd);
                    break;
                case 0x41e4: {
                    // BlockAdditionMapping — check for Dolby Vision dvcC/dvvC.
                    let mapType = 0;
                    let extra: Uint8Array | undefined;
                    for (const m of iterChildren(bytes, field.dataStart, field.dataEnd)) {
                        if (m.id === 0x41e7) mapType = readUint(bytes, m.dataStart, m.dataEnd);
                        else if (m.id === 0x41ed) extra = bytes.subarray(m.dataStart, m.dataEnd);
                    }
                    if ((mapType === 0x64766343 || mapType === 0x64767643) && extra) {
                        dvData = extra;
                    }
                    break;
                }
            }
        }

        const language = langIetf ?? lang;

        if (trackType === 1) {
            const video = buildMkvVideo({
                index: result.video.length + 1,
                id: trackNum,
                codecId,
                codecName,
                codecPrivate,
                defaultDuration,
                language,
                name,
                flags,
                videoBytes,
                dvData,
            });
            result.video.push(video);
            if (trackUid) trackUidToObj.set(trackUid, { kind: "video", track: video });
        } else if (trackType === 2) {
            const audio = buildMkvAudio({
                index: result.audio.length + 1,
                id: trackNum,
                codecId,
                codecName,
                codecPrivate,
                language,
                name,
                flags,
                audioBytes,
            });
            result.audio.push(audio);
            if (trackUid) trackUidToObj.set(trackUid, { kind: "audio", track: audio });
        } else if (trackType === 17) {
            const sub: SubtitleTrack = {
                index: result.subtitles.length + 1,
                id: trackNum,
                format: MKV_SUB_CODECS[codecId] ?? codecName ?? codecId,
                codecId,
                language,
                title: name,
                flags,
            };
            result.subtitles.push(sub);
            if (trackUid) trackUidToObj.set(trackUid, { kind: "subtitle", track: sub });
        }
    }
}

function buildMkvVideo(ctx: {
    index: number;
    id: number;
    codecId: string;
    codecName?: string;
    codecPrivate?: Uint8Array;
    defaultDuration: number;
    language?: string;
    name?: string;
    flags: TrackFlags;
    videoBytes?: Uint8Array;
    dvData?: Uint8Array;
}): VideoTrack {
    const video: VideoTrack = {
        index: ctx.index,
        id: ctx.id,
        codec: MKV_VIDEO_CODECS[ctx.codecId] ?? ctx.codecName ?? ctx.codecId,
        codecId: ctx.codecId,
        width: 0,
        height: 0,
        fps: ctx.defaultDuration > 0 ? 1_000_000_000 / ctx.defaultDuration : undefined,
        language: ctx.language,
        title: ctx.name,
        flags: ctx.flags,
    };

    if (ctx.videoBytes) {
        let dispUnit = 0;
        let dispW = 0;
        let dispH = 0;
        for (const v of iterChildren(ctx.videoBytes, 0, ctx.videoBytes.length)) {
            switch (v.id) {
                case 0xb0:
                    video.width = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    break;
                case 0xba:
                    video.height = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    break;
                case 0x54b0:
                    dispW = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    break;
                case 0x54ba:
                    dispH = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    break;
                case 0x54b2:
                    dispUnit = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    break;
                case 0x9a: {
                    const inter = readUint(ctx.videoBytes, v.dataStart, v.dataEnd);
                    if (inter === 1) video.scanType = "Interlaced";
                    else if (inter === 2) video.scanType = "Progressive";
                    break;
                }
                case 0x55b0:
                    parseMkvColour(ctx.videoBytes.subarray(v.dataStart, v.dataEnd), video);
                    break;
            }
        }
        if (dispUnit === 0 && dispW > 0 && dispH > 0) {
            video.displayWidth = dispW;
            video.displayHeight = dispH;
        } else {
            video.displayWidth = video.width;
            video.displayHeight = video.height;
        }
    }

    if (ctx.codecPrivate && ctx.codecPrivate.length > 0) {
        const cfg =
            ctx.codecId === "V_MPEG4/ISO/AVC"
                ? parseAvcC(ctx.codecPrivate)
                : ctx.codecId === "V_MPEGH/ISO/HEVC"
                  ? parseHvcC(ctx.codecPrivate)
                  : ctx.codecId === "V_AV1"
                    ? parseAv1C(ctx.codecPrivate)
                    : ctx.codecId === "V_VP9"
                      ? parseVpcC(ctx.codecPrivate, false)
                      : undefined;
        if (cfg) {
            video.profile = cfg.profile ?? video.profile;
            video.level = cfg.level ?? video.level;
            video.tier = cfg.tier ?? video.tier;
            video.bitDepth = video.bitDepth ?? cfg.bitDepth;
            video.chroma = video.chroma ?? cfg.chroma;
            video.scanType = video.scanType ?? cfg.scanType;
            video.refFrames = cfg.refFrames ?? video.refFrames;
            video.colorPrimaries = video.colorPrimaries ?? cfg.colorPrimaries;
            video.transfer = video.transfer ?? cfg.transfer;
            video.matrix = video.matrix ?? cfg.matrix;
            video.colorRange = video.colorRange ?? cfg.colorRange;
            video.hdr = video.hdr ?? cfg.hdr;
        }
    }

    if (ctx.dvData) {
        const dv = parseDvcC(ctx.dvData);
        if (dv) {
            video.dolbyVision = dv;
            video.hdr = dv.label;
        }
    }

    if (video.displayWidth && video.displayHeight) {
        video.dar = formatAspectRatio(video.displayWidth, video.displayHeight);
    }
    return video;
}

function parseMkvColour(bytes: Uint8Array, video: VideoTrack): void {
    let subH: number | undefined;
    let subV: number | undefined;
    for (const c of iterChildren(bytes, 0, bytes.length)) {
        switch (c.id) {
            case 0x55b1:
                video.matrix = colorMatrixName(readUint(bytes, c.dataStart, c.dataEnd));
                break;
            case 0x55b2: {
                const bits = readUint(bytes, c.dataStart, c.dataEnd);
                if (bits >= 8 && bits <= 16) video.bitDepth = bits;
                break;
            }
            case 0x55b3:
                subH = readUint(bytes, c.dataStart, c.dataEnd);
                break;
            case 0x55b4:
                subV = readUint(bytes, c.dataStart, c.dataEnd);
                break;
            case 0x55b9: {
                const range = readUint(bytes, c.dataStart, c.dataEnd);
                if (range === 1) video.colorRange = "Limited";
                else if (range === 2) video.colorRange = "Full";
                break;
            }
            case 0x55ba: {
                const code = readUint(bytes, c.dataStart, c.dataEnd);
                video.transfer = colorTransferName(code);
                video.hdr = hdrFromTransfer(code, video.transfer) ?? video.hdr;
                break;
            }
            case 0x55bb:
                video.colorPrimaries = colorPrimariesName(readUint(bytes, c.dataStart, c.dataEnd));
                break;
            case 0x55bc: {
                const cll = readUint(bytes, c.dataStart, c.dataEnd);
                if (cll > 0) video.maxCll = cll;
                break;
            }
            case 0x55bd: {
                const fall = readUint(bytes, c.dataStart, c.dataEnd);
                if (fall > 0) video.maxFall = fall;
                break;
            }
            case 0x55d0: {
                // MasteringMetadata
                let maxLum = 0;
                let minLum = 0;
                for (const m of iterChildren(bytes, c.dataStart, c.dataEnd)) {
                    if (m.id === 0x55d9) maxLum = readFloat(bytes, m.dataStart, m.dataEnd);
                    else if (m.id === 0x55da) minLum = readFloat(bytes, m.dataStart, m.dataEnd);
                }
                if (maxLum > 0) video.mastering = { maxLuminance: maxLum, minLuminance: minLum };
                break;
            }
        }
    }
    if (subH !== undefined && subV !== undefined) {
        if (subH === 1 && subV === 1) video.chroma = "4:2:0";
        else if (subH === 1 && subV === 0) video.chroma = "4:2:2";
        else if (subH === 0 && subV === 0) video.chroma = "4:4:4";
    }
}

function buildMkvAudio(ctx: {
    index: number;
    id: number;
    codecId: string;
    codecName?: string;
    codecPrivate?: Uint8Array;
    language?: string;
    name?: string;
    flags: TrackFlags;
    audioBytes?: Uint8Array;
}): AudioTrack {
    let sampleRate = 8000;
    let outputRate = 0;
    let channels = 1;
    let bitDepth = 0;

    if (ctx.audioBytes) {
        for (const a of iterChildren(ctx.audioBytes, 0, ctx.audioBytes.length)) {
            if (a.id === 0xb5) sampleRate = Math.round(readFloat(ctx.audioBytes, a.dataStart, a.dataEnd));
            else if (a.id === 0x78b5) outputRate = Math.round(readFloat(ctx.audioBytes, a.dataStart, a.dataEnd));
            else if (a.id === 0x9f) channels = readUint(ctx.audioBytes, a.dataStart, a.dataEnd);
            else if (a.id === 0x6264) bitDepth = readUint(ctx.audioBytes, a.dataStart, a.dataEnd);
        }
    }

    const isLossless =
        ctx.codecId === "A_FLAC" ||
        ctx.codecId === "A_TRUEHD" ||
        ctx.codecId === "A_ALAC" ||
        ctx.codecId === "A_DTS/LOSSLESS" ||
        ctx.codecId.startsWith("A_PCM");

    const hasMeaningfulBitDepth =
        isLossless || ctx.codecId.startsWith("A_DTS") || ctx.codecId === "A_WAVPACK4";

    const audio: AudioTrack = {
        index: ctx.index,
        id: ctx.id,
        codec: MKV_AUDIO_CODECS[ctx.codecId] ?? ctx.codecName ?? ctx.codecId,
        codecId: ctx.codecId,
        channels: channels || undefined,
        channelLayout: layoutFromChannels(channels || undefined),
        sampleRate: outputRate || sampleRate || undefined,
        bitDepth: hasMeaningfulBitDepth && bitDepth > 0 ? bitDepth : undefined,
        bitrateMode: isLossless ? "Lossless" : undefined,
        language: ctx.language,
        title: ctx.name,
        flags: ctx.flags,
    };

    if (ctx.codecId === "A_AAC/MPEG4/LC/SBR") audio.profile = "HE-AAC (SBR)";
    else if (ctx.codecId.startsWith("A_AAC") && ctx.codecPrivate) {
        const cfg = parseAudioSpecificConfig(ctx.codecPrivate);
        audio.profile = cfg.profile ?? audio.profile;
        audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
        audio.channels = cfg.channels ?? audio.channels;
        audio.channelLayout = layoutFromChannels(audio.channels);
    } else if (ctx.codecId === "A_OPUS" && ctx.codecPrivate) {
        const cfg = parseOpusHead(ctx.codecPrivate, false);
        audio.channels = cfg.channels ?? audio.channels;
        audio.channelLayout = layoutFromChannels(audio.channels);
        audio.sampleRate = cfg.sampleRate ?? audio.sampleRate;
    } else if (ctx.codecId === "A_VORBIS" && ctx.codecPrivate) {
        // Matroska Vorbis CodecPrivate uses Xiph lacing: byte 0 = 2, lengths, then ident header.
        const idx = findAscii(ctx.codecPrivate, "\x01vorbis");
        if (idx >= 0) {
            const cfg = parseVorbisIdent(ctx.codecPrivate.subarray(idx));
            audio.bitrate = cfg.bitrate ?? audio.bitrate;
        }
    } else if (ctx.codecId === "A_FLAC" && ctx.codecPrivate && ctx.codecPrivate.length >= 42) {
        const sr = new SliceReader(ctx.codecPrivate, 18);
        const packed = sr.u32be();
        audio.sampleRate = ((packed >> 12) & 0xfffff) || audio.sampleRate;
        audio.channels = ((packed >> 9) & 0x7) + 1;
        audio.channelLayout = layoutFromChannels(audio.channels);
        audio.bitDepth = ((packed >> 4) & 0x1f) + 1;
    }

    // Detect Dolby Atmos / DTS:X hints in MKV track title or codec name when present.
    const hint = `${ctx.name ?? ""} ${ctx.codecName ?? ""}`;
    if (/\batmos\b/i.test(hint)) audio.spatial = "Dolby Atmos";
    else if (/\bdts[: -]?x\b/i.test(hint)) audio.spatial = "DTS:X";

    return audio;
}

function findAscii(bytes: Uint8Array, needle: string): number {
    for (let i = 0; i + needle.length <= bytes.length; i += 1) {
        let ok = true;
        for (let j = 0; j < needle.length; j += 1) {
            if (bytes[i + j] !== needle.charCodeAt(j)) {
                ok = false;
                break;
            }
        }
        if (ok) return i;
    }
    return -1;
}

function parseChapters(bytes: Uint8Array, out: ChapterInfo[]): void {
    for (const edition of iterChildren(bytes, 0, bytes.length)) {
        if (edition.id !== 0x45b9) continue; // EditionEntry
        for (const atom of iterChildren(bytes, edition.dataStart, edition.dataEnd)) {
            if (atom.id !== 0xb6) continue; // ChapterAtom
            let start = -1;
            let end: number | undefined;
            let title: string | undefined;
            let language: string | undefined;
            for (const f of iterChildren(bytes, atom.dataStart, atom.dataEnd)) {
                if (f.id === 0x91) start = readUint(bytes, f.dataStart, f.dataEnd) / 1_000_000_000;
                else if (f.id === 0x92) end = readUint(bytes, f.dataStart, f.dataEnd) / 1_000_000_000;
                else if (f.id === 0x80 && !title) {
                    for (const d of iterChildren(bytes, f.dataStart, f.dataEnd)) {
                        if (d.id === 0x85) title = decodeUtf8(bytes.subarray(d.dataStart, d.dataEnd));
                        else if (d.id === 0x437c || d.id === 0x437d) {
                            language = normalizeLanguage(decodeAscii(bytes.subarray(d.dataStart, d.dataEnd)));
                        }
                    }
                }
            }
            if (start >= 0) {
                out.push({ index: out.length + 1, start, end, title, language });
            }
        }
        if (out.length > 0) break; // Show primary edition.
    }
    for (let i = 0; i + 1 < out.length; i += 1) {
        out[i].end ??= out[i + 1].start;
    }
}

function parseTags(
    bytes: Uint8Array,
    result: ParsedEbml,
    trackUidToObj: Map<
        number,
        | { kind: "video"; track: VideoTrack }
        | { kind: "audio"; track: AudioTrack }
        | { kind: "subtitle"; track: SubtitleTrack }
    >,
): void {
    for (const tag of iterChildren(bytes, 0, bytes.length)) {
        if (tag.id !== 0x7373) continue; // Tag
        const targetTrackUids: number[] = [];
        const pairs: { name: string; value: string }[] = [];

        for (const child of iterChildren(bytes, tag.dataStart, tag.dataEnd)) {
            if (child.id === 0x63c0) {
                for (const t of iterChildren(bytes, child.dataStart, child.dataEnd)) {
                    if (t.id === 0x63c5) targetTrackUids.push(readUint(bytes, t.dataStart, t.dataEnd));
                }
            } else if (child.id === 0x67c8) {
                let key = "";
                let val = "";
                for (const st of iterChildren(bytes, child.dataStart, child.dataEnd)) {
                    if (st.id === 0x45a3) key = decodeUtf8(bytes.subarray(st.dataStart, st.dataEnd));
                    else if (st.id === 0x4487) val = decodeUtf8(bytes.subarray(st.dataStart, st.dataEnd));
                }
                if (key && val) pairs.push({ name: key, value: val });
            }
        }

        if (targetTrackUids.length === 0) {
            for (const { name, value } of pairs) {
                if (!name.startsWith("_STATISTICS")) {
                    result.tags.push({ scope: "General", key: name, value });
                }
            }
            continue;
        }

        for (const uid of targetTrackUids) {
            const found = trackUidToObj.get(uid);
            if (!found) continue;
            for (const { name, value } of pairs) {
                const upper = name.toUpperCase();
                if (upper === "BPS" || upper.startsWith("BPS-")) {
                    const bps = Number(value);
                    if (bps > 0 && found.kind !== "subtitle" && !found.track.bitrate) found.track.bitrate = bps;
                } else if (upper === "NUMBER_OF_BYTES" || upper.startsWith("NUMBER_OF_BYTES-")) {
                    const n = Number(value);
                    if (n > 0 && found.kind !== "subtitle" && !found.track.streamBytes) found.track.streamBytes = n;
                } else if (upper === "NUMBER_OF_FRAMES" || upper.startsWith("NUMBER_OF_FRAMES-")) {
                    const n = Number(value);
                    if (n > 0 && found.kind !== "audio" && !found.track.frameCount) found.track.frameCount = n;
                } else if (upper === "DURATION" || upper.startsWith("DURATION-")) {
                    const sec = parseMkvDurationString(value);
                    if (sec && found.kind !== "subtitle" && !found.track.duration) found.track.duration = sec;
                } else if (upper === "ENCODER" && found.kind !== "subtitle" && !found.track.encoder) {
                    found.track.encoder = value;
                } else if (!upper.startsWith("_STATISTICS")) {
                    const scope = found.kind === "video" ? "Video" : found.kind === "audio" ? "Audio" : "Subtitle";
                    result.tags.push({ scope, key: name, value });
                }
            }
        }
    }
}

function parseMkvDurationString(text: string): number | undefined {
    const m = /^(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(text.trim());
    if (!m) return undefined;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function parseAttachments(bytes: Uint8Array, result: ParsedEbml, includeCover: boolean): void {
    for (const file of iterChildren(bytes, 0, bytes.length)) {
        if (file.id !== 0x61a7) continue; // AttachedFile
        let name = "";
        let mimeType: string | undefined;
        let description: string | undefined;
        let dataStart = 0;
        let dataEnd = 0;

        for (const f of iterChildren(bytes, file.dataStart, file.dataEnd)) {
            if (f.id === 0x466e) name = decodeUtf8(bytes.subarray(f.dataStart, f.dataEnd));
            else if (f.id === 0x4660) mimeType = decodeAscii(bytes.subarray(f.dataStart, f.dataEnd));
            else if (f.id === 0x467e) description = decodeUtf8(bytes.subarray(f.dataStart, f.dataEnd));
            else if (f.id === 0x465c) {
                dataStart = f.dataStart;
                dataEnd = f.dataEnd;
            }
        }
        const size = Math.max(0, dataEnd - dataStart);
        if (name || size > 0) {
            result.attachments.push({ name: name || "attachment", mimeType, size, description });
        }
        if (
            includeCover &&
            !result.cover &&
            size > 0 &&
            size <= 2 * 1024 * 1024 &&
            mimeType &&
            /^image\/(jpeg|png|webp)$/i.test(mimeType) &&
            /cover|poster|thumb|folder/i.test(name)
        ) {
            result.cover = { mimeType, bytes: bytes.slice(dataStart, dataEnd), description: name };
        }
    }
}
