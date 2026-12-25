// The menu of a program in the lists. What it does, the program's own page and the buttons below a list do, too.

import type { MenuEntry } from "glint";
import type { Desk } from "./desk.ts";
import { confirmRemoval, look, skip } from "./look.ts";
import { keyOf, type Program } from "./program.ts";
import { say } from "./words.ts";
import { installing, updating } from "./work.ts";

/** What can be done with a program. To `install` one can take more than winget or Scoop do for it. */
export function menuOf(
    desk: Desk,
    install = (program: Program): unknown => desk.start([installing(program)]),
): MenuEntry<Program>[] {
    const { stock, skipped } = desk;
    // Lists can have hundreds of them, and each row asks.
    const all = stock.programs();
    const own = new Set(all);
    const byKey = new Map(all.map((program) => [keyOf(program), program]));
    /** The program as it is on this PC. */
    const here = (program: Program) => (own.has(program) ? program : byKey.get(keyOf(program)));
    const isNewer = (program: Program) => here(program)?.newer;
    const isSkipped = (program: Program) => skipped.has(keyOf(program));
    const canAsk = ({ manager }: Program) => !stock[manager].isMissing;

    /** Has what is on this PC in place of what a search found. */
    const does = (press: (program: Program) => unknown) => (program: Program) => press(stock.here(program) ?? program);
    return [
        { label: say("Show more"), press: (program) => look(desk, program), icon: "info", when: canAsk },
        {
            label: say("Install"),
            press: install,
            icon: "download",
            when: (program) => !here(program) && canAsk(program),
        },
        {
            label: say("Update"),
            press: does((program) => desk.start(updating([program]))),
            icon: "download",
            // What is asked anew can be updated by now.
            when: (program) => isNewer(program) && !stock[program.manager].isAsked,
        },
        {
            label: say("Skip this one"),
            press: (program) => skip(desk, program),
            icon: "bell-off",
            when: (program) => isNewer(program) && !isSkipped(program),
        },
        {
            label: say("Don't skip it any more"),
            press: (program) => skip(desk, program),
            icon: "bell",
            when: (program) => isNewer(program) && isSkipped(program),
        },
        {
            label: say("Remove…"),
            press: does((program) => confirmRemoval(desk, program)),
            icon: "trash",
            danger: true,
            when: here,
        },
    ];
}
