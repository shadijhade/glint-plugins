// The parts of a theme, as the person reads them.

import type { Part } from "../making/theme.ts";
import { say } from "../words.ts";

/** What a part of a theme is called. */
export function nameOfPart(part: Part): string {
    switch (part) {
        case "colors":
            return say("Colors");
        case "background":
            return say("Background");
        case "shapes":
            return say("Shapes");
        case "files":
            return say("Files");
        case "bars":
            return say("Header and bars");
        case "text":
            return say("Text");
        case "stickers":
            return say("Stickers");
    }
}
