// Codec configuration and bitstream parsers (H.264, HEVC, AV1, VP9, Dolby Vision, AAC, AC-3/E-AC-3/Atmos, ALAC, Opus, Vorbis).

import { BitReader, SliceReader, stripEmulationPrevention } from "./reader.ts";
import type { DolbyVisionInfo } from "./types.ts";

export interface VideoCodecConfig {
    profile?: string;
    level?: string;
    tier?: string;
    bitDepth?: number;
    chroma?: string;
    scanType?: "Progressive" | "Interlaced";
    refFrames?: number;
    width?: number;
    height?: number;
    sar?: string;
    colorPrimaries?: string;
    transfer?: string;
    matrix?: string;
    colorRange?: "Limited" | "Full";
    hdr?: string;
}

export interface AudioCodecConfig {
    codec?: string;
    profile?: string;
    channels?: number;
    channelLayout?: string;
    sampleRate?: number;
    bitDepth?: number;
    bitrate?: number;
    spatial?: string;
}

// ISO/IEC 23091-4 / ITU-T H.273 color lookup tables.
const COLOR_PRIMARIES: Record<number, string> = {
    1: "BT.709",
    4: "BT.470M",
    5: "BT.601 PAL",
    6: "BT.601 NTSC",
    7: "SMPTE 240M",
    8: "Film",
    9: "BT.2020",
    10: "XYZ",
    11: "DCI-P3",
    12: "Display P3",
    22: "EBU 3213",
};

const COLOR_TRANSFER: Record<number, string> = {
    1: "BT.709",
    4: "BT.470M",
    5: "BT.470BG",
    6: "BT.601",
    7: "SMPTE 240M",
    8: "Linear",
    13: "sRGB",
    14: "BT.2020 10-bit",
    15: "BT.2020 12-bit",
    16: "PQ (SMPTE ST 2084)",
    18: "HLG (ARIB STD-B67)",
};

const COLOR_MATRIX: Record<number, string> = {
    0: "Identity (RGB)",
    1: "BT.709",
    4: "FCC",
    5: "BT.601 PAL",
    6: "BT.601 NTSC",
    7: "SMPTE 240M",
    8: "YCgCo",
    9: "BT.2020 NCL",
    10: "BT.2020 CL",
    12: "Chroma-derived NCL",
    14: "ICtCp",
};

export function colorPrimariesName(code?: number): string | undefined {
    return code !== undefined ? COLOR_PRIMARIES[code] : undefined;
}

export function colorTransferName(code?: number): string | undefined {
    return code !== undefined ? COLOR_TRANSFER[code] : undefined;
}

export function colorMatrixName(code?: number): string | undefined {
    return code !== undefined ? COLOR_MATRIX[code] : undefined;
}

/** Derives HDR label from H.273 transfer code or resolved transfer name. */
export function hdrFromTransfer(transferCode?: number, transferName?: string): string | undefined {
    if (transferCode === 16 || transferName?.startsWith("PQ")) return "HDR10";
    if (transferCode === 18 || transferName?.startsWith("HLG")) return "HLG";
    return undefined;
}

/** Standard human-readable channel layout string from a channel count. */
export function layoutFromChannels(channels?: number): string | undefined {
    switch (channels) {
        case 1:
            return "Mono (1.0)";
        case 2:
            return "Stereo (2.0)";
        case 3:
            return "2.1";
        case 4:
            return "4.0";
        case 5:
            return "5.0";
        case 6:
            return "5.1";
        case 7:
            return "6.1";
        case 8:
            return "7.1";
        default:
            return channels && channels > 0 ? `${channels} ch` : undefined;
    }
}

/** Formats an aspect ratio cleanly (e.g. "16:9", "4:3", "2.39:1"). */
export function formatAspectRatio(width: number, height: number): string | undefined {
    if (width <= 0 || height <= 0) return undefined;
    const ratio = width / height;
    const standard: [number, string][] = [
        [16 / 9, "16:9"],
        [9 / 16, "9:16"],
        [4 / 3, "4:3"],
        [3 / 4, "3:4"],
        [3 / 2, "3:2"],
        [1, "1:1"],
        [21 / 9, "21:9"],
        [16 / 10, "16:10"],
        [5 / 4, "5:4"],
        [1.85, "1.85:1"],
        [2.35, "2.35:1"],
        [2.39, "2.39:1"],
        [2.4, "2.40:1"],
        [2.0, "2:1"],
        [17 / 9, "1.89:1 (DCI)"],
    ];
    for (const [target, label] of standard) {
        if (Math.abs(ratio - target) / target < 0.012) return label;
    }
    return `${ratio.toFixed(2)}:1`;
}

