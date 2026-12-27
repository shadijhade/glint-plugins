// Audio container & elementary stream parsers: MP3, FLAC, Ogg (Opus/Vorbis/Theora/FLAC), raw ADTS AAC, and Apple CAF.

import { formatAspectRatio, layoutFromChannels, parseOpusHead, parseVorbisIdent } from "./codecs.ts";
import {
    BitReader,
    decodeAscii,
    decodeLatin1,
    decodeUtf16,
    decodeUtf8,
    type FileSource,
    SliceReader,
    toHex,
} from "./reader.ts";
import type { AudioTrack, ChapterInfo, ContainerInfo, CoverArt, TagEntry, VideoTrack } from "./types.ts";

export interface ParsedAudio {
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    chapters: ChapterInfo[];
    tags: TagEntry[];
    cover?: CoverArt;
}

// --------------------------------------------------------------------------------------------------------------- MP3

const MPEG_RATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG_RATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG_RATES_V1_L2 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0];
const MPEG_RATES_V1_L1 = [0, 32, 64, 96, 128, 160, 192, 224, 256, 320, 352, 384, 416, 448, 0, 0];

const MPEG_SAMPLE_RATES: Record<number, number[]> = {
    3: [44100, 48000, 32000], // MPEG 1
    2: [22050, 24000, 16000], // MPEG 2
    0: [11025, 12000, 8000], // MPEG 2.5
};

const MPEG_MODES = ["Stereo", "Joint Stereo", "Dual Channel", "Mono"];

const ID3_FRAMES: Record<string, string> = {
    TIT2: "Title",
    TPE1: "Artist",
    TPE2: "Album Artist",
    TALB: "Album",
    TRCK: "Track",
    TPOS: "Disc",
    TYER: "Year",
    TDRC: "Date",
    TCON: "Genre",
    TSSE: "Encoder",
    TCOM: "Composer",
    TCOP: "Copyright",
    TBPM: "BPM",
    TT2: "Title",
    TP1: "Artist",
    TAL: "Album",
    TYE: "Year",
};

