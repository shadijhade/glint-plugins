// What several lists show in the same way.

import { ui, type Block, type Value } from "glint";
import { isElsewhere, type Program } from "./program.ts";
import type { Stock } from "./stock.ts";
import { say } from "./words.ts";

/** Where a program is from, as a person calls it. */
export function sourceOf(program: Program): string {
    if (program.manager === "scoop") return "Scoop";
    if (program.source === "msstore") return "Microsoft Store";
    return isElsewhere(program) ? say("Elsewhere") : program.source || "winget";
}

/** What marks a program that is on this PC already. */
export const markOf = (stock: Stock, program: Program): Value =>
    stock.here(program) && { chip: say("installed"), tone: "good" };

/** The button that installs `n` programs. */
export const installButton = (n: number, install: () => unknown): Block =>
    ui.button(n === 0 ? say("Install") : say("Install {n} programs", { n }), install, {
        off: n === 0,
        icon: "download",
    });
