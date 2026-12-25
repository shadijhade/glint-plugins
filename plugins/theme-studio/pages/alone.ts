// One part of a look alone: what a right click on a small window offers, so that the look that is on keeps all the rest.

import type { MenuEntry, Sign, Theme } from "glint";
import { blended } from "../making/mix.ts";
import { isAlikeIn, type Part, PARTS } from "../making/theme.ts";
import { say } from "../words.ts";
import { nameOfPart } from "./parts.ts";
import { sidesOf, type Work } from "./work.ts";

const SIGNS: Readonly<Record<Part, Sign>> = {
    colors: "palette",
    background: "mountain-snow",
    shapes: "shapes",
    files: "folder-open",
    bars: "panel-top",
    text: "type",
    stickers: "sticker",
};

function labelOf(part: Part): string {
    switch (part) {
        case "colors":
            return say("Only its colors");
        case "background":
            return say("Only its background");
        case "shapes":
            return say("Only its shapes");
        case "files":
            return say("Only its folders and files");
        case "bars":
            return say("Only its header and bars");
        case "text":
            return say("Only its letters");
        case "stickers":
            return say("Only its stickers");
    }
}

/** Has the look that is on take these `parts` of `theme`. */
export async function takes(work: Work, theme: Theme, parts: readonly Part[], label: string): Promise<void> {
    const sides = await sidesOf(theme);
    const seen = (one: Theme, isDark: boolean) => {
        const { light, dark } = one === theme ? sides : work.sides;
        return isDark ? dark : light;
    };
    const mix = {
        colors: parts.includes("colors") ? 100 : 0,
        parts: Object.fromEntries(parts.map((part) => [part, "other"] as const)),
    };
    await work.change(label, (now) => blended(now, theme, mix, seen));
}

/** The entries for a list of looks: each part that the one that is on has otherwise. `after` is called once it has it. */
export const alone = <Of>(work: Work, lookOf: (one: Of) => Theme, after = () => {}): MenuEntry<Of>[] =>
    PARTS.map((part) => ({
        label: labelOf(part),
        icon: SIGNS[part],
        async press(one) {
            await takes(work, lookOf(one), [part], nameOfPart(part));
            after();
        },
        when: (one) => !isAlikeIn(part, work.theme, lookOf(one)),
    }));