/** Parses MP3 (ID3v2, ID3v1, MPEG frame header, Xing/Info/VBRI VBR header, and LAME encoder tag). */
export async function parseMp3(source: FileSource, includeCover: boolean): Promise<ParsedAudio> {
    const container: ContainerInfo = { format: "MP3" };
    const result: ParsedAudio = { container, video: [], audio: [], chapters: [], tags: [] };

    const head = await source.read(0, Math.min(source.size, 10));
    let audioStart = 0;

    // 1. ID3v2 header.
    if (head.length >= 10 && decodeAscii(head.subarray(0, 3)) === "ID3") {
        const verMajor = head[3];
        const tagSize = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f);
        audioStart = 10 + tagSize;
        if ((head[5] & 0x10) !== 0) audioStart += 10; // footer flag
        const id3Bytes = await source.read(0, Math.min(audioStart, 2 * 1024 * 1024));
        parseId3v2(id3Bytes, verMajor, result, includeCover);
    }

    // 2. Scan for first valid MPEG audio frame header.
    const probe = await source.read(audioStart, Math.min(source.size - audioStart, 64 * 1024));
    const frame = findMpegFrame(probe);

    if (frame) {
        const samplesPerFrame =
            frame.layer === 1 ? 384 : frame.layer === 2 ? 1152 : frame.version === 3 ? 1152 : 576;
        const audioBytes = Math.max(0, source.size - audioStart);
        let duration: number | undefined;
        let bitrate = frame.bitrateKbps * 1000;
        let bitrateMode: "CBR" | "VBR" = "CBR";
        let encoder: string | undefined;

        // Check Xing / Info / VBRI header inside first frame payload.
        const sideInfoSize = frame.version === 3 ? (frame.mode === 3 ? 17 : 32) : frame.mode === 3 ? 9 : 17;
        const xingPos = frame.offset + 4 + sideInfoSize;
        if (xingPos + 16 <= probe.length) {
            const tag = decodeAscii(probe.subarray(xingPos, xingPos + 4));
            if (tag === "Xing" || tag === "Info") {
                bitrateMode = tag === "Xing" ? "VBR" : "CBR";
                const xr = new SliceReader(probe, xingPos + 4);
                const flags = xr.u32be();
                const framesCount = (flags & 1) !== 0 ? xr.u32be() : 0;
                const bytesCount = (flags & 2) !== 0 ? xr.u32be() : audioBytes;
                if ((flags & 4) !== 0) xr.skip(100); // TOC
                if ((flags & 8) !== 0) xr.skip(4); // quality
                if (xr.has(9)) {
                    const lame = decodeAscii(probe.subarray(xr.offset, xr.offset + 9))
                        .trim()
                        .replace(/\.+$/, "");
                    if (/^(LAME|Lavf|Lavc|GOGO|FHG)/i.test(lame)) encoder = lame;
                }
                if (framesCount > 0) {
                    duration = (framesCount * samplesPerFrame) / frame.sampleRate;
                    if (duration > 0) bitrate = Math.round((bytesCount * 8) / duration);
                }
            }
        }
        const vbriPos = frame.offset + 36;
        if (!duration && vbriPos + 26 <= probe.length && decodeAscii(probe.subarray(vbriPos, vbriPos + 4)) === "VBRI") {
            bitrateMode = "VBR";
            const vr = new SliceReader(probe, vbriPos + 10);
            const bytesCount = vr.u32be();
            const framesCount = vr.u32be();
            if (framesCount > 0) {
                duration = (framesCount * samplesPerFrame) / frame.sampleRate;
                if (duration > 0) bitrate = Math.round(((bytesCount || audioBytes) * 8) / duration);
            }
        }

        if (!duration && bitrate > 0 && audioBytes > 0) {
            duration = (audioBytes * 8) / bitrate;
        }

        const versionLabel = frame.version === 3 ? "MPEG-1" : frame.version === 2 ? "MPEG-2" : "MPEG-2.5";
        const layerLabel = frame.layer === 3 ? "Layer 3" : frame.layer === 2 ? "Layer 2" : "Layer 1";
        container.profile = `${versionLabel} ${layerLabel}`;
        container.duration = duration;
        container.bitrate = bitrate;
        if (encoder) container.writingApp = encoder;

        const channels = frame.mode === 3 ? 1 : 2;
        result.audio.push({
            index: 1,
            codec: frame.layer === 3 ? "MP3" : frame.layer === 2 ? "MP2" : "MP1",
            profile: `${versionLabel} ${layerLabel}`,
            channels,
            channelLayout: MPEG_MODES[frame.mode],
            sampleRate: frame.sampleRate,
            bitrate,
            bitrateMode,
            duration,
            encoder,
            flags: { default: true },
        });
    }

    // 3. Fallback ID3v1 at end of file if no title/artist from ID3v2.
    if (result.tags.length === 0 && source.size >= 128) {
        const tail = await source.read(source.size - 128, 128);
        if (tail.length === 128 && decodeAscii(tail.subarray(0, 3)) === "TAG") {
            const title = decodeLatin1(tail.subarray(3, 33));
            const artist = decodeLatin1(tail.subarray(33, 63));
            const album = decodeLatin1(tail.subarray(63, 93));
            const year = decodeLatin1(tail.subarray(93, 97));
            if (title) result.tags.push({ scope: "General", key: "Title", value: title });
            if (artist) result.tags.push({ scope: "General", key: "Artist", value: artist });
            if (album) result.tags.push({ scope: "General", key: "Album", value: album });
            if (year) result.tags.push({ scope: "General", key: "Year", value: year });
        }
    }

    applyAudioTags(result);
    return result;
}