const AVC_PROFILES: Record<number, string> = {
    44: "CAVLC 4:4:4",
    66: "Baseline",
    77: "Main",
    88: "Extended",
    100: "High",
    110: "High 10",
    122: "High 4:2:2",
    144: "High 4:4:4",
    244: "High 4:4:4 Predictive",
};

const AVC_SAR_TABLE: Record<number, string> = {
    1: "1:1",
    2: "12:11",
    3: "10:11",
    4: "16:11",
    5: "40:33",
    6: "24:11",
    7: "20:11",
    8: "32:11",
    9: "80:33",
    10: "18:11",
    11: "15:11",
    12: "64:33",
    13: "160:99",
    14: "4:3",
    15: "3:2",
    16: "2:1",
};

const CHROMA_NAMES: Record<number, string> = {
    0: "Monochrome",
    1: "4:2:0",
    2: "4:2:2",
    3: "4:4:4",
};

/** Parses H.264/AVC `avcC` decoder configuration record and its embedded SPS NAL unit. */
export function parseAvcC(bytes: Uint8Array): VideoCodecConfig {
    if (bytes.length < 6) return {};
    const profileIdc = bytes[1];
    const compat = bytes[2];
    const levelIdc = bytes[3];
    let profile = AVC_PROFILES[profileIdc] ?? `Profile ${profileIdc}`;
    if (profileIdc === 66 && (compat & 0x40) !== 0) profile = "Constrained Baseline";
    const level = levelIdc > 0 ? `${Math.floor(levelIdc / 10)}.${levelIdc % 10}` : undefined;
    const out: VideoCodecConfig = {
        profile,
        level,
        bitDepth: profileIdc === 110 ? 10 : 8,
        chroma: profileIdc === 122 ? "4:2:2" : profileIdc === 244 || profileIdc === 44 ? "4:4:4" : "4:2:0",
    };

    const numSps = bytes[5] & 0x1f;
    if (numSps > 0 && bytes.length >= 8) {
        const spsLen = (bytes[6] << 8) | bytes[7];
        if (spsLen > 1 && 8 + spsLen <= bytes.length) {
            const nal = bytes.subarray(8, 8 + spsLen);
            if ((nal[0] & 0x1f) === 7) {
                Object.assign(out, parseAvcSps(nal.subarray(1), out));
            }
        }
    }
    return out;
}

const AVC_HIGH_PROFILES = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135]);

function skipAvcScalingList(br: BitReader, size: number): void {
    let lastScale = 8;
    let nextScale = 8;
    for (let i = 0; i < size && br.bitsRemaining > 0; i += 1) {
        if (nextScale !== 0) {
            const delta = br.se();
            nextScale = (lastScale + delta + 256) % 256;
        }
        lastScale = nextScale === 0 ? lastScale : nextScale;
    }
}

