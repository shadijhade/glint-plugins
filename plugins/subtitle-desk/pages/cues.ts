// The subtitles as the rows of a table, for the preview and the editor.

import { type Column, type Value } from "glint";
import type { Cue, Subtitles } from "../subtitles/cue.ts";
import { plain } from "../subtitles/markup.ts";
import { type Problem, problemsOf } from "../subtitles/problems.ts";
import { clock } from "../subtitles/time.ts";
import { say } from "../words.ts";

export interface Row {
    /** Its number, from 0 on. */
    number: number;
    cue: Cue;
    text: string;
    problems: Problem[];
}

/** The most rows that a table shows. */
export const MOST_ROWS = 5_000;

export function rowsOf(subtitles: Subtitles): Row[] {
    const problems = problemsOf(subtitles);
    return subtitles.cues.map((cue, number) => ({
        number,
        cue,
        text: plain(cue.text, subtitles.format).replaceAll("\n", " / "),
        problems: problems[number],
    }));
}

/** Made anew for each page, as the language can be another. */
export const columns = (): Column<Row>[] => [
    { title: "#", value: ({ number }) => number + 1, kind: "number" },
    // As a text, since the parts of a second matter here. It is as long for each, so it is sorted rightly.
    { title: say("Begins"), value: ({ cue }) => clock(cue.start, ".") },
    { title: say("Seconds"), value: ({ cue }) => (cue.end - cue.start) / 1000, kind: "number" },
    { title: say("Text"), value: "text" },
    { title: say("Problem"), value: ({ problems }) => chipOf(problems) },
];

function chipOf(problems: readonly Problem[]): Value {
    if (problems.length === 0) return null;
    const words: Record<Problem, string> = {
        backwards: say("Ends before it begins"),
        overlap: say("Overlaps the next"),
        fast: say("Too fast to read"),
        long: say("Line too long"),
    };
    return {
        chip: problems.map((problem) => words[problem]).join(", "),
        tone: problems.includes("backwards") ? "bad" : "warn",
    };
}

/** How many there are, and with how many something is wrong. */
export function summary(rows: readonly Row[]): string {
    const wrong = rows.filter(({ problems }) => problems.length > 0).length;
    const rest = wrong > 0 ? say("{n} have a problem", { n: wrong }) : say("Nothing is wrong with them");
    return `${say("{n} subtitles", { n: rows.length })}. ${rest}.`;
}