function findMpegFrame(bytes: Uint8Array) {
    for (let i = 0; i + 4 <= bytes.length; i += 1) {
        if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;
        const version = (bytes[i + 1] >> 3) & 0x03;
        const layerBits = (bytes[i + 1] >> 1) & 0x03;
        const brIdx = (bytes[i + 2] >> 4) & 0x0f;
        const srIdx = (bytes[i + 2] >> 2) & 0x03;
        const mode = (bytes[i + 3] >> 6) & 0x03;
        if (version === 1 || layerBits === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
        const layer = 4 - layerBits; // 1, 2, or 3
        const sampleRate = MPEG_SAMPLE_RATES[version]?.[srIdx];
        if (!sampleRate) continue;
        const table =
            layer === 1
                ? MPEG_RATES_V1_L1
                : layer === 2
                  ? MPEG_RATES_V1_L2
                  : version === 3
                    ? MPEG_RATES_V1_L3
                    : MPEG_RATES_V2_L3;
        const bitrateKbps = table[brIdx];
        if (!bitrateKbps) continue;
        return { offset: i, version, layer, bitrateKbps, sampleRate, mode };
    }
    return null;
}

function parseId3v2(bytes: Uint8Array, verMajor: number, result: ParsedAudio, includeCover: boolean): void {
    if (bytes.length < 10) return;
    let pos = 10;
    const isV22 = verMajor === 2;
    const hdrSize = isV22 ? 6 : 10;

    while (pos + hdrSize <= bytes.length) {
        if (bytes[pos] === 0) break;
        const id = decodeAscii(bytes.subarray(pos, pos + (isV22 ? 3 : 4)));
        if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
        const r = new SliceReader(bytes, pos + (isV22 ? 3 : 4));
        const size = isV22
            ? r.u24be()
            : verMajor === 4
              ? ((bytes[pos + 4] & 0x7f) << 21) |
                ((bytes[pos + 5] & 0x7f) << 14) |
                ((bytes[pos + 6] & 0x7f) << 7) |
                (bytes[pos + 7] & 0x7f)
              : r.u32be();
        if (size <= 0 || pos + hdrSize + size > bytes.length) break;
        const payload = bytes.subarray(pos + hdrSize, pos + hdrSize + size);

        if (ID3_FRAMES[id]) {
            const text = decodeId3Text(payload);
            if (text) result.tags.push({ scope: "General", key: ID3_FRAMES[id], value: text });
        } else if (id === "TXXX" && payload.length > 2) {
            const parts = decodeId3Text(payload, true).split("\0");
            if (parts[0] && parts[1]) result.tags.push({ scope: "General", key: parts[0], value: parts[1] });
        } else if ((id === "APIC" || id === "PIC") && includeCover && !result.cover && payload.length > 16) {
            const cover = parseId3Cover(payload, id === "PIC");
            if (cover) result.cover = cover;
        }
        pos += hdrSize + size;
    }
}

function decodeId3Text(payload: Uint8Array, keepNull = false): string {
    if (payload.length < 2) return "";
    const enc = payload[0];
    const data = payload.subarray(1);
    let text = "";
    if (enc === 0) text = decodeLatin1(data);
    else if (enc === 1) text = decodeUtf16(data, true);
    else if (enc === 2) text = decodeUtf16(data, false);
    else text = decodeUtf8(data);
    return keepNull ? text : text.replaceAll("\0", " / ").trim();
}

function parseId3Cover(payload: Uint8Array, isPic: boolean): CoverArt | undefined {
    const enc = payload[0];
    let pos = 1;
    let mime = "image/jpeg";
    if (isPic) {
        const fmt = decodeAscii(payload.subarray(1, 4)).toLowerCase();
        mime = fmt === "png" ? "image/png" : "image/jpeg";
        pos = 4;
    } else {
        const endMime = payload.indexOf(0, pos);
        if (endMime < 0) return undefined;
        mime = decodeLatin1(payload.subarray(pos, endMime)) || "image/jpeg";
        pos = endMime + 1;
    }
    pos += 1; // picture type
    if (enc === 1 || enc === 2) {
        while (pos + 1 < payload.length && !(payload[pos] === 0 && payload[pos + 1] === 0)) pos += 2;
        pos += 2;
    } else {
        const endDesc = payload.indexOf(0, pos);
        pos = endDesc >= 0 ? endDesc + 1 : payload.length;
    }
    if (pos >= payload.length || payload.length - pos > 2 * 1024 * 1024) return undefined;
    return { mimeType: mime, bytes: payload.slice(pos) };
}

// -------------------------------------------------------------------------------------------------------------- FLAC

/** Parses native FLAC (`fLaC`) metadata blocks: STREAMINFO, VORBIS_COMMENT, CUESHEET, and PICTURE. */
export async function parseFlac(source: FileSource, includeCover: boolean): Promise<ParsedAudio> {
    const container: ContainerInfo = { format: "FLAC" };
    const result: ParsedAudio = { container, video: [], audio: [], chapters: [], tags: [] };

    let pos = 4;
    let streamInfo:
        | { sampleRate: number; channels: number; bitDepth: number; totalSamples: number; md5: string }
        | undefined;
    let audioDataOffset = 4;

    for (let block = 0; block < 64 && pos + 4 <= source.size; block += 1) {
        const hdr = await source.read(pos, 4);
        if (hdr.length < 4) break;
        const isLast = (hdr[0] & 0x80) !== 0;
        const type = hdr[0] & 0x7f;
        const len = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];
        const dataStart = pos + 4;
        pos = dataStart + len;
        audioDataOffset = pos;

        if (type === 0 && len >= 34) {
            const buf = await source.read(dataStart, 34);
            if (buf.length >= 34) {
                const br = new BitReader(buf, 10);
                const sampleRate = br.read(20);
                const channels = br.read(3) + 1;
                const bitDepth = br.read(5) + 1;
                const totalSamples = br.read(4) * 4294967296 + br.read(32);
                const md5 = toHex(buf.subarray(18, 34));
                streamInfo = { sampleRate, channels, bitDepth, totalSamples, md5 };
                if (!/^0+$/.test(md5)) container.md5 = md5;
            }
        } else if (type === 4 && len > 0) {
            const buf = await source.read(dataStart, Math.min(len, 512 * 1024));
            parseVorbisComments(buf, result);
        } else if (type === 5 && len >= 396) {
            const buf = await source.read(dataStart, Math.min(len, 128 * 1024));
            parseFlacCuesheet(buf, streamInfo?.sampleRate ?? 44100, result.chapters);
        } else if (type === 6 && includeCover && !result.cover && len > 32 && len <= 2 * 1024 * 1024) {
            const buf = await source.read(dataStart, len);
            const cover = parseFlacPicture(buf);
            if (cover) result.cover = cover;
        }
        if (isLast) break;
    }

    if (streamInfo && streamInfo.sampleRate > 0) {
        const duration = streamInfo.totalSamples > 0 ? streamInfo.totalSamples / streamInfo.sampleRate : undefined;
        const audioBytes = Math.max(0, source.size - audioDataOffset);
        const bitrate = duration && duration > 0 ? Math.round((audioBytes * 8) / duration) : undefined;
        const uncompressedBps = streamInfo.sampleRate * streamInfo.channels * streamInfo.bitDepth;
        const compressionRatio = bitrate && uncompressedBps > 0 ? bitrate / uncompressedBps : undefined;
        container.duration = duration;
        container.bitrate = duration && duration > 0 ? Math.round((source.size * 8) / duration) : undefined;
        result.audio.push({
            index: 1,
            codec: "FLAC",
            channels: streamInfo.channels,
            channelLayout: layoutFromChannels(streamInfo.channels),
            sampleRate: streamInfo.sampleRate,
            bitDepth: streamInfo.bitDepth,
            bitrate,
            bitrateMode: "Lossless",
            compressionRatio,
            duration,
            sampleCount: streamInfo.totalSamples || undefined,
            streamBytes: audioBytes,
            flags: { default: true },
        });
    }

    applyAudioTags(result);
    return result;
}

