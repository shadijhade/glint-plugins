// The list "Updates": what there is a newer version of.

import { ui, type Content } from "glint";
import { sourceOf } from "./alike.ts";
import type { Desk } from "./desk.ts";
import { look } from "./look.ts";
import { menuOf } from "./menu.ts";
import { keyOf, type Program } from "./program.ts";
import { say } from "./words.ts";
import { isGlint, renewing, updating } from "./work.ts";

/** Why some aren't ticked until the person does it, in the order in which they stand. */
const GROUPS = ["Newer versions", "The version on this PC isn't known", "These update themselves", "Skipped"];

export function updates(desk: Desk): () => Content {
    const { stock, skipped } = desk;
    /** What the person ticked, or took the tick from, in the group where it stood then. */
    const chosen = new Map<string, boolean>();

    function groupOf(program: Program): number {
        if (skipped.has(keyOf(program))) return 3;
        if (program.updatesItself || isGlint(program)) return 2;
        return program.version ? 0 : 1;
    }

    /** What tells a row from all others. A program can be here twice: in two versions, or as x64 and as x86. */
    const placeOf = (program: Program) => [groupOf(program), keyOf(program), program.version, program.name].join(" ");
    const isTicked = (program: Program) => chosen.get(placeOf(program)) ?? groupOf(program) === 0;

    return () => {
        const isAsked = stock.isAsked();
        const newer = stock
            .programs()
            .filter((program) => program.newer)
            .sort((one, other) => groupOf(one) - groupOf(other));
        const ticked = newer.filter(isTicked);
        const n = ticked.length;
        // What is asked anew can be updated by now.
        const isOff = n === 0 || ticked.some(({ manager }) => stock[manager].isAsked);

        function tick(picked: Program[]) {
            for (const program of newer) chosen.set(placeOf(program), picked.includes(program));
        }

        return [
            isAsked && ui.progress(say("Looking for newer versions")),
            stock.winget.doubt && ui.note(stock.winget.doubt, "warn"),
            stock.scoop.doubt && [
                ui.note(stock.scoop.doubt, "warn"),
                ui.button(say("Get new lists"), () => desk.start([renewing()]), { icon: "refresh-cw" }),
            ],
            newer.length > 0 && [
                ui.table<Program>(
                    [
                        { title: say("Program"), value: "name" },
                        { title: say("On this PC"), value: "version" },
                        { title: say("Newest"), value: "newer" },
                        { title: say("From"), value: sourceOf },
                    ],
                    newer,
                    {
                        pick: "many",
                        picked: ticked,
                        change: tick,
                        open: (program) => look(desk, program),
                        // The programs that are ticked have a button. An entry is for the one alone.
                        menu: menuOf(desk),
                        group: (program) => say(GROUPS[groupOf(program)]),
                    },
                ),
                ui.text(say("Open one to see what is new in it, or to skip it.")),
            ],
            stock.isKnown() && newer.length === 0 && ui.note(say("Everything is up to date"), "good"),
            ui.button(say("Look again"), () => desk.inBackground(stock.look()), { off: isAsked, icon: "refresh-cw" }),
            newer.length > 0 &&
                ui.button(
                    n === 0 ? say("Update") : say("Update {n} programs", { n }),
                    () => desk.start(updating(ticked)),
                    {
                        main: true,
                        off: isOff,
                        icon: "download",
                    },
                ),
        ];
    };
}
