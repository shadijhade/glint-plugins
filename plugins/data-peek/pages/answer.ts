// What came of a question: the first rows of its answer, or what is wrong with it.

import { type Content, format, ui } from "glint";
import type { Answer } from "../sql/ask.ts";
import type { Mistake } from "../sql/mistake.ts";
import { say } from "../words.ts";
import { keeperOf } from "./cells.ts";
import { rowsOf, type Shown } from "./rows.ts";

/** How many rows of an answer are shown. The others are only counted. */
const MOST_ROWS = 1000;

/** For how many milliseconds the page stays as it is while rows are counted. */
const PAUSE = 500;

/** How many letters are shown before and after a mistake. */
const AROUND = 60;

/** An answer as far as it is there. */
export type Answered = Shown & {
    /** No other answer has it, so that none is sorted as the one before was. */
    readonly id: string;
    count: number;
    seconds: number;
    isAll: boolean;
};

/** Reads an answer, and gives how many rows it has. `show` gets its first rows, then more of it, and at the end all. */
export async function read({ columns, rows }: Answer, id: string, show: (answered: Answered) => void): Promise<number> {
    const start = performance.now();
    const keeper = keeperOf(MOST_ROWS);
    const answered: Answered = { id, columns, rows: keeper.rows, count: 0, seconds: 0, isAll: false };
    let drawn = -Infinity;
    for await (const piece of rows()) {
        keeper.add(piece);
        answered.count += piece.length;
        if (answered.count === 0 || performance.now() - drawn < PAUSE) continue;
        show(answered);
        drawn = performance.now();
    }
    answered.seconds = Math.max(performance.now() - start, 1) / 1000;
    answered.isAll = true;
    show(answered);
    return answered.count;
}

/** How many rows an answer has, how long it took, and the first of them. */
export function answerOf(answered: Answered): Content {
    const { id, count, seconds, isAll } = answered;
    const time = format.number(seconds, seconds < 1 ? 3 : 1);
    return [
        ui.text(isAll ? say("{n} rows in {time} s", { n: count, time }) : say("More than {n} rows", { n: count })),
        rowsOf(answered, { id, total: count }),
    ];
}

/** What is wrong in a question, and the place. */
export function mistakeIn(question: string, { at, message }: Mistake): Content {
    const before = question.slice(0, at).split("\n");
    const place = before.at(-1)?.length ?? 0;
    const line = question.split("\n")[before.length - 1];
    const from = Math.max(0, place - AROUND);
    // A tab stays one, so that the arrow stands below the place.
    const space = line.slice(from, place).replace(/[^\t]/g, " ");
    return [
        ui.note(message, "bad"),
        ui.text(say("Line {line}, character {place}:", { line: before.length, place: place + 1 })),
        ui.code(`${line.slice(from, place + AROUND)}\n${space}^`, "sql"),
    ];
}