function parseVorbisComments(bytes: Uint8Array, result: ParsedAudio): void {
    const r = new SliceReader(bytes);
    if (!r.has(8)) return;
    const vendorLen = r.u32le();
    const vendor = r.utf8(Math.min(vendorLen, r.remaining));
    if (vendor && !result.container.writingApp) result.container.writingApp = vendor;
    if (!r.has(4)) return;
    const count = Math.min(r.u32le(), 256);
    for (let i = 0; i < count && r.has(4); i += 1) {
        const len = r.u32le();
        if (len > r.remaining) break;
        const entry = r.utf8(len);
        const eq = entry.indexOf("=");
        if (eq <= 0) continue;
        const rawKey = entry.slice(0, eq).trim();
        const value = entry.slice(eq + 1).trim();
        if (!value || rawKey.toUpperCase() === "METADATA_BLOCK_PICTURE") continue;
        result.tags.push({ scope: "General", key: prettyVorbisKey(rawKey), value });
    }
}

function prettyVorbisKey(key: string): string {
    const map: Record<string, string> = {
        TITLE: "Title",
        ARTIST: "Artist",
        ALBUMARTIST: "Album Artist",
        ALBUM: "Album",
        DATE: "Date",
        YEAR: "Year",
        TRACKNUMBER: "Track",
        DISCNUMBER: "Disc",
        GENRE: "Genre",
        ENCODER: "Encoder",
        COMMENT: "Comment",
        COMPOSER: "Composer",
        COPYRIGHT: "Copyright",
        ISRC: "ISRC",
        REPLAYGAIN_TRACK_GAIN: "ReplayGain Track",
        REPLAYGAIN_ALBUM_GAIN: "ReplayGain Album",
        R128_TRACK_GAIN: "R128 Track Gain",
        R128_ALBUM_GAIN: "R128 Album Gain",
    };
    return map[key.toUpperCase()] ?? key;
}

