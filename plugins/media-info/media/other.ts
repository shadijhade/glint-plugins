// Parsers for ASF/WMV/WMA, FLV/F4V, and MPEG-TS/M2TS containers.

import { formatAspectRatio, layoutFromChannels, parseAudioSpecificConfig, parseAvcC } from "./codecs.ts";
import { normalizeLanguage } from "./languages.ts";
import { decodeAscii, decodeUtf16, decodeUtf8, type FileSource, SliceReader, toHex } from "./reader.ts";
import { parseWaveFormatEx } from "./riff.ts";
import type { AudioTrack, ContainerInfo, SubtitleTrack, TagEntry, VideoTrack } from "./types.ts";

export interface ParsedOther {
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    subtitles: SubtitleTrack[];
    tags: TagEntry[];
}

// ----------------------------------------------------------------------------------------------------- ASF / WMV / WMA

const GUID_ASF_HEADER = "3026b2758e66cf11a6d900aa0062ce6c";
const GUID_FILE_PROPS = "a1dcab8c47a9cf118ee400c00c205365";
const GUID_STREAM_PROPS = "9107dcb7b7a9cf118ee600c00c205365";
const GUID_CONTENT_DESC = "3326b2758e66cf11a6d900aa0062ce6c";
const GUID_EXT_CONTENT_DESC = "40a4d0d207e3d21197f000a0c95ea850";
const GUID_VIDEO_MEDIA = "c0ef19bc4d5bcf11a8fd00805f5c442b";
const GUID_AUDIO_MEDIA = "409e69f84d5bcf11a8fd00805f5c442b";

const ASF_VIDEO_FOURCC: Record<string, string> = {
    WMV1: "WMV7",
    WMV2: "WMV8",
    WMV3: "WMV9",
    WVC1: "VC-1",
    MP43: "MPEG-4 v3",
    H264: "H.264 / AVC",
};

