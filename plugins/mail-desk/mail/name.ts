// The names of files by what is in the messages, as "2026-12-23 Anna Berg, Offer for the roof".

import { fileName } from "../bytes/names.ts";
import { say } from "../words.ts";
import type { Summary } from "./summary.ts";

export const USUAL = "{date} {from}, {subject}";

/** What can stand in a pattern. */
export const PARTS = ["date", "time", "from", "to", "subject"] as const;

type Part = (typeof PARTS)[number];

/** More of a subject than this has no place in a name. */
const LONGEST = 200;

const isPart = (word: string): word is Part => PARTS.some((part) => part === word);

/** The name of a message by the `pattern`, with an `ending` such as ".eml". What it doesn't say is left out. */
export function nameBy(pattern: string, message: Summary, ending = ""): string {
    const [date = "", time = ""] = message.sent === undefined ? [] : clockOf(message.sent);
    const values: Record<Part, string> = { ...message, date, time };
    const name = pattern
        .replace(/\{(\w+)\}/g, (whole, word: string) => (isPart(word) ? values[word].slice(0, LONGEST) : whole))
        .replace(/\s+([,;])/g, "$1")
        .replace(/^[\s,;-]+|[\s,;-]+$/g, "");
    return fileName(name && name + ending, say("Message") + ending);
}

/** The day and the time on the person's own clock: "2026-12-23" and "10.11". */
function clockOf(moment: number): string[] {
    const local = new Date(moment - new Date(moment).getTimezoneOffset() * 60_000);
    const [day, time] = local.toISOString().split("T");
    return [day, time.slice(0, 5).replace(":", ".")];
}
