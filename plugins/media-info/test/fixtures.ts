// Spec-compliant binary fixture builders for testing every supported media container and codec.

const enc = new TextEncoder();

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const total = parts.reduce((sum, p) => sum + p.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
        out.set(p, pos);
        pos += p.length;
    }
    return out;
}

export function u16be(n: number): Uint8Array {
    return Uint8Array.of((n >> 8) & 0xff, n & 0xff);
}

export function u16le(n: number): Uint8Array {
    return Uint8Array.of(n & 0xff, (n >> 8) & 0xff);
}

export function u24be(n: number): Uint8Array {
    return Uint8Array.of((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
}

export function u32be(n: number): Uint8Array {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0, false);
    return b;
}

export function u32le(n: number): Uint8Array {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0, true);
    return b;
}

export function u64be(n: number): Uint8Array {
    const hi = Math.floor(n / 4294967296);
    const lo = n >>> 0;
    return concat(u32be(hi), u32be(lo));
}

export function u64le(n: number): Uint8Array {
    const hi = Math.floor(n / 4294967296);
    const lo = n >>> 0;
    return concat(u32le(lo), u32le(hi));
}

export function f64be(n: number): Uint8Array {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setFloat64(0, n, false);
    return b;
}

export function ascii(s: string): Uint8Array {
    return enc.encode(s);
}

export function latin1(s: string): Uint8Array {
    return Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);
}

export function mp4Box(type: string, ...body: Uint8Array[]): Uint8Array {
    const payload = concat(...body);
    return concat(u32be(payload.length + 8), latin1(type), payload);
}

function fullBox(type: string, version: number, flags: number, ...body: Uint8Array[]): Uint8Array {
    return mp4Box(type, Uint8Array.of(version, (flags >> 16) & 0xff, (flags >> 8) & 0xff, flags & 0xff), ...body);
}

function packLang(code: string): Uint8Array {
    const c = (i: number) => (code.charCodeAt(i) - 0x60) & 0x1f;
    return u16be((c(0) << 10) | (c(1) << 5) | c(2));
}

/** Builds an `hvcC` record (23 bytes) for HEVC Main 10 Level 5.1 High Tier 4:2:0 10-bit. */
export function makeHvcC(profileIdc = 2, levelIdc = 153, bitDepth = 10, chromaIdc = 1): Uint8Array {
    const b = new Uint8Array(23);
    b[0] = 1;
    b[1] = 0x20 | (profileIdc & 0x1f); // High tier + profile
    b[12] = levelIdc;
    b[16] = chromaIdc & 0x03;
    b[17] = (bitDepth - 8) & 0x07;
    b[18] = (bitDepth - 8) & 0x07;
    return b;
}

/** Builds a Dolby Vision `dvcC` record (Profile 8.1 HDR10-compatible, Level 6). */
export function makeDvcC(profile = 8, level = 6, compatId = 1): Uint8Array {
    const b = new Uint8Array(24);
    b[0] = 1;
    b[1] = 0;
    const word = ((profile & 0x7f) << 9) | ((level & 0x3f) << 3) | 0b101; // rpu=1, el=0, bl=1
    b[2] = (word >> 8) & 0xff;
    b[3] = word & 0xff;
    b[4] = (compatId & 0x0f) << 4;
    return b;
}

/** Builds an `av1C` record (Main 10-bit 4:2:0 Level 5.1). */
export function makeAv1C(profile = 0, levelIdx = 13, tenBit = true): Uint8Array {
    return Uint8Array.of(0x81, (profile << 5) | (levelIdx & 0x1f), (tenBit ? 0x40 : 0) | 0x0c, 0);
}

/** Builds an `esds` FullBox for AAC-LC 48 kHz Stereo 192 kbit/s. */
export function makeAacEsds(bitrate = 192_000): Uint8Array {
    // AudioSpecificConfig: objectType=2 (LC), freqIdx=3 (48kHz), chanCfg=2 (Stereo) => 00010 0011 0010 000 = 0x11 0x90
    const asc = Uint8Array.of(0x11, 0x90);
    const decSpec = concat(Uint8Array.of(0x05, asc.length), asc);
    const decCfgBody = concat(Uint8Array.of(0x40, 0x15, 0, 0, 0), u32be(bitrate), u32be(bitrate), decSpec);
    const decCfg = concat(Uint8Array.of(0x04, decCfgBody.length), decCfgBody);
    const esBody = concat(u16be(1), Uint8Array.of(0), decCfg);
    const esDesc = concat(Uint8Array.of(0x03, esBody.length), esBody);
    return fullBox("esds", 0, 0, esDesc);
}