function parseFlacCuesheet(bytes: Uint8Array, sampleRate: number, chapters: ChapterInfo[]): void {
    if (bytes.length < 396 || sampleRate <= 0) return;
    const r = new SliceReader(bytes, 395);
    const numTracks = Math.min(r.u8(), 99);
    for (let i = 0; i < numTracks && r.has(36); i += 1) {
        const trackOffset = r.u64be();
        const trackNum = r.u8();
        r.skip(26);
        const numIndices = r.u8();
        r.skip(numIndices * 12);
        if (trackNum !== 170 && trackNum !== 255) {
            chapters.push({ index: chapters.length + 1, start: trackOffset / sampleRate, title: `Track ${trackNum}` });
        }
    }
    for (let i = 0; i + 1 < chapters.length; i += 1) chapters[i].end = chapters[i + 1].start;
}

function parseFlacPicture(bytes: Uint8Array): CoverArt | undefined {
    const r = new SliceReader(bytes);
    if (!r.has(32)) return undefined;
    r.skip(4); // picture type
    const mimeLen = r.u32be();
    const mimeType = r.ascii(mimeLen) || "image/jpeg";
    const descLen = r.u32be();
    const description = r.utf8(descLen) || undefined;
    r.skip(16); // width, height, depth, colors
    const dataLen = r.u32be();
    if (dataLen <= 0 || dataLen > r.remaining || dataLen > 2 * 1024 * 1024) return undefined;
    return { mimeType, bytes: bytes.slice(r.offset, r.offset + dataLen), description };
}

// --------------------------------------------------------------------------------------------------------------- Ogg

