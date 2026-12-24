// ASS: parts with their names in brackets. In [Events], a line "Format:" names the columns, and each "Dialogue:" is one
// subtitle. All else is kept as it is.

import { say } from "../words.ts";
import type { Cue, Subtitles } from "./cue.ts";
import { clock, msOf } from "./time.ts";

const TIME = /^(\d+):([0-5]?\d):([0-5]?\d)[.:](\d{1,3})$/;

/** What a file begins with that comes from another format: white letters with a black edge, at the bottom. */
const NEW_HEAD = `[Script Info]
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BorderStyle, Outline, Shadow, Alignment, MarginV
Style: Default,Arial,64,&H00FFFFFF,&H00000000,1,3,1,2,50

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;
const NEW_COLUMNS = ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
const NEW_FIELDS = ["0", "", "", "Default", "", "0", "0", "0", "", ""];

export function readAss(text: string): Subtitles {
    const lines = text.trimEnd().split("\n");
    const events = lines.findIndex((line) => /^\s*\[events\]\s*$/i.test(line));
    if (events < 0) throw new Error(say("It has no part called [Events], where the subtitles stand"));
    const next = lines.findIndex((line, at) => at > events && /^\s*\[[^\]]+\]\s*$/.test(line));

    const cues: Cue[] = [];
    let columns: string[] = [];
    let head = lines.length;
    let begins = lines.length;
    for (let at = events + 1; at < (next < 0 ? lines.length : next); at += 1) {
        const [, kind = "", said = ""] = /^\s*(Format|Dialogue)\s*:(.*)$/i.exec(lines[at]) ?? [];
        if (kind.toLowerCase() === "format" && columns.length === 0) {
            columns = said.split(",").map((name) => name.trim().toLowerCase());
        } else if (kind.toLowerCase() === "dialogue") {
            if (cues.length === 0) head = begins = at;
            const lead = at > begins ? lines.slice(begins, at).join("\n") : undefined;
            cues.push({ ...cueOf(said, columns, at + 1), lead });
            begins = at + 1;
        }
    }
    return {
        format: "ass",
        head: lines.slice(0, head).join("\n"),
        tail: lines.slice(begins).join("\n"),
        cues,
        columns,
    };
}

function cueOf(said: string, columns: readonly string[], line: number): Cue {
    // The text is always the last column, as there can be commas in it.
    if (!columns.includes("start") || !columns.includes("end") || columns.at(-1) !== "text") {
        throw new Error(say("Line {line}: the subtitles begin before it is said what they have", { line }));
    }
    const parts = said.split(",");
    const last = columns.length - 1;
    if (parts.length <= last) throw new Error(say("Line {line}: something is missing in this subtitle", { line }));
    const fields = [...parts.slice(0, last).map((part) => part.trim()), parts.slice(last).join(",")];
    const timeIn = (name: string) => {
        const found = TIME.exec(fields[columns.indexOf(name)]);
        if (!found) throw new Error(say("Line {line}: this isn't a time that a subtitle can have", { line }));
        return msOf(found[1], found[2], found[3], found[4]);
    };
    return { start: timeIn("start"), end: timeIn("end"), text: fields[last], fields };
}

export function writeAss({ head, tail, cues, columns = NEW_COLUMNS }: Subtitles): string {
    const time = (ms: number) => clock(ms, ".", { digits: 2, hours: 1 });
    const lines = cues.flatMap(({ start, end, text, lead, fields = NEW_FIELDS }) => {
        const own = new Map([
            ["start", time(start)],
            ["end", time(end)],
            ["text", text],
        ]);
        const line = `Dialogue: ${columns.map((name, at) => own.get(name) ?? fields[at]).join(",")}`;
        return lead === undefined ? [line] : [lead, line];
    });
    return `${[head || NEW_HEAD, ...lines, ...(tail ? [tail] : [])].join("\n")}\n`;
}