/** Builds a `dec3` box for E-AC-3 5.1 with Dolby Atmos JOC at 768 kbit/s. */
export function makeDec3Atmos(): Uint8Array {
    // data_rate=768 (13b), num_ind_sub=0 (3b) => 768 << 3 = 0x1800
    // substream: fscod=0 (48k), bsid=16, res=0, asvc=0, bsmod=0, acmod=7 (3/2), lfeon=1, res=0, num_dep=0, res=0
    // bits: fscod(00) bsid(10000) res(0) | asvc(0) bsmod(000) acmod(111) lfeon(1) | res(000) num_dep(0000) res(0)
    //     = 0x20, 0x0f, 0x00
    // Atmos extension: flag=0x01, complexity=16
    return mp4Box("dec3", Uint8Array.of(0x18, 0x00, 0x20, 0x0f, 0x00, 0x01, 0x10));
}

export interface Mp4Options {
    brand?: string;
    fastStart?: boolean;
    videoCodec?: "avc1" | "hvc1" | "hev1" | "av01";
    width?: number;
    height?: number;
    fps?: number;
    vfr?: boolean;
    durationSec?: number;
    bitDepth?: number;
    hdr?: boolean;
    dolbyVision?: boolean;
    rotation?: number;
    audio?: "aac" | "atmos" | "none";
    subtitle?: boolean;
    chapters?: { start: number; title: string }[];
    gps?: string;
    title?: string;
    mdatBytes?: number;
}

