// Runs winget and Scoop. Both write for a person at a terminal: lines, and bars that they draw over and over again.

import { Exited, run } from "glint";

/** What a program wrote until it ended, and how it did. */
export interface Ended {
    /** Its lines, without the bars that it drew. */
    lines: string[];
    code: number;
}

/** How it is with a program that does something, and doesn't only say something. */
export interface Doing {
    /** Gets each line as it comes. */
    heard?: (line: string) => void;
    /** Whether it isn't cut off when the page is closed. */
    toEnd?: boolean;
}

/** The program isn't on this PC, or Windows doesn't start it. */
export class NotStarted extends Error {}

/** A bar or a spinner, which the next line is drawn over: `-`, or `██▒▒ 12 MB / 60 MB`. */
const DRAWN = /^\s*[-\\|/]\s*$|[█▓▒░]/;

/** What changes the color of what follows. PowerShell writes that, too, where nobody sees colors. */
const COLORS = /\u001b\[[\d;]*m/g;

/** Runs a program to its end, however it ends: what it wrote says why. */
export async function runs(program: string, args: string[], { heard, toEnd }: Doing = {}): Promise<Ended> {
    const lines: string[] = [];
    try {
        for await (const written of run(program, args, { toEnd }).lines()) {
            const line = written.replace(COLORS, "").trimEnd();
            if (DRAWN.test(line)) continue;
            lines.push(line);
            if (line) heard?.(line);
        }
        return { lines, code: 0 };
    } catch (error) {
        if (error instanceof Exited) {
            const errors = error.errors.trim();
            if (errors) lines.push(...errors.split(/\r?\n/));
            // Windows' codes have 32 bits. Those of failures are negative in some places, and large in others.
            return { lines, code: error.code >>> 0 };
        }
        // Glint has no error of its own for this: it is a plain one that says so.
        if (error instanceof Error && error.constructor === Error) throw new NotStarted(error.message);
        throw error;
    }
}