function parseAvcSps(rawPayload: Uint8Array, base: VideoCodecConfig): Partial<VideoCodecConfig> {
    const rbsp = stripEmulationPrevention(rawPayload);
    const br = new BitReader(rbsp);
    if (br.bitsRemaining < 24) return {};
    const profileIdc = br.read(8);
    br.skip(8); // constraint flags
    br.skip(8); // level_idc
    br.ue(); // seq_parameter_set_id

    let chromaIdc = 1;
    let separatePlane = false;
    let bitDepth = base.bitDepth ?? 8;
    let chroma = base.chroma ?? "4:2:0";

    if (AVC_HIGH_PROFILES.has(profileIdc)) {
        chromaIdc = br.ue();
        chroma = CHROMA_NAMES[chromaIdc] ?? chroma;
        if (chromaIdc === 3) separatePlane = br.flag();
        const lumaMinus8 = br.ue();
        br.ue(); // chroma minus8
        if (lumaMinus8 <= 6) bitDepth = 8 + lumaMinus8;
        br.skip(1); // qpprime_y_zero_transform_bypass_flag
        if (br.flag()) {
            const count = chromaIdc !== 3 ? 8 : 12;
            for (let i = 0; i < count; i += 1) {
                if (br.flag()) skipAvcScalingList(br, i < 6 ? 16 : 64);
            }
        }
    }

    br.ue(); // log2_max_frame_num_minus4
    const pocType = br.ue();
    if (pocType === 0) {
        br.ue();
    } else if (pocType === 1) {
        br.skip(1);
        br.se();
        br.se();
        const numRefFramesInPoc = Math.min(br.ue(), 256);
        for (let i = 0; i < numRefFramesInPoc; i += 1) br.se();
    }
    const refFrames = br.ue();
    br.skip(1); // gaps_in_frame_num_value_allowed_flag
    const widthMbs = br.ue() + 1;
    const heightMapUnits = br.ue() + 1;
    const frameMbsOnly = br.flag();
    if (!frameMbsOnly) br.skip(1); // mb_adaptive_frame_field_flag
    br.skip(1); // direct_8x8_inference_flag

    let cropLeft = 0;
    let cropRight = 0;
    let cropTop = 0;
    let cropBottom = 0;
    if (br.flag()) {
        cropLeft = br.ue();
        cropRight = br.ue();
        cropTop = br.ue();
        cropBottom = br.ue();
    }

    const subWidthC = chromaIdc === 1 || chromaIdc === 2 ? 2 : 1;
    const subHeightC = chromaIdc === 1 ? 2 : 1;
    const cropUnitX = separatePlane || chromaIdc === 0 ? 1 : subWidthC;
    const cropUnitY = (separatePlane || chromaIdc === 0 ? 1 : subHeightC) * (frameMbsOnly ? 1 : 2);
    const width = widthMbs * 16 - (cropLeft + cropRight) * cropUnitX;
    const height = (2 - (frameMbsOnly ? 1 : 0)) * heightMapUnits * 16 - (cropTop + cropBottom) * cropUnitY;

    const out: Partial<VideoCodecConfig> = {
        bitDepth,
        chroma,
        scanType: frameMbsOnly ? "Progressive" : "Interlaced",
        refFrames: refFrames > 0 && refFrames <= 16 ? refFrames : undefined,
        width: width > 0 ? width : undefined,
        height: height > 0 ? height : undefined,
    };

    // Parse VUI parameters for SAR and color space metadata.
    if (br.bitsRemaining > 0 && br.flag()) {
        if (br.flag()) {
            const aspectIdc = br.read(8);
            if (aspectIdc === 255) {
                const sarW = br.read(16);
                const sarH = br.read(16);
                if (sarW > 0 && sarH > 0) out.sar = `${sarW}:${sarH}`;
            } else if (AVC_SAR_TABLE[aspectIdc]) {
                out.sar = AVC_SAR_TABLE[aspectIdc];
            }
        }
        if (br.flag()) br.skip(1); // overscan_appropriate_flag
        if (br.flag()) {
            br.skip(3); // video_format
            out.colorRange = br.flag() ? "Full" : "Limited";
            if (br.flag()) {
                const primaries = br.read(8);
                const transfer = br.read(8);
                const matrix = br.read(8);
                out.colorPrimaries = colorPrimariesName(primaries);
                out.transfer = colorTransferName(transfer);
                out.matrix = colorMatrixName(matrix);
                out.hdr = hdrFromTransfer(transfer, out.transfer);
            }
        }
    }
    return out;
}

const HEVC_PROFILES: Record<number, string> = {
    1: "Main",
    2: "Main 10",
    3: "Main Still Picture",
    4: "Format Range Extensions",
    5: "High Throughput",
    9: "Screen Content",
};

