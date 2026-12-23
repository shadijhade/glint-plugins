// Plain names for what is in videos and sound files.

import { app } from "glint";
import { say } from "../words.ts";
import type { Sound, Stream } from "./clip.ts";
import type { Tale } from "./tags.ts";

/** The names by which people know codecs, where ffmpeg's own say little. */
const CODECS = new Map(
    Object.entries({
        h264: "H.264",
        hevc: "H.265",
        mpeg4: "MPEG-4",
        mpeg2video: "MPEG-2",
        mpeg1video: "MPEG-1",
        wmv3: "Windows Media",
        vc1: "Windows Media",
        prores: "ProRes",
        mjpeg: "JPEG",
        theora: "Theora",
        opus: "Opus",
        vorbis: "Vorbis",
        alac: "Apple Lossless",
        ac3: "Dolby Digital",
        eac3: "Dolby Digital Plus",
        truehd: "Dolby TrueHD",
        mp2: "MPEG",
        wmav2: "Windows Media",
        wmapro: "Windows Media",
        subrip: "SubRip",
        mov_text: "MP4",
        webvtt: "WebVTT",
        hdmv_pgs_subtitle: "Blu-ray",
        dvd_subtitle: "DVD",
        dvb_subtitle: "DVB",
        ttf: "TrueType",
        otf: "OpenType",
        gpmd: "GoPro",
        mebx: "Apple",
        camm: "Google",
        rtmd: "Sony",
        djmd: "DJI",
        tmcd: "Time code",
    }),
);

const KINDS: Record<Stream["kind"], string> = {
    video: "Picture",
    audio: "Sound",
    subtitle: "Subtitles",
    cover: "Cover",
    attachment: "Enclosed file",
    data: "Data",
};

export const kindName = (kind: Stream["kind"]) => say(KINDS[kind]);

const TALES: Record<Tale, string> = { place: "Place", device: "Device", person: "Person", time: "Time" };

export const taleName = (tale: Tale) => say(TALES[tale]);

export function codecName(codec: string): string {
    if (codec.startsWith("pcm_")) return say("Uncompressed");
    return CODECS.get(codec) ?? codec.toUpperCase();
}

/** How many speakers a sound is for. */
export function layoutName({ channels, layout = "" }: Sound): string {
    if (channels === 1) return say("Mono");
    if (channels === 2) return say("Stereo");
    return /^\d\.\d/.exec(layout)?.[0] ?? say("{n} channels", { n: channels });
}

const languages = new Intl.DisplayNames([app.language], { type: "language" });

/** The name of a language by its code, such as "eng". Files without one say "und" or nothing. */
export function languageName(code = "und"): string | undefined {
    if (code === "und" || code === "zxx") return undefined;
    return /^[a-z]{2,3}$/i.test(code) ? languages.of(code) : code;
}
