// The fonts of a look: the name of a folder, a few files and a line of code.

import { app, looks, type Seen as Picture } from "glint";
import { cased, weightOf } from "../../making/poster/head.ts";
import { folder } from "../../making/poster/folders.ts";
import { page } from "../../making/poster/icons.ts";
import { box, filled, inkOf, lookOf, painted } from "../../making/poster/look.ts";
import { say as written } from "../../making/poster/words.ts";
import type { Theme } from "../../making/theme.ts";

/** How large it is: as wide as it is high, as the place is that a tile has for it. */
const [WIDE, HIGH] = [200, 204];

/** How heavy the names of files are. */
const WEIGHTS: Readonly<Record<string, number>> = { semibold: 600, bold: 700 };

/** What is written in a look, large enough to tell its fonts. The words are those of the small windows. */
export async function inWords(theme: Theme, isDark: boolean): Promise<Picture> {
    const look = lookOf(theme, await looks.colors(theme, isDark));
    const { font, headFont = font, codeFont = "Consolas", textWeight = "" } = theme;
    const { seen } = look;
    const ink = inkOf(look, seen.sheet);
    // Names begin on the side that one reads from, and code on the left everywhere.
    const [at, begins] = app.isRightToLeft
        ? (["right", (x: number) => WIDE - x] as const)
        : (["left", (x: number) => x] as const);
    const heading = { size: 50, color: ink, font: headFont, weight: weightOf(look), at };
    const name = { size: 17, color: ink, font, weight: WEIGHTS[textWeight], at };
    const row = (nth: number, picture: string, words: string) =>
        picture + written(words, begins(45), 92 + nth * 27, name);
    const left = begins(26.5) - 10.5;
    const drawn = [
        box(0.5, 0.5, WIDE - 1, HIGH - 1, 7, painted(look, seen.sheet)),
        written(cased(look, "Glint"), begins(16), 58, heading),
        row(0, folder(look, left, 75, 21), "Harbor 2026"),
        row(1, page(look, left, 102, 21, "image", "blue", "image"), "Bay at dawn"),
        row(2, page(look, left, 129, 21, "pdf", "red", "text"), "Quarterly.pdf"),
        box(12, 162, WIDE - 24, 29, 5, filled(ink, 0.07)),
        written("let sum = 0;", 21, 182, { size: 15.5, color: ink, font: codeFont }),
    ];
    return new TextEncoder().encode(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${HIGH}" width="${WIDE}" height="${HIGH}">` +
            `<defs>${[...look.defs.values()].join("")}</defs>${drawn.join("")}</svg>`,
    );
}