/** Parses H.265/HEVC `hvcC` decoder configuration record. */
export function parseHvcC(bytes: Uint8Array): VideoCodecConfig {
    if (bytes.length < 23) return {};
    const b1 = bytes[1];
    const tier = (b1 & 0x20) !== 0 ? "High" : "Main";
    const profileIdc = b1 & 0x1f;
    const levelIdc = bytes[12];
    const chromaIdc = bytes[16] & 0x03;
    const bitDepth = 8 + (bytes[17] & 0x07);
    const level = levelIdc > 0 ? `${Math.floor(levelIdc / 30)}.${Math.round((levelIdc % 30) / 3)}` : undefined;
    const chroma = CHROMA_NAMES[chromaIdc] ?? "4:2:0";
    let profile = HEVC_PROFILES[profileIdc] ?? `Profile ${profileIdc}`;
    if (profileIdc === 4) {
        if (chroma === "4:2:2" && bitDepth === 10) profile = "Main 4:2:2 10";
        else if (chroma === "4:4:4" && bitDepth === 10) profile = "Main 4:4:4 10";
        else if (bitDepth === 12) profile = `Main ${chroma === "4:2:0" ? "" : `${chroma} `}12`;
    }
    return {
        profile,
        tier,
        level,
        bitDepth: bitDepth >= 8 && bitDepth <= 16 ? bitDepth : 8,
        chroma,
    };
}

const AV1_PROFILES: Record<number, string> = {
    0: "Main",
    1: "High",
    2: "Professional",
};

/** Parses AV1 `av1C` codec configuration box. */
export function parseAv1C(bytes: Uint8Array): VideoCodecConfig {
    if (bytes.length < 4) return {};
    const seqProfile = (bytes[1] >> 5) & 0x07;
    const levelIdx = bytes[1] & 0x1f;
    const tier = (bytes[2] & 0x80) !== 0 ? "High" : "Main";
    const highBitDepth = (bytes[2] & 0x40) !== 0;
    const twelveBit = (bytes[2] & 0x20) !== 0;
    const mono = (bytes[2] & 0x10) !== 0;
    const subX = (bytes[2] & 0x08) !== 0;
    const subY = (bytes[2] & 0x04) !== 0;

    const bitDepth = seqProfile === 2 && highBitDepth ? (twelveBit ? 12 : 10) : highBitDepth ? 10 : 8;
    const chroma = mono ? "Monochrome" : subX && subY ? "4:2:0" : subX ? "4:2:2" : "4:4:4";
    const level = levelIdx < 31 ? `${2 + (levelIdx >> 2)}.${levelIdx & 3}` : undefined;
    return {
        profile: AV1_PROFILES[seqProfile] ?? `Profile ${seqProfile}`,
        tier,
        level,
        bitDepth,
        chroma,
    };
}

const VP9_CHROMA: Record<number, string> = {
    0: "4:2:0",
    1: "4:2:0",
    2: "4:2:2",
    3: "4:4:4",
};

/** Parses ISO BMFF `vpcC` (version 1) or Matroska VP9 CodecPrivate TLV. */
export function parseVpcC(bytes: Uint8Array, isFullBox = true): VideoCodecConfig {
    if (isFullBox && bytes.length >= 10 && bytes[0] === 1) {
        const profile = bytes[4];
        const levelVal = bytes[5];
        const bitDepth = (bytes[6] >> 4) & 0x0f;
        const chromaCode = (bytes[6] >> 1) & 0x07;
        const fullRange = (bytes[6] & 1) === 1;
        const primaries = colorPrimariesName(bytes[7]);
        const transfer = colorTransferName(bytes[8]);
        const matrix = colorMatrixName(bytes[9]);
        return {
            profile: `Profile ${profile}`,
            level: levelVal > 0 ? `${Math.floor(levelVal / 10)}.${levelVal % 10}` : undefined,
            bitDepth: bitDepth >= 8 && bitDepth <= 12 ? bitDepth : 8,
            chroma: VP9_CHROMA[chromaCode] ?? "4:2:0",
            colorRange: fullRange ? "Full" : "Limited",
            colorPrimaries: primaries,
            transfer,
            matrix,
            hdr: hdrFromTransfer(bytes[8], transfer),
        };
    }
    // Matroska VP9 CodecPrivate: sequence of 1-byte id, 1-byte len, payload.
    const out: VideoCodecConfig = {};
    let pos = 0;
    while (pos + 2 <= bytes.length) {
        const id = bytes[pos];
        const len = bytes[pos + 1];
        if (pos + 2 + len > bytes.length) break;
        const val = len === 1 ? bytes[pos + 2] : 0;
        if (id === 1 && len === 1) out.profile = `Profile ${val}`;
        else if (id === 2 && len === 1 && val > 0) out.level = `${Math.floor(val / 10)}.${val % 10}`;
        else if (id === 3 && len === 1 && val >= 8) out.bitDepth = val;
        else if (id === 4 && len === 1) out.chroma = VP9_CHROMA[val] ?? "4:2:0";
        pos += 2 + len;
    }
    return out;
}