/** Parses Ogg streams (Opus, Vorbis, Theora, FLAC) and seeks the tail page for exact duration. */
export async function parseOgg(source: FileSource): Promise<ParsedAudio> {
    const container: ContainerInfo = { format: "Ogg" };
    const result: ParsedAudio = { container, video: [], audio: [], chapters: [], tags: [] };

    const head = await source.read(0, Math.min(source.size, 64 * 1024));
    const serialRates = new Map<number, number>();
    let opusPreSkip = 0;

    let pos = 0;
    for (let page = 0; page < 16 && pos + 27 <= head.length; page += 1) {
        if (decodeAscii(head.subarray(pos, pos + 4)) !== "OggS") break;
        const serial = new SliceReader(head, pos + 14).u32le();
        const segCount = head[pos + 26];
        if (pos + 27 + segCount > head.length) break;
        let payloadLen = 0;
        for (let i = 0; i < segCount; i += 1) payloadLen += head[pos + 27 + i];
        const dataStart = pos + 27 + segCount;
        const dataEnd = Math.min(head.length, dataStart + payloadLen);
        const payload = head.subarray(dataStart, dataEnd);

        if (payload.length >= 19 && decodeAscii(payload.subarray(0, 8)) === "OpusHead") {
            container.profile = "Opus";
            const cfg = parseOpusHead(payload, false);
            opusPreSkip = new SliceReader(payload, 10).u16le();
            serialRates.set(serial, 48000);
            result.audio.push({
                index: result.audio.length + 1,
                codec: "Opus",
                profile: cfg.profile,
                channels: cfg.channels,
                channelLayout: cfg.channelLayout,
                sampleRate: 48000,
                flags: { default: true },
            });
        } else if (payload.length >= 8 && decodeAscii(payload.subarray(0, 8)) === "OpusTags") {
            parseVorbisComments(payload.subarray(8), result);
        } else if (payload.length >= 30 && payload[0] === 1 && decodeAscii(payload.subarray(1, 7)) === "vorbis") {
            container.profile = container.profile ?? "Vorbis";
            const cfg = parseVorbisIdent(payload);
            if (cfg.sampleRate) serialRates.set(serial, cfg.sampleRate);
            result.audio.push({
                index: result.audio.length + 1,
                codec: "Vorbis",
                channels: cfg.channels,
                channelLayout: cfg.channelLayout,
                sampleRate: cfg.sampleRate,
                bitrate: cfg.bitrate,
                bitrateMode: "VBR",
                flags: { default: true },
            });
        } else if (payload.length >= 7 && payload[0] === 3 && decodeAscii(payload.subarray(1, 7)) === "vorbis") {
            parseVorbisComments(payload.subarray(7), result);
        } else if (payload.length >= 42 && payload[0] === 0x80 && decodeAscii(payload.subarray(1, 7)) === "theora") {
            container.profile = "Theora";
            const tr = new SliceReader(payload, 10);
            tr.skip(4); // frame width/height in macroblocks
            const picW = tr.u24be();
            const picH = tr.u24be();
            tr.skip(2); // offsets
            const fpsNum = tr.u32be();
            const fpsDen = tr.u32be();
            const fps = fpsDen > 0 ? fpsNum / fpsDen : undefined;
            tr.skip(6); // aspect
            tr.skip(1); // colorspace
            const targetBitrate = tr.u24be();
            const pfByte = tr.u8();
            const pf = (pfByte >> 3) & 0x03;
            const chroma = pf === 0 ? "4:2:0" : pf === 2 ? "4:2:2" : pf === 3 ? "4:4:4" : undefined;
            result.video.push({
                index: result.video.length + 1,
                codec: "Theora",
                width: picW,
                height: picH,
                displayWidth: picW,
                displayHeight: picH,
                dar: formatAspectRatio(picW, picH),
                fps,
                chroma,
                bitDepth: 8,
                bitrate: targetBitrate || undefined,
                flags: { default: true },
            });
        } else if (payload.length >= 51 && payload[0] === 0x7f && decodeAscii(payload.subarray(1, 5)) === "FLAC") {
            container.profile = "FLAC in Ogg";
            const br = new BitReader(payload, 23);
            const rate = br.read(20);
            const ch = br.read(3) + 1;
            const bits = br.read(5) + 1;
            if (rate > 0) serialRates.set(serial, rate);
            result.audio.push({
                index: result.audio.length + 1,
                codec: "FLAC",
                channels: ch,
                channelLayout: layoutFromChannels(ch),
                sampleRate: rate || undefined,
                bitDepth: bits,
                bitrateMode: "Lossless",
                flags: { default: true },
            });
        }
        pos = dataEnd;
    }

    // Read the last 64 KB to find the final OggS page granule position for exact duration.
    if (serialRates.size > 0 && source.size > 27) {
        const tailLen = Math.min(source.size, 64 * 1024);
        const tail = await source.read(source.size - tailLen, tailLen);
        for (let i = tail.length - 27; i >= 0; i -= 1) {
            if (tail[i] !== 0x4f || tail[i + 1] !== 0x67 || tail[i + 2] !== 0x67 || tail[i + 3] !== 0x53) continue;
            const sr = new SliceReader(tail, i + 6);
            const granule = sr.u64le();
            const serial = sr.u32le();
            const rate = serialRates.get(serial);
            if (rate && granule > 0 && granule < 2 ** 52) {
                const samples = Math.max(0, granule - opusPreSkip);
                container.duration = samples / rate;
                break;
            }
        }
    }

    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
        if (result.audio[0]) {
            result.audio[0].duration = container.duration;
            result.audio[0].bitrate ??= container.bitrate;
        }
    }
    applyAudioTags(result);
    return result;
}

