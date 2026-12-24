// The drawings that were made since the studio was opened: what each was made with, so that it can be made otherwise.

import { looks } from "glint";
import { hashOf } from "../../making/chance.ts";
import { dressed, type Maker, type Use } from "../../making/drawn/index.ts";
import { sideOf, styleOf, type Theme } from "../../making/theme.ts";
import type { Work } from "../work.ts";

/** What a drawing is made with. */
export interface Made {
    readonly maker: Maker;
    readonly use: Use;
    readonly seed: number;
    readonly values: Readonly<Record<string, number>>;
}

/** Knows all drawings that it has made. */
export class Easel {
    readonly #made = new Map<number, Made>();

    /** `theme` with the drawing that is made so. */
    put(theme: Theme, made: Made): Theme {
        const drawing = made.maker.draw(made);
        this.#made.set(hashOf(drawing), made);
        return dressed(theme, made.use, drawing);
    }

    /** What the drawing for `use` in `theme` was made with, if it is one of these and is seen. */
    in(theme: Theme, use: Use, isDark: boolean): Made | undefined {
        const drawing = drawingIn(theme, use, isDark);
        return drawing && isShown(theme, use, isDark) ? this.#made.get(hashOf(drawing)) : undefined;
    }

    /**
     * Learns how Glint writes the drawing for `use` that the window has now. Glint writes each drawing anew, and the look
     * comes back with those once one of its own options was changed.
     */
    async learns(work: Work, use: Use): Promise<void> {
        const made = this.in(work.theme, use, work.isDark);
        const { theme, isDark } = await looks.now();
        const drawing = drawingIn(theme, use, isDark);
        if (made && drawing) this.#made.set(hashOf(drawing), made);
    }
}

/** The drawing of its own that `theme` has for `use` on this side. */
function drawingIn(theme: Theme, use: Use, isDark: boolean): string | undefined {
    const drawings: Readonly<Record<string, string>> = styleOf(theme).drawings ?? {};
    return drawings[`${use}-${isDark ? "dark" : "light"}`] ?? drawings[use];
}

/** Whether a drawing of the theme's own is what `theme` has for `use`. */
function isShown(theme: Theme, use: Use, isDark: boolean): boolean {
    const style = styleOf(theme);
    if (use === "head") return style.headCover === "scene" && style.head !== "hidden";
    return (sideOf(theme, isDark)[use] ?? style[use]) === "own";
}