/** Parses Dolby Vision `dvcC` / `dvvC` / `dvwC` configuration payload (at least 5 bytes). */
export function parseDvcC(bytes: Uint8Array): DolbyVisionInfo | undefined {
    if (bytes.length < 5) return undefined;
    const word = (bytes[2] << 8) | bytes[3];
    const profile = (word >> 9) & 0x7f;
    const level = (word >> 3) & 0x3f;
    const rpu = ((word >> 2) & 1) === 1;
    const el = ((word >> 1) & 1) === 1;
    const bl = (word & 1) === 1;
    const compatId = (bytes[4] >> 4) & 0x0f;
    const suffix = profile === 8 && compatId > 0 ? `.${compatId}` : "";
    const compatNote =
        compatId === 1 ? " (HDR10)" : compatId === 2 ? " (SDR)" : compatId === 4 ? " (HLG)" : "";
    return {
        profile,
        level,
        rpu,
        el,
        bl,
        compatId: compatId || undefined,
        label: `Dolby Vision ${profile}${suffix}${compatNote}`,
    };
}

const AAC_SAMPLE_RATES = [
    96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

const AAC_CHANNELS = [0, 1, 2, 3, 4, 5, 6, 8];

const AAC_OBJECT_TYPES: Record<number, string> = {
    1: "Main",
    2: "LC",
    3: "SSR",
    4: "LTP",
    5: "HE-AAC (SBR)",
    29: "HE-AAC v2 (PS)",
};

/** Parses MPEG-4 AudioSpecificConfig bytes (used inside MP4 `esds` and MKV `A_AAC` CodecPrivate). */
export function parseAudioSpecificConfig(bytes: Uint8Array): AudioCodecConfig {
    if (bytes.length < 2) return {};
    const br = new BitReader(bytes);
    let objType = br.read(5);
    if (objType === 31 && br.bitsRemaining >= 6) objType = 32 + br.read(6);
    const freqIdx = br.read(4);
    let sampleRate = freqIdx === 15 ? br.read(24) : AAC_SAMPLE_RATES[freqIdx];
    const chanCfg = br.read(4);
    let channels = AAC_CHANNELS[chanCfg] || undefined;
    let profile = AAC_OBJECT_TYPES[objType];

    // Check explicit SBR/PS extension signaling (HE-AAC / HE-AAC v2).
    if (objType === 5 || objType === 29) {
        const extFreqIdx = br.read(4);
        const extRate = extFreqIdx === 15 ? br.read(24) : AAC_SAMPLE_RATES[extFreqIdx];
        if (extRate) sampleRate = extRate;
        if (objType === 29 && channels === 1) channels = 2;
    } else if (bytes.length >= 5 && br.bitsRemaining >= 16) {
        // Look for 11-bit syncExtensionType 0x2b7 (SBR) / 0x548 (PS).
        const rest = bytes;
        for (let bit = 16; bit + 16 <= rest.length * 8; bit += 1) {
            const probe = new BitReader(rest);
            probe.skip(bit);
            if (probe.read(11) === 0x2b7) {
                const extType = probe.read(5);
                if (extType === 5 && probe.flag()) {
                    profile = "HE-AAC (SBR)";
                    const extFreqIdx = probe.read(4);
                    const extRate = extFreqIdx === 15 ? probe.read(24) : AAC_SAMPLE_RATES[extFreqIdx];
                    if (extRate) sampleRate = extRate;
                    if (probe.bitsRemaining >= 12 && probe.read(11) === 0x548 && probe.flag()) {
                        profile = "HE-AAC v2 (PS)";
                        if (channels === 1) channels = 2;
                    }
                }
                break;
            }
        }
    }

    return {
        codec: "AAC",
        profile,
        channels,
        channelLayout: layoutFromChannels(channels),
        sampleRate,
    };
}

/** Parses MP4 `esds` FullBox (Elementary Stream Descriptor) to extract AAC/MP3 config & bitrates. */
export function parseEsds(bytes: Uint8Array): AudioCodecConfig {
    // FullBox: 4 bytes version+flags, then ES_Descriptor (tag 0x03).
    const r = new SliceReader(bytes, 4);
    const out: AudioCodecConfig = {};

    const readLen = (): number => {
        let len = 0;
        for (let i = 0; i < 4 && r.has(1); i += 1) {
            const b = r.u8();
            len = (len << 7) | (b & 0x7f);
            if ((b & 0x80) === 0) break;
        }
        return len;
    };

    while (r.has(2)) {
        const tag = r.u8();
        const len = readLen();
        const end = Math.min(r.length, r.offset + len);
        if (tag === 0x03) {
            r.skip(2); // ES_ID
            const flags = r.u8();
            if ((flags & 0x80) !== 0) r.skip(2);
            if ((flags & 0x40) !== 0) r.skip(r.u8());
            if ((flags & 0x20) !== 0) r.skip(2);
        } else if (tag === 0x04 && r.has(13)) {
            const oti = r.u8();
            r.skip(4); // streamType + bufferSizeDB
            const maxBitrate = r.u32be();
            const avgBitrate = r.u32be();
            if (avgBitrate > 0) out.bitrate = avgBitrate;
            else if (maxBitrate > 0) out.bitrate = maxBitrate;
            if (oti === 0x6b || oti === 0x69) out.codec = "MP3";
            else if (oti === 0xa5) out.codec = "AC-3";
            else if (oti === 0xa6) out.codec = "E-AC-3";
            else if (oti === 0xa9) out.codec = "DTS";
            else if (oti === 0xaa || oti === 0xab) out.codec = "DTS-HD";
            else if (oti === 0xad) out.codec = "Opus";
            else if (oti === 0x40) out.codec = "AAC";
        } else if (tag === 0x05) {
            const asc = r.slice(end - r.offset);
            if (!out.codec || out.codec === "AAC") {
                Object.assign(out, parseAudioSpecificConfig(asc));
            }
            r.seek(end);
        } else {
            r.seek(end);
        }
    }
    return out;
}

const AC3_RATES = [48000, 44100, 32000];
const AC3_BITRATES = [
    32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512, 576, 640,
];
const AC3_ACMOD_CH = [2, 1, 2, 3, 3, 4, 4, 5];

/** Parses MP4 `dac3` box (AC-3 / Dolby Digital). */
export function parseDac3(bytes: Uint8Array): AudioCodecConfig {
    if (bytes.length < 3) return {};
    const br = new BitReader(bytes);
    const fscod = br.read(2);
    br.skip(5); // bsid
    br.skip(3); // bsmod
    const acmod = br.read(3);
    const lfeon = br.read(1);
    const brCode = br.read(5);
    const channels = (AC3_ACMOD_CH[acmod] ?? 2) + lfeon;
    return {
        codec: "AC-3",
        channels,
        channelLayout: layoutFromChannels(channels),
        sampleRate: AC3_RATES[fscod],
        bitrate: AC3_BITRATES[brCode] ? AC3_BITRATES[brCode] * 1000 : undefined,
    };
}

/** Parses MP4 `dec3` box (E-AC-3 / Dolby Digital Plus, including Dolby Atmos JOC detection). */
export function parseDec3(bytes: Uint8Array): AudioCodecConfig {
    if (bytes.length < 5) return {};
    const br = new BitReader(bytes);
    const dataRateKbps = br.read(13);
    const numIndSub = br.read(3) + 1;
    let channels = 0;
    let sampleRate: number | undefined;
    for (let i = 0; i < numIndSub && br.bitsRemaining >= 24; i += 1) {
        const fscod = br.read(2);
        br.skip(5); // bsid
        br.skip(1); // reserved
        br.skip(1); // asvc
        br.skip(3); // bsmod
        const acmod = br.read(3);
        const lfeon = br.read(1);
        br.skip(3); // reserved
        const numDepSub = br.read(4);
        let extraCh = 0;
        if (numDepSub > 0) {
            const chanLoc = br.read(9);
            // Bit flags in chan_loc indicating additional surround pairs (Lrs/Rrs etc.).
            if ((chanLoc & 0x1ff) !== 0) extraCh = 2;
        } else {
            br.skip(1);
        }
        if (i === 0) {
            sampleRate = AC3_RATES[fscod];
            channels = (AC3_ACMOD_CH[acmod] ?? 2) + lfeon + extraCh;
        }
    }
    let spatial: string | undefined;
    if (br.bitsRemaining >= 16) {
        const flagByte = br.read(8);
        const complexity = br.read(8);
        if ((flagByte & 1) === 1 && complexity > 0) {
            spatial = "Dolby Atmos (JOC)";
        }
    }
    return {
        codec: "E-AC-3",
        profile: spatial ? "Dolby Digital Plus with Dolby Atmos" : "Dolby Digital Plus",
        channels: channels || undefined,
        channelLayout: layoutFromChannels(channels || undefined),
        sampleRate,
        bitrate: dataRateKbps > 0 ? dataRateKbps * 1000 : undefined,
        spatial,
    };
}

/** Parses Apple Lossless `alac` specific config cookie (24 bytes, optionally preceded by 4-byte FullBox header). */
export function parseAlac(bytes: Uint8Array): AudioCodecConfig {
    const start = bytes.length >= 28 && bytes[0] === 0 && bytes[1] === 0 ? 4 : 0;
    if (bytes.length < start + 24) return { codec: "ALAC" };
    const r = new SliceReader(bytes, start);
    r.skip(5); // frameLength + compatibleVersion
    const bitDepth = r.u8();
    r.skip(3); // pb, mb, kb
    const channels = r.u8();
    r.skip(6); // maxRun + maxFrameBytes
    const avgBitrate = r.u32be();
    const sampleRate = r.u32be();
    return {
        codec: "ALAC",
        channels: channels || undefined,
        channelLayout: layoutFromChannels(channels || undefined),
        bitDepth: bitDepth || undefined,
        sampleRate: sampleRate || undefined,
        bitrate: avgBitrate || undefined,
    };
}

/** Parses OpusHead (Ogg/MKV/MP4 `dOps`). */
export function parseOpusHead(bytes: Uint8Array, isDops = false): AudioCodecConfig {
    const start = isDops ? 0 : 8; // Ogg/MKV starts with "OpusHead"
    if (bytes.length < start + 11) return { codec: "Opus" };
    const r = new SliceReader(bytes, start);
    r.skip(1); // version
    const channels = r.u8();
    r.skip(2); // pre-skip
    const inputRate = isDops ? r.u32be() : r.u32le();
    return {
        codec: "Opus",
        channels: channels || undefined,
        channelLayout: layoutFromChannels(channels || undefined),
        // Opus always decodes at 48 kHz internally; report 48 kHz (or input rate if informative).
        sampleRate: 48000,
        profile: inputRate && inputRate !== 48000 ? `Input ${Math.round(inputRate / 1000)} kHz` : undefined,
    };
}

/** Parses Vorbis identification header (starting at "\x01vorbis"). */
export function parseVorbisIdent(bytes: Uint8Array): AudioCodecConfig {
    if (bytes.length < 30) return { codec: "Vorbis" };
    const r = new SliceReader(bytes, 7);
    r.skip(4); // version
    const channels = r.u8();
    const sampleRate = r.u32le();
    r.skip(4); // max bitrate
    const nominalBitrate = r.u32le();
    return {
        codec: "Vorbis",
        channels: channels || undefined,
        channelLayout: layoutFromChannels(channels || undefined),
        sampleRate: sampleRate || undefined,
        bitrate: nominalBitrate > 0 && nominalBitrate < 0x7fffffff ? nominalBitrate : undefined,
    };
}
