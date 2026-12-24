// The page of "Edit subtitle times…": three tools, the subtitles as they are now, and the way back.

import { type Call, type Content, type Filled, type Item, type Page, ui } from "glint";
import type { Cue } from "../subtitles/cue.ts";
import { openSubtitles, textOf, USUAL } from "../subtitles/file.ts";
import { clock, typedTime } from "../subtitles/time.ts";
import { type Point, shifted, stretched, withoutOverlaps } from "../subtitles/timing.ts";
import { say } from "../words.ts";
import { columns, MOST_ROWS, rowsOf, summary } from "./cues.ts";
import { lettersField } from "./letters.ts";

type Tool = "move" | "stretch" | "overlaps";

export async function edit({ items: [chosen], notify }: Call): Promise<() => Page> {
    let item = chosen;
    let letters = USUAL;
    let opened = await openSubtitles(item);
    let { cues } = opened.subtitles;
    if (cues.length === 0) throw new Error(say("There are no subtitles in it"));

    let tool: Tool = "move";
    /** The cues before each change, and those that are in a file by now. */
    let past: (readonly Cue[])[] = [];
    let saved = cues;
    /** The numbers of those that are ticked. A changed row is a new one for Glint, so the page says it each time. */
    let ticked: ReadonlySet<number> = new Set();
    /** The numbers of the two between which it is stretched, from 1 on. */
    const ends: { first: number | null; last: number | null } = { first: 1, last: cues.length };
    /** What came of the last button. */
    let news = "";

    function becomes(changed: readonly Cue[], says = "") {
        past.push(cues);
        [cues, news] = [changed, says];
    }

    function move({ fields }: Filled) {
        if (!fields.by) throw new Error(say("Type by how much to move them"));
        becomes(shifted(cues, Math.round(fields.by * 1000), ticked));
    }

    function stretch({ fields }: Filled) {
        becomes(stretched(cues, pointIn(fields.first, fields.firstTime), pointIn(fields.last, fields.lastTime)));
    }

    function pointIn(number: number | null, time: string): Point {
        if (!number || !(number - 1 in cues)) throw new Error(say("There is no subtitle with this number"));
        const start = typedTime(time);
        if (start === undefined) throw new Error(say("Type a time such as 1:02:03.5"));
        return { number: number - 1, start };
    }

    function fix({ fields }: Filled) {
        const { cues: changed, fixed, left } = withoutOverlaps(cues, Math.max(0, fields.gap ?? 0));
        const said = [
            fixed > 0 && say("{n} overlaps are put right", { n: fixed }),
            left > 0 && say("{n} begin together with another and stay as they are", { n: left }),
        ].filter(Boolean);
        if (fixed > 0) becomes(changed, said.join(". "));
        else news = said.join(". ") || say("There are no overlaps");
    }

    function undo() {
        [cues, news] = [past.pop() ?? cues, ""];
    }

    const text = () => textOf({ ...opened.subtitles, cues }, opened);

    function isSavedAs(file: Item) {
        [saved, news] = [cues, ""];
        notify(say("Saved as {name}", { name: file }));
    }

    async function saveOver() {
        item = await item.replace(text());
        // It is in UTF-8 from now on.
        opened = { ...opened, isGuessed: false };
        isSavedAs(item);
    }

    async function saveBeside() {
        const name = `${say("{name} edited", { name: item.stem })}.${item.type}`;
        isSavedAs(await item.beside(name).write(text()));
    }

    async function readAs(other: string) {
        opened = await openSubtitles(item, other);
        letters = other;
        // Only the texts are others now. The times that were changed go along, and so does the way back.
        const own = opened.subtitles.cues;
        const renewed = (old: readonly Cue[]) => old.map(({ start, end }, at) => ({ ...own[at], start, end }));
        const isSaved = saved === cues;
        past = past.map(renewed);
        cues = renewed(cues);
        if (isSaved) saved = cues;
    }

    function pointFields(which: "first" | "last", label: string, hint?: string): Content {
        const number = ends[which];
        const cue = number === null ? undefined : cues[number - 1];
        return [
            ui.number(label, number, {
                id: which,
                min: 1,
                max: cues.length,
                change: (to) => void (ends[which] = to),
            }),
            ui.input(say("It is to begin at"), cue ? clock(cue.start, ".") : "", { id: `${which}Time`, hint }),
        ];
    }

    function toolbox(): Content {
        switch (tool) {
            case "move":
                return [
                    ui.number(say("By how much"), null, {
                        id: "by",
                        unit: "s",
                        hint: say("Less than 0 is earlier. All are moved while none is ticked"),
                    }),
                    ui.button(say("Move {n} subtitles", { n: ticked.size || cues.length }), move),
                ];
            case "stretch":
                return [
                    pointFields("first", say("One subtitle")),
                    pointFields("last", say("Another one after it"), say("All others are moved in proportion")),
                    ui.button(say("Stretch"), stretch),
                ];
            case "overlaps":
                return [
                    ui.number(say("Least gap"), 0, {
                        id: "gap",
                        unit: "ms",
                        min: 0,
                        hint: say("The earlier one ends sooner. In ASS, subtitles can overlap on purpose"),
                    }),
                    ui.button(say("Put overlaps right"), fix),
                ];
        }
    }

    return () => {
        const all = rowsOf({ ...opened.subtitles, cues });
        const rows = all.slice(0, MOST_ROWS);
        const hint = say("The file isn't in UTF-8. If letters are wrong, choose others. It is written as UTF-8");
        const isSaved = cues === saved;
        return ui.page(
            say("Times of {name}", { name: item }),
            ui.tabs(
                tool,
                [
                    { value: "move", label: say("Move") },
                    { value: "stretch", label: say("Stretch") },
                    { value: "overlaps", label: say("Overlaps") },
                ],
                (value) => void ([tool, news] = [value, ""]),
            ),
            toolbox(),
            news && ui.note(news),
            !isSaved && ui.note(say("Your changes aren't saved yet"), "warn"),
            opened.isGuessed && lettersField(letters, hint, readAs),
            ui.plain(summary(all)),
            ui.table(columns(), rows, {
                id: "cues",
                total: all.length,
                pick: "many",
                picked: rows.filter(({ number }) => ticked.has(number)),
                change: (picked) => void (ticked = new Set(picked.map(({ number }) => number))),
            }),
            ui.button(say("Undo"), undo, { icon: "undo-2", keys: "Ctrl+Z", off: past.length === 0 }),
            ui.button(say("Save over the file"), saveOver, { danger: true, off: isSaved }),
            ui.button(say("Save beside it"), saveBeside, { main: true, icon: "save", off: isSaved }),
        );
    };
}