// ---------------------------------------------------------------------------------------------------------- ADTS AAC

const ADTS_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const ADTS_PROFILES = ["Main", "LC", "SSR", "LTP"];

/** Parses raw ADTS AAC elementary stream. */
export async function parseAdtsAac(source: FileSource): Promise<ParsedAudio> {
    const container: ContainerInfo = { format: "AAC", profile: "ADTS" };
    const result: ParsedAudio = { container, video: [], audio: [], chapters: [], tags: [] };
    const probe = await source.read(0, Math.min(source.size, 64 * 1024));
    if (probe.length < 7) return result;

    let pos = 0;
    if (decodeAscii(probe.subarray(0, 3)) === "ID3" && probe.length >= 10) {
        const tagSize = ((probe[6] & 0x7f) << 21) | ((probe[7] & 0x7f) << 14) | ((probe[8] & 0x7f) << 7) | (probe[9] & 0x7f);
        pos = Math.min(probe.length, 10 + tagSize);
    }

    if (pos + 7 > probe.length || probe[pos] !== 0xff || (probe[pos + 1] & 0xf0) !== 0xf0) return result;
    const profileIdx = (probe[pos + 2] >> 6) & 0x03;
    const rateIdx = (probe[pos + 2] >> 2) & 0x0f;
    const chCfg = ((probe[pos + 2] & 1) << 2) | ((probe[pos + 3] >> 6) & 0x03);
    const sampleRate = ADTS_RATES[rateIdx];
    const channels = chCfg === 7 ? 8 : chCfg || undefined;

    // Sample frames in the probe buffer to estimate average bitrate & duration.
    let frames = 0;
    let totalBytes = 0;
    let cursor = pos;
    while (cursor + 7 <= probe.length && frames < 100) {
        if (probe[cursor] !== 0xff || (probe[cursor + 1] & 0xf0) !== 0xf0) break;
        const frameLen = ((probe[cursor + 3] & 0x03) << 11) | (probe[cursor + 4] << 3) | ((probe[cursor + 5] >> 5) & 0x07);
        if (frameLen < 7) break;
        totalBytes += frameLen;
        frames += 1;
        cursor += frameLen;
    }

    let bitrate: number | undefined;
    let duration: number | undefined;
    if (frames > 0 && sampleRate) {
        const sampledSec = (frames * 1024) / sampleRate;
        bitrate = Math.round((totalBytes * 8) / sampledSec);
        duration = bitrate > 0 ? ((source.size - pos) * 8) / bitrate : undefined;
    }

    container.duration = duration;
    container.bitrate = bitrate;
    result.audio.push({
        index: 1,
        codec: "AAC",
        profile: ADTS_PROFILES[profileIdx],
        channels,
        channelLayout: layoutFromChannels(channels),
        sampleRate,
        bitrate,
        duration,
        flags: { default: true },
    });
    return result;
}

// --------------------------------------------------------------------------------------------------------- Apple CAF