/** Builds a realistic MP4 / MOV file with video, audio, subtitles, chapters, HDR/DV, and metadata. */
export function makeMp4(opts: Mp4Options = {}): Uint8Array<ArrayBuffer> {
    const brand = opts.brand ?? "isom";
    const fastStart = opts.fastStart ?? true;
    const width = opts.width ?? 1920;
    const height = opts.height ?? 1080;
    const fps = opts.fps ?? 24;
    const durationSec = opts.durationSec ?? 60;
    const codec = opts.videoCodec ?? "avc1";
    const timescale = 24000;
    const delta = Math.round(timescale / fps);
    const frames = Math.round(durationSec * fps);

    const ftyp = mp4Box("ftyp", ascii(brand), u32be(0), ascii(brand), ascii("mp42"));
    const mvhd = fullBox(
        "mvhd",
        0,
        0,
        u32be(3800000000), // created
        u32be(3800000000),
        u32be(1000),
        u32be(durationSec * 1000),
        new Uint8Array(80),
    );

    // Transformation matrix for rotation.
    const rad = ((opts.rotation ?? 0) * Math.PI) / 180;
    const a = Math.round(Math.cos(rad) * 65536);
    const b = Math.round(Math.sin(rad) * 65536);
    const c = Math.round(-Math.sin(rad) * 65536);
    const d = Math.round(Math.cos(rad) * 65536);
    const matrix = concat(u32be(a), u32be(b), u32be(0), u32be(c), u32be(d), u32be(0), u32be(0), u32be(0), u32be(0x40000000));

    const tkhdVideo = fullBox(
        "tkhd",
        0,
        3,
        u32be(0),
        u32be(0),
        u32be(1),
        u32be(0),
        u32be(durationSec * 1000),
        new Uint8Array(16),
        matrix,
        u32be(width << 16),
        u32be(height << 16),
    );

    const mdhdVideo = fullBox("mdhd", 0, 0, u32be(0), u32be(0), u32be(timescale), u32be(frames * delta), packLang("eng"), u16be(0));
    const hdlrVideo = fullBox("hdlr", 0, 0, u32be(0), ascii("vide"), new Uint8Array(12), ascii("Main Video\0"));

    const videoChildren: Uint8Array[] = [];
    if (codec === "avc1") {
        const avcProf = opts.bitDepth === 10 ? 110 : 100;
        videoChildren.push(mp4Box("avcC", Uint8Array.of(1, avcProf, 0, 41, 0xff, 0xe0)));
    } else if (codec === "hvc1" || codec === "hev1") {
        videoChildren.push(mp4Box("hvcC", makeHvcC(opts.bitDepth === 10 ? 2 : 1, 153, opts.bitDepth ?? 10)));
    } else if (codec === "av01") {
        videoChildren.push(mp4Box("av1C", makeAv1C(0, 13, (opts.bitDepth ?? 10) === 10)));
    }
    if (opts.hdr) {
        videoChildren.push(mp4Box("colr", ascii("nclx"), u16be(9), u16be(16), u16be(9), Uint8Array.of(0)));
        videoChildren.push(mp4Box("clli", u16be(1000), u16be(400)));
    }
    if (opts.dolbyVision) {
        videoChildren.push(mp4Box("dvcC", makeDvcC(8, 6, 1)));
    }
    videoChildren.push(mp4Box("btrt", u32be(0), u32be(16_000_000), u32be(12_000_000)));

    const visualHeader = concat(
        new Uint8Array(24),
        u16be(width),
        u16be(height),
        new Uint8Array(50),
    );
    const sampleEntryVideo = mp4Box(codec, visualHeader, ...videoChildren);
    const stsdVideo = fullBox("stsd", 0, 0, u32be(1), sampleEntryVideo);
    const sttsVideo = opts.vfr
        ? fullBox(
              "stts",
              0,
              0,
              u32be(3),
              u32be(Math.floor(frames / 3)),
              u32be(delta),
              u32be(Math.floor(frames / 3)),
              u32be(Math.round(delta * 1.4)),
              u32be(frames - 2 * Math.floor(frames / 3)),
              u32be(Math.round(delta * 0.7)),
          )
        : fullBox("stts", 0, 0, u32be(1), u32be(frames), u32be(delta));
    const stszVideo = fullBox("stsz", 0, 0, u32be(62500), u32be(frames));
    const trakVideo = mp4Box(
        "trak",
        tkhdVideo,
        mp4Box("mdia", mdhdVideo, hdlrVideo, mp4Box("minf", mp4Box("stbl", stsdVideo, sttsVideo, stszVideo))),
    );

    const tracks: Uint8Array[] = [trakVideo];

    if ((opts.audio ?? "aac") !== "none") {
        const isAtmos = opts.audio === "atmos";
        const tkhdAudio = fullBox("tkhd", 0, 3, u32be(0), u32be(0), u32be(2), u32be(0), u32be(durationSec * 1000), new Uint8Array(60));
        const mdhdAudio = fullBox("mdhd", 0, 0, u32be(0), u32be(0), u32be(48000), u32be(durationSec * 48000), packLang("eng"), u16be(0));
        const hdlrAudio = fullBox("hdlr", 0, 0, u32be(0), ascii("soun"), new Uint8Array(12), ascii("English\0"));
        const soundHdr = concat(new Uint8Array(16), u16be(isAtmos ? 6 : 2), u16be(16), u32be(0), u32be(48000 << 16));
        const audioEntry = isAtmos
            ? mp4Box("ec-3", soundHdr, makeDec3Atmos())
            : mp4Box("mp4a", soundHdr, makeAacEsds(192_000));
        const stsdAudio = fullBox("stsd", 0, 0, u32be(1), audioEntry);
        tracks.push(mp4Box("trak", tkhdAudio, mp4Box("mdia", mdhdAudio, hdlrAudio, mp4Box("minf", mp4Box("stbl", stsdAudio)))));
    }

    if (opts.subtitle) {
        const tkhdSub = fullBox("tkhd", 0, 3, u32be(0), u32be(0), u32be(3), u32be(0), u32be(durationSec * 1000), new Uint8Array(60));
        const mdhdSub = fullBox("mdhd", 0, 0, u32be(0), u32be(0), u32be(1000), u32be(durationSec * 1000), packLang("ara"), u16be(0));
        const hdlrSub = fullBox("hdlr", 0, 0, u32be(0), ascii("sbtl"), new Uint8Array(12), ascii("Arabic\0"));
        const stsdSub = fullBox("stsd", 0, 0, u32be(1), mp4Box("tx3g", new Uint8Array(16)));
        const stszSub = fullBox("stsz", 0, 0, u32be(10), u32be(42));
        tracks.push(mp4Box("trak", tkhdSub, mp4Box("mdia", mdhdSub, hdlrSub, mp4Box("minf", mp4Box("stbl", stsdSub, stszSub)))));
    }

    // Optional udta (chapters, title, GPS).
    const udtaChildren: Uint8Array[] = [];
    if (opts.chapters && opts.chapters.length > 0) {
        const chBytes = opts.chapters.map((ch) => {
            const t = enc.encode(ch.title);
            return concat(u64be(Math.round(ch.start * 10_000_000)), Uint8Array.of(t.length), t);
        });
        udtaChildren.push(fullBox("chpl", 1, 0, u32be(0), Uint8Array.of(opts.chapters.length), ...chBytes));
    }
    if (opts.title || opts.gps) {
        const ilstItems: Uint8Array[] = [];
        if (opts.title) {
            const val = enc.encode(opts.title);
            ilstItems.push(mp4Box("\u00a9nam", mp4Box("data", u32be(1), u32be(0), val)));
        }
        if (opts.gps) {
            const val = enc.encode(opts.gps);
            ilstItems.push(mp4Box("\u00a9xyz", mp4Box("data", u32be(1), u32be(0), val)));
        }
        udtaChildren.push(fullBox("meta", 0, 0, mp4Box("ilst", ...ilstItems)));
    }

    const moov = mp4Box("moov", mvhd, ...tracks, ...(udtaChildren.length > 0 ? [mp4Box("udta", ...udtaChildren)] : []));
    const mdat = mp4Box("mdat", new Uint8Array(opts.mdatBytes ?? 256));
    return fastStart ? concat(ftyp, moov, mdat) : concat(ftyp, mdat, moov);
}

