// Reading, writing and converting, without files.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Format } from "../subtitles/cue.ts";
import { converted, readSubtitles, writeSubtitles } from "../subtitles/formats.ts";
import { plain, translated } from "../subtitles/markup.ts";
import { clock, typedTime } from "../subtitles/time.ts";
import { ASS, SRT, VTT } from "./made.ts";

const srt = SRT.replaceAll("\r\n", "\n");
const again = (text: string, format: Format) => writeSubtitles(readSubtitles(text, format));
const timesOf = (text: string, format: Format) => readSubtitles(text, format).cues.map(({ start, end }) => [start, end]);

test("each format is written as it was read", () => {
    assert.equal(again(srt, "srt"), srt);
    assert.equal(again(ASS, "ass"), ASS);
    // Hours are always written.
    assert.equal(again(VTT, "vtt"), VTT.replace("00:01.000 --> 00:04.000", "00:00:01.000 --> 00:00:04.000"));
});

test("the times are read in all formats", () => {
    assert.deepEqual(timesOf(srt, "srt")[0], [1000, 4000]);
    assert.deepEqual(timesOf(VTT, "vtt")[1], [3_603_000, 3_605_000]);
    assert.deepEqual(timesOf(ASS, "ass")[1], [5500, 6250]);
});

test("an SRT can have no numbers, empty lines in a text, places, arrows and numbers as texts", () => {
    const text = "00:00:01,5 --> 00:00:02,000 X1:10\none\n\ntwo --> three\n\n7\n0:0:3.000-->0:0:4.000\n42\n";
    const { cues } = readSubtitles(text, "srt");
    assert.deepEqual(
        cues.map((cue) => [cue.start, cue.text, cue.settings]),
        [
            [1500, "one\n\ntwo --> three", "X1:10"],
            [3000, "42", undefined],
        ],
    );
});

test("nothing in a file is no fault, and gives nothing", () => {
    assert.deepEqual(readSubtitles("\n \n", "srt").cues, []);
    assert.deepEqual(readSubtitles("WEBVTT", "vtt").cues, []);
    assert.deepEqual(readSubtitles("[Events]\nFormat: Start, End, Text\n", "ass").cues, []);
    assert.equal(again("[Events]\nFormat: Start, End, Text\n", "ass"), "[Events]\nFormat: Start, End, Text\n");
});

test("a broken file says what is wrong, and in which line", () => {
    const broken: [Format, string, RegExp][] = [
        ["srt", "Just a text", /^Error: Line 1: this text has no time$/],
        ["srt", "1\n00:00:01,000 --> 00:0x:02,000\na", /^Error: Line 2: this isn't a time/],
        ["srt", "1\nabc --> def\na", /^Error: Line 2: this isn't a time/],
        ["srt", "1\n00:00:01,000 --> 00:00:02,000\na\n\n2", /ends in the middle/],
        ["vtt", "00:01.000 --> 00:02.000\na", /doesn't begin with WEBVTT/],
        ["vtt", "", /doesn't begin with WEBVTT/],
        ["vtt", "WEBVTT\n\nno time", /^Error: Line 3: this text has no time$/],
        ["vtt", "WEBVTT\n\na\n00:01.000 --> 2\nb", /^Error: Line 4: this isn't a time/],
        ["ass", "[Script Info]", /no part called \[Events\]/],
        ["ass", "[Events]\nDialogue: 0,1,2", /^Error: Line 2: the subtitles begin before/],
        ["ass", "[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00", /^Error: Line 3: something is missing/],
        ["ass", "[Events]\nFormat: Start, End, Text\nDialogue: a,b,c", /^Error: Line 3: this isn't a time/],
    ];
    for (const [format, text, why] of broken) assert.throws(() => readSubtitles(text, format), why, text);
});

test("the signs of one format become those of another", () => {
    assert.equal(translated("<i>a <b>b</b></i> <3 {\\an8}c", "srt", "ass"), "{\\i1}a {\\b1}b{\\b0\\i0} <3 c");
    assert.equal(translated("{\\i1}a\\N{\\i0\\b700}b & c{\\blur2}", "ass", "vtt"), "<i>a\n</i><b>b &amp; c</b>");
    assert.equal(translated("<v Ada>1 &lt; <u.big>2</u>", "vtt", "srt"), "1 < <u>2</u>");
    assert.equal(translated("a\n\n{b}", "srt", "ass"), "a\\N(b)");
    assert.equal(plain("{\\p1}m 0 0{\\p0}Box\\hA", "ass"), "Box\u00a0A");
});

test("a converted file is one that can be read, in the order of its times", () => {
    const mixed = `${srt}\n4\n00:00:00,000 --> 00:00:00,500\nFirst\n\n5\n00:00:20,000 --> 00:00:21,000\n<i></i>\n`;
    for (const to of ["vtt", "ass"] as const) {
        const text = writeSubtitles(converted(readSubtitles(mixed, "srt"), to));
        const back = converted(readSubtitles(text, to), "srt");
        assert.deepEqual(back.cues[0], { start: 0, end: 500, text: "First" });
        assert.equal(back.cues.length, 4);
        assert.equal(back.cues[2].text, "How are you?\nFine & <b>well</b>");
    }
});

test("times are rounded over a full second, and read as somebody types them", () => {
    assert.equal(clock(59_999, ".", { digits: 2, hours: 1 }), "0:01:00.00");
    assert.equal(clock(360_000_000, ","), "100:00:00,000");
    assert.deepEqual(["1:02:03.5", "2:03", "123,25", "", "a", "1:2:3:4"].map(typedTime), [
        3_723_500,
        123_000,
        123_250,
        undefined,
        undefined,
        undefined,
    ]);
});
