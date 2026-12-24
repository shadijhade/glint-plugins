// SRT: a number, a line with two times, the text, and an empty line.

import { say } from "../words.ts";
import type { Cue, Subtitles } from "./cue.ts";
import { clock, msOf } from "./time.ts";

const TIMES =
    /^\s*(\d+):([0-5]?\d):([0-5]?\d)[,.](\d{1,3})\s*-->\s*(\d+):([0-5]?\d):([0-5]?\d)[,.](\d{1,3})(?:\s+(.*))?$/;
const NUMBER = /^\s*\d+\s*$/;

/** Whether this is meant to be a line with times. A text can have an arrow in it as well. */
const isMeant = (line: string, before = "") => line.includes("-->") && (/^\s*-?\d/.test(line) || NUMBER.test(before));

export function readSrt(text: string): Subtitles {
    const lines = text.trimEnd().split("\n");
    const cues: Cue[] = [];
    let times: Omit<Cue, "text"> | undefined;
    let begins = 0;

    /** Takes the lines from the last times on, up to this one. */
    function ends(at: number) {
        const own = lines.slice(begins, at);
        if (times) cues.push({ ...times, text: own.join("\n").trimEnd() });
        else checkEmpty(own);
    }

    for (const [at, line] of lines.entries()) {
        if (!isMeant(line, lines[at - 1])) continue;
        const hasNumber = at > begins && NUMBER.test(lines[at - 1]);
        ends(hasNumber ? at - 1 : at);
        const found = TIMES.exec(line);
        if (!found) throw new Error(say("Line {line}: this isn't a time that a subtitle can have", { line: at + 1 }));
        const [, h1, m1, s1, ms1, h2, m2, s2, ms2, settings] = found;
        times = { start: msOf(h1, m1, s1, ms1), end: msOf(h2, m2, s2, ms2), settings: settings?.trim() || undefined };
        begins = at + 1;
    }
    // An empty line, the number of the next one, and nothing behind it.
    const isCutOff = lines.length - begins >= 2 && lines.at(-2)?.trim() === "" && Number(lines.at(-1)) === cues.length + 2;
    if (times && isCutOff) throw new Error(say("The file ends in the middle of a subtitle"));
    ends(lines.length);
    return { format: "srt", head: "", tail: "", cues };
}

function checkEmpty(lines: readonly string[]) {
    const at = lines.findIndex((line) => line.trim() !== "");
    if (at >= 0) throw new Error(say("Line {line}: this text has no time", { line: at + 1 }));
}

export function writeSrt({ cues }: Subtitles): string {
    const blocks = cues.map(({ start, end, text, settings }, at) => {
        const times = `${clock(start, ",")} --> ${clock(end, ",")}${settings ? ` ${settings}` : ""}`;
        return `${at + 1}\n${times}\n${text}\n`;
    });
    return blocks.join("\n");
}