// ---------------------------------------------------------------------------------------------------------- MKV / WebM

function ebmlId(id: number): Uint8Array {
    if (id <= 0xff) return Uint8Array.of(id);
    if (id <= 0xffff) return Uint8Array.of((id >> 8) & 0xff, id & 0xff);
    if (id <= 0xffffff) return Uint8Array.of((id >> 16) & 0xff, (id >> 8) & 0xff, id & 0xff);
    return u32be(id);
}

function ebmlSize(n: number): Uint8Array {
    if (n < 127) return Uint8Array.of(0x80 | n);
    if (n < 16383) return Uint8Array.of(0x40 | (n >> 8), n & 0xff);
    return Uint8Array.of(0x20 | (n >> 16), (n >> 8) & 0xff, n & 0xff);
}

function ebmlElem(id: number, ...parts: Uint8Array[]): Uint8Array {
    const body = concat(...parts);
    return concat(ebmlId(id), ebmlSize(body.length), body);
}

function ebmlUint(id: number, val: number): Uint8Array {
    if (val <= 0xff) return ebmlElem(id, Uint8Array.of(val));
    if (val <= 0xffff) return ebmlElem(id, u16be(val));
    if (val <= 0xffffff) return ebmlElem(id, u24be(val));
    return ebmlElem(id, u32be(val));
}

