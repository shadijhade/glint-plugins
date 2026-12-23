// What came of something that Git was to do, as a page says it.

import { ui, type Content } from "glint";

export interface Outcome {
    note: string;
    tone: "good" | "info" | "bad";
    /** What Git and its hooks said, when that has the reason. */
    said?: string;
}

export function showOutcome({ note, tone, said }: Outcome): Content {
    return [ui.note(note, tone), said && ui.code(said)];
}