/** Parses ASF / WMV / WMA GUID header objects. */
export async function parseAsf(source: FileSource): Promise<ParsedOther> {
    const container: ContainerInfo = { format: "ASF", profile: "Windows Media" };
    const result: ParsedOther = { container, video: [], audio: [], subtitles: [], tags: [] };

    const top = await source.read(0, 30);
    if (top.length < 30 || toHex(top.subarray(0, 16)) !== GUID_ASF_HEADER) return result;
    const headerSize = new SliceReader(top, 16).u64le();
    const buf = await source.read(0, Math.min(headerSize, 2 * 1024 * 1024));

    let pos = 30;
    while (pos + 24 <= buf.length) {
        const guid = toHex(buf.subarray(pos, pos + 16));
        const objSize = new SliceReader(buf, pos + 16).u64le();
        if (objSize < 24 || pos + objSize > buf.length) break;
        const body = buf.subarray(pos + 24, pos + objSize);

        if (guid === GUID_FILE_PROPS && body.length >= 80) {
            const r = new SliceReader(body);
            r.skip(40); // fileId, fileSize, creationDate, dataPackets
            const playDuration100ns = r.u64le();
            r.skip(8); // sendDuration
            const prerollMs = r.u64le();
            r.skip(12); // flags, min/max packet
            const maxBitrate = r.u32le();
            const durSec = playDuration100ns / 10_000_000 - prerollMs / 1000;
            if (durSec > 0) container.duration = durSec;
            if (maxBitrate > 0) container.bitrate = maxBitrate;
        } else if (guid === GUID_STREAM_PROPS && body.length >= 54) {
            const streamType = toHex(body.subarray(0, 16));
            const typeSpecificLen = new SliceReader(body, 40).u32le();
            const typeData = body.subarray(54, Math.min(body.length, 54 + typeSpecificLen));
            if (streamType === GUID_VIDEO_MEDIA && typeData.length >= 51) {
                const vr = new SliceReader(typeData);
                const width = vr.u32le();
                const height = vr.u32le();
                vr.skip(19); // flags + formatDataSize + biSize + biWidth + biHeight + planes + bitCount
                const comp = vr.fourcc().toUpperCase().trim();
                result.video.push({
                    index: result.video.length + 1,
                    codec: ASF_VIDEO_FOURCC[comp] ?? (comp || "Windows Media Video"),
                    codecId: comp || undefined,
                    width,
                    height,
                    displayWidth: width,
                    displayHeight: height,
                    dar: formatAspectRatio(width, height),
                    flags: { default: result.video.length === 0 },
                });
            } else if (streamType === GUID_AUDIO_MEDIA && typeData.length >= 16) {
                result.audio.push(parseWaveFormatEx(typeData, result.audio.length + 1));
            }
        } else if (guid === GUID_CONTENT_DESC && body.length >= 10) {
            const r = new SliceReader(body);
            const lens = [r.u16le(), r.u16le(), r.u16le(), r.u16le(), r.u16le()];
            const names = ["Title", "Artist", "Copyright", "Description", "Rating"];
            for (let i = 0; i < 5; i += 1) {
                const val = decodeUtf16(r.slice(lens[i]), true);
                if (val) result.tags.push({ scope: "General", key: names[i], value: val });
            }
        } else if (guid === GUID_EXT_CONTENT_DESC && body.length >= 2) {
            const r = new SliceReader(body);
            const count = Math.min(r.u16le(), 128);
            for (let i = 0; i < count && r.has(4); i += 1) {
                const nameLen = r.u16le();
                const name = decodeUtf16(r.slice(nameLen), true);
                const valType = r.u16le();
                const valLen = r.u16le();
                const rawVal = r.slice(valLen);
                if (valType === 0 && name) {
                    const value = decodeUtf16(rawVal, true);
                    if (value) result.tags.push({ scope: "General", key: name.replace(/^WM\//, ""), value });
                }
            }
        }
        pos += objSize;
    }

    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }
    return result;
}

// --------------------------------------------------------------------------------------------------------------- FLV

const FLV_VIDEO_CODECS: Record<number, string> = {
    2: "Sorenson H.263",
    3: "Screen Video",
    4: "VP6",
    5: "VP6 Alpha",
    7: "H.264 / AVC",
    12: "H.265 / HEVC",
};

const FLV_AUDIO_CODECS: Record<number, string> = {
    0: "PCM",
    1: "ADPCM",
    2: "MP3",
    3: "PCM (Little-Endian)",
    6: "Nellymoser",
    10: "AAC",
    11: "Speex",
};

const FLV_AUDIO_RATES = [5512, 11025, 22050, 44100];

/** Parses Flash Video (FLV) header, AMF0 `onMetaData`, and first video/audio sequence headers. */
export async function parseFlv(source: FileSource): Promise<ParsedOther> {
    const container: ContainerInfo = { format: "FLV", profile: "Flash Video" };
    const result: ParsedOther = { container, video: [], audio: [], subtitles: [], tags: [] };

    const buf = await source.read(0, Math.min(source.size, 128 * 1024));
    if (buf.length < 13 || decodeAscii(buf.subarray(0, 3)) !== "FLV") return result;

    const headerLen = new SliceReader(buf, 5).u32be();
    let pos = headerLen + 4; // skip PreviousTagSize0
    let meta: Record<string, unknown> = {};
    let videoTrack: VideoTrack | undefined;
    let audioTrack: AudioTrack | undefined;

    for (let tagIdx = 0; tagIdx < 20 && pos + 11 <= buf.length; tagIdx += 1) {
        const tagType = buf[pos];
        const dataSize = (buf[pos + 1] << 16) | (buf[pos + 2] << 8) | buf[pos + 3];
        const dataStart = pos + 11;
        const dataEnd = Math.min(buf.length, dataStart + dataSize);
        const payload = buf.subarray(dataStart, dataEnd);

        if (tagType === 18 && Object.keys(meta).length === 0) {
            meta = parseAmf0Metadata(payload);
        } else if (tagType === 9 && !videoTrack && payload.length >= 2) {
            const codecId = payload[0] & 0x0f;
            videoTrack = {
                index: 1,
                codec: FLV_VIDEO_CODECS[codecId] ?? `Codec ${codecId}`,
                codecId: String(codecId),
                width: 0,
                height: 0,
                flags: { default: true },
            };
            if (codecId === 7 && payload.length > 5 && payload[1] === 0) {
                Object.assign(videoTrack, parseAvcC(payload.subarray(5)));
            }
        } else if (tagType === 8 && !audioTrack && payload.length >= 2) {
            const soundFmt = (payload[0] >> 4) & 0x0f;
            const rateIdx = (payload[0] >> 2) & 0x03;
            const sizeBit = (payload[0] >> 1) & 1;
            const stereo = (payload[0] & 1) === 1;
            const channels = stereo ? 2 : 1;
            audioTrack = {
                index: 1,
                codec: FLV_AUDIO_CODECS[soundFmt] ?? `Audio ${soundFmt}`,
                channels,
                channelLayout: layoutFromChannels(channels),
                sampleRate: FLV_AUDIO_RATES[rateIdx],
                bitDepth: soundFmt === 0 || soundFmt === 3 ? (sizeBit ? 16 : 8) : undefined,
                flags: { default: true },
            };
            if (soundFmt === 10 && payload.length > 2 && payload[1] === 0) {
                const cfg = parseAudioSpecificConfig(payload.subarray(2));
                Object.assign(audioTrack, cfg);
            }
        }
        pos = dataStart + dataSize + 4;
    }

    const num = (key: string) => (typeof meta[key] === "number" && Number.isFinite(meta[key]) ? meta[key] : undefined);
    const str = (key: string) => (typeof meta[key] === "string" ? meta[key].trim() : undefined);

    const dur = num("duration");
    if (dur && dur > 0) container.duration = dur;
    const encoder = str("encoder") ?? str("metadatacreator");
    if (encoder) container.writingApp = encoder;

    const w = num("width");
    const h = num("height");
    if (videoTrack || (w && h)) {
        const v: VideoTrack = videoTrack ?? {
            index: 1,
            codec: FLV_VIDEO_CODECS[num("videocodecid") ?? -1] ?? "Video",
            width: 0,
            height: 0,
            flags: { default: true },
        };
        if (w && !v.width) v.width = Math.round(w);
        if (h && !v.height) v.height = Math.round(h);
        v.displayWidth = v.width;
        v.displayHeight = v.height;
        v.dar = formatAspectRatio(v.width, v.height);
        v.fps = num("framerate") ?? v.fps;
        const vbr = num("videodatarate");
        if (vbr && vbr > 0) v.bitrate = Math.round(vbr * 1000);
        v.duration = container.duration;
        result.video.push(v);
    }

    const abr = num("audiodatarate");
    if (audioTrack || abr || num("audiosamplerate")) {
        const a: AudioTrack = audioTrack ?? {
            index: 1,
            codec: FLV_AUDIO_CODECS[num("audiocodecid") ?? -1] ?? "Audio",
            flags: { default: true },
        };
        if (abr && abr > 0) a.bitrate = Math.round(abr * 1000);
        a.sampleRate ??= num("audiosamplerate");
        a.duration = container.duration;
        result.audio.push(a);
    }

    if (container.duration && container.duration > 0) {
        container.bitrate = Math.round((source.size * 8) / container.duration);
    }
    return result;
}

function parseAmf0Metadata(bytes: Uint8Array): Record<string, unknown> {
    const r = new SliceReader(bytes);
    const readStr = (): string => {
        const len = r.u16be();
        return r.utf8(len);
    };
    const readVal = (depth = 0): unknown => {
        if (!r.has(1) || depth > 4) return undefined;
        const type = r.u8();
        if (type === 0) return r.f64be();
        if (type === 1) return r.u8() !== 0;
        if (type === 2) return readStr();
        if (type === 3 || type === 8) {
            if (type === 8) r.skip(4); // ECMA array length
            const obj: Record<string, unknown> = {};
            for (let i = 0; i < 128 && r.has(3); i += 1) {
                const key = readStr();
                if (key === "" && r.has(1) && bytes[r.offset] === 9) {
                    r.skip(1);
                    break;
                }
                obj[key] = readVal(depth + 1);
            }
            return obj;
        }
        if (type === 10) {
            const len = Math.min(r.u32be(), 128);
            const arr = [];
            for (let i = 0; i < len; i += 1) arr.push(readVal(depth + 1));
            return arr;
        }
        return undefined;
    };
    const name = readVal();
    if (name !== "onMetaData") return {};
    const val = readVal();
    return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

// -------------------------------------------------------------------------------------------------- MPEG-TS / M2TS

const TS_STREAM_TYPES: Record<number, { kind: "video" | "audio" | "subtitle"; codec: string }> = {
    0x01: { kind: "video", codec: "MPEG-1" },
    0x02: { kind: "video", codec: "MPEG-2" },
    0x03: { kind: "audio", codec: "MP2" },
    0x04: { kind: "audio", codec: "MP3" },
    0x0f: { kind: "audio", codec: "AAC (ADTS)" },
    0x10: { kind: "video", codec: "MPEG-4 Visual" },
    0x11: { kind: "audio", codec: "AAC (LATM)" },
    0x1b: { kind: "video", codec: "H.264 / AVC" },
    0x24: { kind: "video", codec: "H.265 / HEVC" },
    0x80: { kind: "audio", codec: "LPCM (Blu-ray)" },
    0x81: { kind: "audio", codec: "AC-3" },
    0x82: { kind: "audio", codec: "DTS" },
    0x83: { kind: "audio", codec: "Dolby TrueHD" },
    0x84: { kind: "audio", codec: "E-AC-3" },
    0x85: { kind: "audio", codec: "DTS-HD" },
    0x86: { kind: "audio", codec: "DTS-HD MA" },
    0x87: { kind: "audio", codec: "E-AC-3" },
    0x90: { kind: "subtitle", codec: "PGS (Blu-ray)" },
    0xea: { kind: "video", codec: "VC-1" },
};

/** Parses MPEG-TS (188-byte) and BDAV M2TS (192-byte) PAT, PMT, stream descriptors, and PCR duration. */
export async function parseMpegTs(source: FileSource): Promise<ParsedOther> {
    const head = await source.read(0, Math.min(source.size, 256 * 1024));
    const sync = detectTsPacketSize(head);
    const container: ContainerInfo = {
        format: "MPEG-TS",
        profile: sync?.packetSize === 192 ? "BDAV (M2TS)" : "MPEG-TS",
    };
    const result: ParsedOther = { container, video: [], audio: [], subtitles: [], tags: [] };
    if (!sync) return result;

    const { packetSize, syncOffset } = sync;
    let pmtPid = -1;
    let pcrPid = -1;
    let firstPcr: number | undefined;
    let pmtParsed = false;

    for (let pos = syncOffset; pos + 188 <= head.length; pos += packetSize) {
        if (head[pos] !== 0x47) continue;
        const pusi = (head[pos + 1] & 0x40) !== 0;
        const pid = ((head[pos + 1] & 0x1f) << 8) | head[pos + 2];
        const afc = (head[pos + 3] >> 4) & 0x03;
        let payloadOff = pos + 4;

        if (afc === 2 || afc === 3) {
            const afLen = head[payloadOff];
            if (afLen >= 7 && (head[payloadOff + 1] & 0x10) !== 0) {
                const pcr = readPcr(head, payloadOff + 2);
                if (firstPcr === undefined && (pcrPid === -1 || pid === pcrPid)) firstPcr = pcr;
            }
            payloadOff += 1 + afLen;
        }
        if ((afc !== 1 && afc !== 3) || payloadOff >= pos + 188) continue;

        if (pid === 0 && pusi && pmtPid < 0) {
            const pointer = head[payloadOff];
            const sec = payloadOff + 1 + pointer;
            if (sec + 12 <= pos + 188 && head[sec] === 0x00) {
                const secLen = ((head[sec + 1] & 0x0f) << 8) | head[sec + 2];
                const end = Math.min(pos + 188, sec + 3 + secLen - 4);
                for (let p = sec + 8; p + 4 <= end; p += 4) {
                    const progNum = (head[p] << 8) | head[p + 1];
                    const pidVal = ((head[p + 2] & 0x1f) << 8) | head[p + 3];
                    if (progNum !== 0) {
                        pmtPid = pidVal;
                        break;
                    }
                }
            }
        } else if (pid === pmtPid && pusi && !pmtParsed) {
            const pointer = head[payloadOff];
            const sec = payloadOff + 1 + pointer;
            if (sec + 12 <= pos + 188 && head[sec] === 0x02) {
                const secLen = ((head[sec + 1] & 0x0f) << 8) | head[sec + 2];
                pcrPid = ((head[sec + 8] & 0x1f) << 8) | head[sec + 9];
                const progInfoLen = ((head[sec + 10] & 0x0f) << 8) | head[sec + 11];
                let cursor = sec + 12 + progInfoLen;
                const end = Math.min(pos + 188, sec + 3 + secLen - 4);
                while (cursor + 5 <= end) {
                    const streamType = head[cursor];
                    const elemPid = ((head[cursor + 1] & 0x1f) << 8) | head[cursor + 2];
                    const esInfoLen = ((head[cursor + 3] & 0x0f) << 8) | head[cursor + 4];
                    const descEnd = Math.min(end, cursor + 5 + esInfoLen);
                    const desc = parseTsDescriptors(head.subarray(cursor + 5, descEnd));
                    const mapped = TS_STREAM_TYPES[streamType] ?? desc.streamOverride;
                    if (mapped?.kind === "video") {
                        result.video.push({
                            index: result.video.length + 1,
                            id: elemPid,
                            codec: mapped.codec,
                            codecId: `0x${streamType.toString(16).toUpperCase().padStart(2, "0")}`,
                            width: 0,
                            height: 0,
                            language: desc.language,
                            flags: { default: result.video.length === 0 },
                        });
                    } else if (mapped?.kind === "audio") {
                        result.audio.push({
                            index: result.audio.length + 1,
                            id: elemPid,
                            codec: mapped.codec,
                            codecId: `0x${streamType.toString(16).toUpperCase().padStart(2, "0")}`,
                            bitrateMode: mapped.codec.includes("TrueHD") || mapped.codec.includes("LPCM") || mapped.codec.includes("MA")
                                ? "Lossless"
                                : undefined,
                            language: desc.language,
                            flags: { default: result.audio.length === 0 },
                        });
                    } else if (mapped?.kind === "subtitle") {
                        result.subtitles.push({
                            index: result.subtitles.length + 1,
                            id: elemPid,
                            format: mapped.codec,
                            codecId: `0x${streamType.toString(16).toUpperCase().padStart(2, "0")}`,
                            language: desc.language,
                            flags: {},
                        });
                    }
                    cursor = descEnd;
                }
                pmtParsed = true;
            }
        }
    }

    // Estimate duration from last PCR in the final 256 KB.
    if (firstPcr !== undefined && source.size > packetSize * 2) {
        const tailLen = Math.min(source.size, 256 * 1024);
        const tail = await source.read(source.size - tailLen, tailLen);
        let lastPcr: number | undefined;
        const tailSync = detectTsPacketSize(tail);
        if (tailSync) {
            for (let pos = tailSync.syncOffset; pos + 188 <= tail.length; pos += tailSync.packetSize) {
                if (tail[pos] !== 0x47) continue;
                const pid = ((tail[pos + 1] & 0x1f) << 8) | tail[pos + 2];
                const afc = (tail[pos + 3] >> 4) & 0x03;
                if ((afc === 2 || afc === 3) && tail[pos + 4] >= 7 && (tail[pos + 5] & 0x10) !== 0) {
                    if (pcrPid === -1 || pid === pcrPid) lastPcr = readPcr(tail, pos + 6);
                }
            }
        }
        if (lastPcr !== undefined && lastPcr > firstPcr) {
            container.duration = lastPcr - firstPcr;
            container.bitrate = Math.round((source.size * 8) / container.duration);
        }
    }
    return result;
}

export function detectTsPacketSize(bytes: Uint8Array): { packetSize: number; syncOffset: number } | null {
    for (const packetSize of [188, 192]) {
        const maxStart = Math.min(packetSize * 2, bytes.length - packetSize * 3);
        for (let i = 0; i <= maxStart; i += 1) {
            if (bytes[i] === 0x47 && bytes[i + packetSize] === 0x47 && bytes[i + packetSize * 2] === 0x47) {
                return { packetSize, syncOffset: i };
            }
        }
    }
    return null;
}

function readPcr(bytes: Uint8Array, offset: number): number {
    const base =
        bytes[offset] * 33554432 +
        bytes[offset + 1] * 131072 +
        bytes[offset + 2] * 512 +
        bytes[offset + 3] * 2 +
        ((bytes[offset + 4] >> 7) & 1);
    return base / 90000;
}

function parseTsDescriptors(bytes: Uint8Array): {
    language?: string;
    streamOverride?: { kind: "video" | "audio" | "subtitle"; codec: string };
} {
    let language: string | undefined;
    let streamOverride: { kind: "video" | "audio" | "subtitle"; codec: string } | undefined;
    let pos = 0;
    while (pos + 2 <= bytes.length) {
        const tag = bytes[pos];
        const len = bytes[pos + 1];
        if (pos + 2 + len > bytes.length) break;
        const data = bytes.subarray(pos + 2, pos + 2 + len);
        if (tag === 0x0a && len >= 3) {
            language = normalizeLanguage(decodeAscii(data.subarray(0, 3)));
        } else if (tag === 0x59 && len >= 3) {
            language = normalizeLanguage(decodeAscii(data.subarray(0, 3)));
            streamOverride = { kind: "subtitle", codec: "DVB Subtitle" };
        } else if (tag === 0x6a) {
            streamOverride = { kind: "audio", codec: "AC-3" };
        } else if (tag === 0x7a) {
            streamOverride = { kind: "audio", codec: "E-AC-3" };
        } else if (tag === 0x05 && len >= 4) {
            const reg = decodeAscii(data.subarray(0, 4));
            if (reg === "AC-3") streamOverride = { kind: "audio", codec: "AC-3" };
            else if (reg === "EAC3") streamOverride = { kind: "audio", codec: "E-AC-3" };
            else if (reg === "HEVC") streamOverride = { kind: "video", codec: "H.265 / HEVC" };
            else if (reg === "Opus") streamOverride = { kind: "audio", codec: "Opus" };
        }
        pos += 2 + len;
    }
    return { language, streamOverride };
}