/** Builds a Matroska MKV (or WebM) file with HEVC 10-bit HDR10 + Dolby Vision, DTS-HD MA, PGS subs, chapters, tags & font attachment. */
export function makeMkv(isWebm = false): Uint8Array<ArrayBuffer> {
    const ebmlHeader = ebmlElem(
        0x1a45dfa3,
        ebmlElem(0x4282, ascii(isWebm ? "webm" : "matroska")),
        ebmlUint(0x4287, 4),
    );
    const info = ebmlElem(
        0x1549a966,
        ebmlUint(0x2ad7b1, 1_000_000),
        ebmlElem(0x4489, f64be(120_000)), // 120s
        ebmlElem(0x4d80, ascii("libebml v1.4.5")),
        ebmlElem(0x5741, ascii("mkvmerge v86.0")),
        ebmlElem(0x7ba9, ascii("Fjord Demo")),
    );

    const colour = ebmlElem(
        0x55b0,
        ebmlUint(0x55b1, 9), // BT.2020 NCL
        ebmlUint(0x55b2, 10), // 10-bit
        ebmlUint(0x55b3, 1),
        ebmlUint(0x55b4, 1),
        ebmlUint(0x55b9, 1), // Limited
        ebmlUint(0x55ba, 16), // PQ
        ebmlUint(0x55bb, 9), // BT.2020
        ebmlUint(0x55bc, 1000), // MaxCLL
        ebmlUint(0x55bd, 350), // MaxFALL
    );
    const videoBox = ebmlElem(0xe0, ebmlUint(0xb0, 3840), ebmlUint(0xba, 2160), colour);
    const dvMapping = ebmlElem(0x41e4, ebmlUint(0x41e7, 0x64766343), ebmlElem(0x41ed, makeDvcC(8, 6, 1)));

    const videoTrack = ebmlElem(
        0xae,
        ebmlUint(0xd7, 1),
        ebmlUint(0x73c5, 101),
        ebmlUint(0x83, 1),
        ebmlElem(0x86, ascii(isWebm ? "V_VP9" : "V_MPEGH/ISO/HEVC")),
        ebmlElem(0x63a2, isWebm ? Uint8Array.of(1, 1, 2, 3, 1, 10, 4, 1, 0) : makeHvcC(2, 153, 10)),
        ebmlUint(0x23e383, 41_708_333), // 23.976 fps
        ebmlElem(0x22b59c, ascii("eng")),
        videoBox,
        ...(isWebm ? [] : [dvMapping]),
    );

    const audioTrack = ebmlElem(
        0xae,
        ebmlUint(0xd7, 2),
        ebmlUint(0x73c5, 202),
        ebmlUint(0x83, 2),
        ebmlElem(0x86, ascii(isWebm ? "A_OPUS" : "A_DTS/LOSSLESS")),
        ebmlElem(0x22b59d, ascii("en")),
        ebmlElem(0x536e, ascii("English 7.1 Master")),
        ebmlElem(0xe1, ebmlElem(0xb5, f64be(48000)), ebmlUint(0x9f, 8), ebmlUint(0x6264, 24)),
    );

    const subTrack = ebmlElem(
        0xae,
        ebmlUint(0xd7, 3),
        ebmlUint(0x73c5, 303),
        ebmlUint(0x83, 17),
        ebmlElem(0x86, ascii("S_HDMV/PGS")),
        ebmlElem(0x22b59c, ascii("ara")),
        ebmlUint(0x55aa, 1), // forced
        ebmlElem(0x536e, ascii("Arabic Forced")),
    );

    const tracks = ebmlElem(0x1654ae6b, videoTrack, audioTrack, ...(isWebm ? [] : [subTrack]));

    const chapters = ebmlElem(
        0x1043a770,
        ebmlElem(
            0x45b9,
            ebmlElem(0xb6, ebmlUint(0x91, 0), ebmlElem(0x80, ebmlElem(0x85, ascii("Opening")))),
            ebmlElem(0xb6, ebmlUint(0x91, 60_000_000_000), ebmlElem(0x80, ebmlElem(0x85, ascii("Credits")))),
        ),
    );

    const tags = ebmlElem(
        0x1254c367,
        ebmlElem(
            0x7373,
            ebmlElem(0x63c0, ebmlUint(0x63c5, 101)),
            ebmlElem(0x67c8, ebmlElem(0x45a3, ascii("BPS")), ebmlElem(0x4487, ascii("18500000"))),
            ebmlElem(0x67c8, ebmlElem(0x45a3, ascii("NUMBER_OF_FRAMES")), ebmlElem(0x4487, ascii("2877"))),
        ),
        ebmlElem(
            0x7373,
            ebmlElem(0x63c0, ebmlUint(0x63c5, 202)),
            ebmlElem(0x67c8, ebmlElem(0x45a3, ascii("BPS")), ebmlElem(0x4487, ascii("3200000"))),
        ),
    );

    const attachments = ebmlElem(
        0x1941a469,
        ebmlElem(
            0x61a7,
            ebmlElem(0x466e, ascii("OpenSans.ttf")),
            ebmlElem(0x4660, ascii("font/ttf")),
            ebmlElem(0x465c, new Uint8Array(64)),
        ),
    );

    const segment = ebmlElem(0x18538067, info, tracks, ...(isWebm ? [] : [chapters, tags, attachments]));
    return concat(ebmlHeader, segment);
}

// ---------------------------------------------------------------------------------------------------- WAV / FLAC / MP3 / Ogg

