// What the tests have in common: made-up files, and Glint with them.

import { type FileAbout, type FileData, startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

export const FILM = "C:\\film.srt";

/** Three subtitles: the first is still there when the second begins, and nobody can read the third in its time. */
export const SRT = [
    "1",
    "00:00:01,000 --> 00:00:04,000",
    "Hello <i>there</i>",
    "",
    "2",
    "00:00:03,000 --> 00:00:05,000",
    "How are you?",
    "Fine & <b>well</b>",
    "",
    "3",
    "00:00:11,000 --> 00:00:11,500",
    "This is far too much for half a second",
    "",
].join("\r\n");

export const VTT = `WEBVTT - A film

STYLE
::cue { color: red }

NOTE The first one

intro
00:01.000 --> 00:04.000 line:0
<v Ada>Hello <i>there</i>

01:00:03.000 --> 01:00:05.000
Fish &amp; chips

NOTE The end
`;

export const ASS = `[Script Info]
Title: A film

[V4+ Styles]
Format: Name, Fontname
Style: Loud,Arial

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.00,Loud,Ada,0,0,0,,{\\an8\\i1}Hello,{\\i0} you\\Nthere
Comment: 0,0:00:01.00,0:00:04.00,Loud,,0,0,0,,Not seen
Dialogue: 1,0:00:05.50,0:00:06.25,Loud,,0,0,0,,{\\p1}m 0 0 l 9 9{\\p0}Box

[Fonts]
fontname: a.ttf
`;

export function opened(files: Record<string, FileData | FileAbout>, language = "en") {
    return startGlint({ plugin, manifest, files, language });
}
