// The list "Get more": what a search finds, and before one a few programs worth having.

import { isForPerson, ui, type Content } from "glint";
import { installButton, markOf, sourceOf } from "./alike.ts";
import type { Desk } from "./desk.ts";
import { look } from "./look.ts";
import { menuOf } from "./menu.ts";
import { PICKS } from "./picks.ts";
import type { Manager, Program } from "./program.ts";
import { scoop } from "./scoop.ts";
import { MOST_FOUND, winget } from "./winget.ts";
import { say } from "./words.ts";
import { installing } from "./work.ts";

/** One of the programs worth having. */
interface Pick extends Program {
    kind: string;
    use: string;
}

/** What was found for some words. */
interface Found {
    words: string;
    programs: Program[];
    /** Whether Scoop has looked, too, which takes it a while. */
    isWhole: boolean;
    /** Why winget or Scoop couldn't look. */
    troubles: string[];
}

const picks = PICKS.flatMap(({ kind, programs }) =>
    Object.entries(programs).map(([id, [name, use]]): Pick => {
        return { manager: "winget", id, name, version: "", source: "winget", kind, use };
    }),
);

export function more(desk: Desk): () => Content {
    const { stock } = desk;
    let words = "";
    let found: Found | undefined;
    let ticked: Program[] = [];

    async function search() {
        const wanted = words.trim();
        ticked = [];
        found = undefined;
        if (!wanted) return;
        await desk.progress(say("Looking for “{words}”", { words: wanted }));
        const begun: Found = { words: wanted, programs: [], isWhole: stock.scoop.isMissing, troubles: [] };
        if (!stock.winget.isMissing) await searchIn(winget, begun);
        found = begun;
        if (!found.isWhole) desk.inBackground(searchInScoop(found));
    }

    async function searchInScoop(found: Found) {
        await searchIn(scoop, found);
        found.isWhole = true;
        desk.redraw();
    }

    /** Has `manager` look, too. One that fails doesn't stop the other. */
    async function searchIn(manager: Manager, found: Found) {
        try {
            found.programs.push(...(await manager.find(found.words)));
        } catch (error) {
            if (!isForPerson(error)) throw error;
            found.troubles.push(error.message);
        }
    }

    function clear() {
        words = "";
        ticked = [];
        found = undefined;
    }

    const mark = (program: Program) => markOf(stock, program);
    const options = () =>
        ({
            pick: "many",
            change: (programs: Program[]) => void (ticked = programs),
            open: (program: Program) => look(desk, program),
            menu: menuOf(desk),
        }) as const;

    const results = ({ words, programs, isWhole, troubles }: Found): Content => [
        !isWhole && ui.progress(say("Scoop is still looking")),
        troubles.map((trouble) => ui.note(trouble, "bad")),
        isWhole &&
            programs.length + troubles.length === 0 &&
            ui.note(say("Nothing was found for “{words}”", { words })),
        programs.filter(({ manager }) => manager === "winget").length >= MOST_FOUND &&
            ui.text(say("There are more than these. Another word finds fewer.")),
        programs.length > 0 &&
            ui.table<Program>(
                [
                    { title: say("Program"), value: "name" },
                    { title: say("Version"), value: "version" },
                    { title: say("From"), value: sourceOf },
                    { title: "", value: mark },
                ],
                programs,
                { ...options(), id: "found", picked: ticked },
            ),
    ];

    const worthHaving = (): Content => [
        ui.text(say("Programs worth having. They are free, and so is their code.")),
        ui.table<Pick>(
            [
                { title: say("Program"), value: "name" },
                { title: say("What it is for"), value: ({ use }) => say(use) },
                { title: "", value: mark },
            ],
            picks,
            {
                ...options(),
                id: "picks",
                picked: picks.filter((pick) => ticked.includes(pick)),
                group: ({ kind }) => say(kind),
            },
        ),
    ];

    return () => {
        const wanted = ticked.filter((program) => !stock.here(program));
        return [
            ui.input(say("Look for"), words, {
                placeholder: say("A name, or what it is for"),
                change: (text) => void (words = text),
            }),
            ui.button(say("Search"), search, { main: true, icon: "search" }),
            found && ui.button(say("Clear"), clear, { icon: "x" }),
            found ? results(found) : worthHaving(),
            installButton(wanted.length, () => desk.start(wanted.map(installing))),
        ];
    };
}