/** Builds a 24-bit 96 kHz stereo WAV with LIST INFO tags. */
export function makeWav(sampleRate = 96000, bitDepth = 24, channels = 2, durationSec = 10): Uint8Array<ArrayBuffer> {
    const byteRate = sampleRate * channels * (bitDepth / 8);
    const blockAlign = channels * (bitDepth / 8);
    const fmt = concat(
        ascii("fmt "),
        u32le(16),
        u16le(1), // PCM
        u16le(channels),
        u32le(sampleRate),
        u32le(byteRate),
        u16le(blockAlign),
        u16le(bitDepth),
    );
    const titleBytes = ascii("Studio Master\0");
    const infoBody = concat(ascii("INFO"), ascii("INAM"), u32le(titleBytes.length), titleBytes);
    const listInfo = concat(ascii("LIST"), u32le(infoBody.length), infoBody);
    const dataLen = Math.round(byteRate * durationSec);
    const dataHdr = concat(ascii("data"), u32le(dataLen), new Uint8Array(64));
    const riffBody = concat(ascii("WAVE"), fmt, listInfo, dataHdr);
    return concat(ascii("RIFF"), u32le(riffBody.length), riffBody);
}

/** Builds a native 24-bit 96 kHz stereo FLAC with STREAMINFO, MD5, and Vorbis comments. */
export function makeFlac(): Uint8Array<ArrayBuffer> {
    const si = new Uint8Array(34);
    // sampleRate=96000 (20b) | channels-1=1 (3b) | bitDepth-1=23 (5b) | totalSamples=960000 (36b = 10s)
    // bytes 10..17:
    // 96000 = 0x17700 => 20 bits: 0001 0111 0111 0000 0000
    // ch-1 = 001, bps-1 = 10111, top4 samples = 0000
    // byte10=0x17, byte11=0x70, byte12=(0x00<<4)|(0x1<<1)|1 = 0x03, byte13=(0x07<<4)|0 = 0x70
    si[10] = 0x17;
    si[11] = 0x70;
    si[12] = 0x03;
    si[13] = 0x70;
    new DataView(si.buffer).setUint32(14, 960_000, false);
    for (let i = 18; i < 34; i += 1) si[i] = i; // non-zero MD5

    const vendor = ascii("reference libFLAC 1.4.3");
    const comment1 = ascii("TITLE=Northern Dawn");
    const comment2 = ascii("ARTIST=Aurora Ensemble");
    const comment3 = ascii("REPLAYGAIN_TRACK_GAIN=-5.20 dB");
    const vc = concat(
        u32le(vendor.length),
        vendor,
        u32le(3),
        u32le(comment1.length),
        comment1,
        u32le(comment2.length),
        comment2,
        u32le(comment3.length),
        comment3,
    );

    const b1 = concat(Uint8Array.of(0x00), u24be(si.length), si);
    const b2 = concat(Uint8Array.of(0x84), u24be(vc.length), vc); // isLast=1, type=4
    return concat(ascii("fLaC"), b1, b2, new Uint8Array(2048));
}

/** Builds an MP3 with ID3v2.3 tags, MPEG-1 Layer 3 frame, Xing VBR header, and LAME3.100 tag. */
export function makeMp3(): Uint8Array<ArrayBuffer> {
    const titleVal = concat(Uint8Array.of(3), ascii("Night Drive"));
    const tit2 = concat(ascii("TIT2"), u32be(titleVal.length), u16be(0), titleVal);
    const artistVal = concat(Uint8Array.of(3), ascii("Synth Runner"));
    const tpe1 = concat(ascii("TPE1"), u32be(artistVal.length), u16be(0), artistVal);
    const id3Body = concat(tit2, tpe1);
    const sz = id3Body.length;
    const id3Hdr = concat(
        ascii("ID3"),
        Uint8Array.of(3, 0, 0, (sz >> 21) & 0x7f, (sz >> 14) & 0x7f, (sz >> 7) & 0x7f, sz & 0x7f),
    );

    // MPEG-1 Layer 3, 192 kbps (idx 11 = 0xB), 44.1 kHz (idx 0), Joint Stereo (mode 1)
    // 0xFF 0xFB 0xB0 0x40
    const frameHdr = Uint8Array.of(0xff, 0xfb, 0xb0, 0x40);
    const sideInfo = new Uint8Array(32); // MPEG-1 non-mono side info
    const xing = concat(
        ascii("Xing"),
        u32be(0x03), // frames + bytes flags
        u32be(3828), // ~100s at 44.1 kHz (3828 * 1152 / 44100 = 100s)
        u32be(2_400_000), // 192 kbps
        ascii("LAME3.100"),
    );
    return concat(id3Hdr, id3Body, frameHdr, sideInfo, xing, new Uint8Array(512));
}