/** Parses Apple Core Audio Format (`caff`). */
export async function parseCaf(source: FileSource): Promise<ParsedAudio> {
    const container: ContainerInfo = { format: "CAF", profile: "Core Audio Format" };
    const result: ParsedAudio = { container, video: [], audio: [], chapters: [], tags: [] };

    let pos = 8; // "caff" + version(2) + flags(2)
    let dataSize = 0;
    let totalPackets = 0;
    let framesPerPacket = 0;

    for (let step = 0; step < 64 && pos + 12 <= source.size; step += 1) {
        const hdr = await source.read(pos, 12);
        if (hdr.length < 12) break;
        const r = new SliceReader(hdr);
        const type = r.fourcc();
        const size = r.u64be();
        const chunkStart = pos + 12;

        if (type === "desc" && size >= 32) {
            const buf = await source.read(chunkStart, 32);
            const dr = new SliceReader(buf);
            const sampleRate = Math.round(dr.f64be());
            const formatId = dr.fourcc();
            dr.skip(4); // flags
            const bytesPerPacket = dr.u32be();
            framesPerPacket = dr.u32be();
            const channels = dr.u32be();
            const bitsPerChannel = dr.u32be();
            const codec =
                formatId === "lpcm"
                    ? "PCM"
                    : formatId === "aac "
                      ? "AAC"
                      : formatId === "alac"
                        ? "ALAC"
                        : formatId === "opus"
                          ? "Opus"
                          : formatId === "flac"
                            ? "FLAC"
                            : formatId.trim();
            const bitrate =
                bytesPerPacket > 0 && framesPerPacket > 0 && sampleRate > 0
                    ? Math.round((bytesPerPacket * 8 * sampleRate) / framesPerPacket)
                    : undefined;
            result.audio.push({
                index: 1,
                codec,
                codecId: formatId.trim(),
                channels: channels || undefined,
                channelLayout: layoutFromChannels(channels || undefined),
                sampleRate: sampleRate || undefined,
                bitDepth: bitsPerChannel || undefined,
                bitrate,
                bitrateMode: codec === "PCM" || codec === "ALAC" || codec === "FLAC" ? "Lossless" : undefined,
                flags: { default: true },
            });
        } else if (type === "pakt" && size >= 24) {
            const buf = await source.read(chunkStart, 24);
            const pr = new SliceReader(buf);
            pr.skip(8); // numPackets
            totalPackets = pr.u64be(); // numValidFrames
        } else if (type === "data") {
            dataSize = size > 0 && size < source.size ? Math.max(0, size - 4) : Math.max(0, source.size - chunkStart - 4);
            if (size >= source.size || size === 0xffffffffffffffff) break;
        } else if (type === "info" && size > 4) {
            const buf = await source.read(chunkStart, Math.min(size, 64 * 1024));
            const ir = new SliceReader(buf);
            const count = Math.min(ir.u32be(), 128);
            const rest = decodeUtf8(buf.subarray(4)).split("\0");
            for (let i = 0; i < count && i * 2 + 1 < rest.length; i += 1) {
                if (rest[i * 2] && rest[i * 2 + 1]) {
                    result.tags.push({ scope: "General", key: rest[i * 2], value: rest[i * 2 + 1] });
                }
            }
        }
        if (size <= 0 || chunkStart + size <= pos) break;
        pos = chunkStart + size;
    }

    const audio = result.audio[0];
    if (audio) {
        if (totalPackets > 0 && audio.sampleRate) {
            audio.duration = totalPackets / audio.sampleRate;
            container.duration = audio.duration;
        } else if (dataSize > 0 && audio.bitrate) {
            audio.duration = (dataSize * 8) / audio.bitrate;
            container.duration = audio.duration;
        }
        if (container.duration && container.duration > 0) {
            container.bitrate = Math.round((source.size * 8) / container.duration);
            audio.bitrate ??= container.bitrate;
        }
    }
    return result;
}

function applyAudioTags(result: ParsedAudio): void {
    const audio = result.audio[0];
    for (const tag of result.tags) {
        if (tag.key === "Title" && !result.container.title) result.container.title = tag.value;
        if (tag.key === "Encoder" && !result.container.writingApp) result.container.writingApp = tag.value;
        if (audio) {
            if (tag.key === "ReplayGain Track" || tag.key === "R128 Track Gain") {
                audio.replayGainTrack = tag.value;
            } else if (tag.key === "ReplayGain Album" || tag.key === "R128 Album Gain") {
                audio.replayGainAlbum = tag.value;
            } else if (tag.key === "Encoder" && !audio.encoder) {
                audio.encoder = tag.value;
            }
        }
    }
}
