// WebVTT: blocks with empty lines between them. The first one begins with WEBVTT.

import { say } from "../words.ts";
import type { Cue, Subtitles } from "./cue.ts";
import { clock, msOf } from "./time.ts";

const TIMES =
    /^\s*(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})\s*-->\s*(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})(?:\s+(.*))?$/;

interface Block {
    /** The number of its first line, from 1 on. */
    line: number;
    lines: string[];
}

export function readVtt(text: string): Subtitles {
    const [first, ...blocks] = blocksOf(text);
    if (first?.line !== 1 || !/^WEBVTT(?:\s|$)/.test(first.lines[0])) {
        throw new Error(say("It doesn't begin with WEBVTT, as such a file has to"));
    }
    const cues: Cue[] = [];
    let notes: string[] = [];
    for (const block of blocks) {
        const isNote = /^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(block.lines[0]);
        if (isNote && !block.lines[1]?.includes("-->")) {
            notes.push(block.lines.join("\n"));
            continue;
        }
        cues.push({ ...cueOf(block), lead: notes.join("\n\n") || undefined });
        notes = [];
    }
    return { format: "vtt", head: first.lines.join("\n"), tail: notes.join("\n\n"), cues };
}

function blocksOf(text: string): Block[] {
    const blocks: Block[] = [];
    let open: Block | undefined;
    for (const [at, line] of text.split("\n").entries()) {
        if (line.trim() === "") {
            open = undefined;
        } else if (open) {
            open.lines.push(line);
        } else {
            open = { line: at + 1, lines: [line] };
            blocks.push(open);
        }
    }
    return blocks;
}

function cueOf({ line, lines }: Block): Cue {
    const at = lines.findIndex((one) => one.includes("-->"));
    // Only a name can stand before the times.
    if (at < 0 || at > 1) throw new Error(say("Line {line}: this text has no time", { line }));
    const found = TIMES.exec(lines[at]);
    if (!found) throw new Error(say("Line {line}: this isn't a time that a subtitle can have", { line: line + at }));
    const [, h1 = "0", m1, s1, ms1, h2 = "0", m2, s2, ms2, settings] = found;
    return {
        start: msOf(h1, m1, s1, ms1),
        end: msOf(h2, m2, s2, ms2),
        text: lines.slice(at + 1).join("\n"),
        name: at === 1 ? lines[0] : undefined,
        settings: settings?.trim() || undefined,
    };
}

export function writeVtt({ head, tail, cues }: Subtitles): string {
    const blocks = cues.flatMap(({ start, end, text, lead, name, settings }) => {
        const times = `${clock(start, ".")} --> ${clock(end, ".")}${settings ? ` ${settings}` : ""}`;
        const cue = [name, times, text].filter(Boolean).join("\n");
        return lead ? [lead, cue] : [cue];
    });
    return `${[head || "WEBVTT", ...blocks, tail].filter(Boolean).join("\n\n")}\n`;
}