/** Builds an Ogg Opus file with OpusHead, OpusTags, and a final OggS page giving exact duration. */
export function makeOggOpus(durationSec = 30): Uint8Array<ArrayBuffer> {
    const oggPage = (granule: number, serial: number, seq: number, payload: Uint8Array) =>
        concat(
            ascii("OggS"),
            Uint8Array.of(0, 0),
            u64le(granule),
            u32le(serial),
            u32le(seq),
            u32le(0),
            Uint8Array.of(1, payload.length),
            payload,
        );

    const opusHead = concat(ascii("OpusHead"), Uint8Array.of(1, 2), u16le(312), u32le(48000), u16le(0), Uint8Array.of(0));
    const vendor = ascii("libopus 1.5");
    const tag = ascii("TITLE=Opus Test");
    const opusTags = concat(ascii("OpusTags"), u32le(vendor.length), vendor, u32le(1), u32le(tag.length), tag);

    const p0 = oggPage(0, 42, 0, opusHead);
    const p1 = oggPage(0, 42, 1, opusTags);
    const p2 = oggPage(durationSec * 48000 + 312, 42, 2, new Uint8Array(64));
    return concat(p0, p1, p2);
}

/** Builds a minimal valid 188-byte MPEG-TS stream with PAT, PMT (HEVC + AC-3 + PGS), and start/end PCR. */
export function makeMpegTs(): Uint8Array<ArrayBuffer> {
    const pkt = (pid: number, pusi: boolean, payload: Uint8Array, pcrTicks?: number): Uint8Array => {
        const b = new Uint8Array(188);
        b[0] = 0x47;
        b[1] = (pusi ? 0x40 : 0) | ((pid >> 8) & 0x1f);
        b[2] = pid & 0xff;
        if (pcrTicks !== undefined) {
            b[3] = 0x30; // adaptation + payload
            b[4] = 7; // afLen
            b[5] = 0x10; // PCR flag
            const base = Math.floor(pcrTicks);
            b[6] = (base / 33554432) & 0xff;
            b[7] = (base / 131072) & 0xff;
            b[8] = (base / 512) & 0xff;
            b[9] = (base / 2) & 0xff;
            b[10] = ((base & 1) << 7) | 0x7e;
            b.set(payload.subarray(0, Math.min(payload.length, 176)), 12);
        } else {
            b[3] = 0x10;
            b.set(payload.subarray(0, Math.min(payload.length, 184)), 4);
        }
        return b;
    };

    // PAT: program 1 -> PMT PID 0x100
    const pat = Uint8Array.of(0x00, 0x00, 0xb0, 0x0d, 0x00, 0x01, 0xc1, 0x00, 0x00, 0x00, 0x01, 0xe1, 0x00, 0, 0, 0, 0);
    // PMT: PCR PID 0x101, streams: HEVC (0x24, PID 0x101), AC-3 (0x81, PID 0x102, lang eng), PGS (0x90, PID 0x103, lang jpn)
    const es = concat(
        Uint8Array.of(0x24, 0xe1, 0x01, 0xf0, 0x00),
        Uint8Array.of(0x81, 0xe1, 0x02, 0xf0, 0x06, 0x0a, 0x04),
        ascii("eng"),
        Uint8Array.of(0),
        Uint8Array.of(0x90, 0xe1, 0x03, 0xf0, 0x06, 0x0a, 0x04),
        ascii("jpn"),
        Uint8Array.of(0),
    );
    const secLen = 9 + es.length + 4;
    const pmt = concat(
        Uint8Array.of(0x00, 0x02, 0xb0 | ((secLen >> 8) & 0x0f), secLen & 0xff, 0x00, 0x01, 0xc1, 0x00, 0x00, 0xe1, 0x01, 0xf0, 0x00),
        es,
        u32be(0),
    );

    return concat(
        pkt(0x000, true, pat),
        pkt(0x100, true, pmt),
        pkt(0x101, false, new Uint8Array(10), 90_000 * 10),
        pkt(0x101, false, new Uint8Array(10), 90_000 * 70), // 60s duration
    );
}
