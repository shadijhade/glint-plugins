// "Split…": makes several files of one, by numbers of pages, by its bookmarks, or by ranges that the person types.

import { ui, type Call, type View } from "glint";
import { documentOf } from "../pdf/document.ts";
import type { Pdf } from "../pdf/file.ts";
import { bookmarksOf } from "../pdf/outline.ts";
import { say } from "../words.ts";
import { openAll, plainName, writeDraft } from "./files.ts";
import { depthOf, levelsNeeded, partsByBookmarks, partsByRanges, rangesOfEach, type Part } from "./parts.ts";
import { rangesIn, rangesOf } from "./ranges.ts";

type Way = "each" | "count" | "bookmarks" | "ranges";

export async function split({ items, progress, notify }: Call): Promise<View> {
    const { pdfs, notes } = await openAll(items, progress);
    const bookmarks = new Map(await Promise.all(pdfs.map(async (pdf) => [pdf, await bookmarksOf(pdf)] as const)));
    const deepest = Math.max(...[...bookmarks.values()].map(depthOf));
    let way: Way = "each";
    let count = 10;
    let levels = Math.max(...[...bookmarks].map(([pdf, own]) => levelsNeeded(pdf, own)));
    let typed = "";

    /** The files that come of `pdf`, and what is wrong with the ranges for it. */
    function partsOf(pdf: Pdf): { parts: Part[]; problem?: string } {
        switch (way) {
            case "each":
                return { parts: partsByRanges(pdf, rangesOfEach(pdf, 1)) };
            case "count":
                return { parts: partsByRanges(pdf, rangesOfEach(pdf, count)) };
            case "bookmarks":
                return { parts: partsByBookmarks(pdf, bookmarks.get(pdf) ?? [], levels) };
            case "ranges": {
                const { ranges, problem } = rangesIn(typed, pdf.pages.length);
                return { parts: partsByRanges(pdf, ranges), problem };
            }
        }
    }

    async function make(parts: readonly Part[]) {
        let done = 0;
        for (const [pdf, own] of Map.groupBy(parts, (part) => part.pdf)) {
            const name = plainName(say("{name} (split)", { name: pdf.item.stem }));
            const folder = await pdf.item.beside(name).makeFolder();
            for (const { name, pages } of own) {
                const draft = await documentOf(pages.map((page) => ({ page, turn: 0 })));
                await writeDraft(draft, folder.inside(name), [pdf.item], () => progress(done, parts.length, name));
                done += 1;
            }
        }
        notify(say("{n} files are written", { n: done }));
    }

    const ways: { value: Way; label: string }[] = [
        { value: "each", label: say("Each page by itself") },
        { value: "count", label: say("Every so many pages") },
        ...(deepest ? [{ value: "bookmarks" as const, label: say("At the bookmarks") }] : []),
        { value: "ranges", label: say("The pages I type") },
    ];

    return () => {
        const planned = pdfs.map(partsOf);
        const parts = planned.flatMap((file) => file.parts);
        const problems = new Set(planned.flatMap(({ problem }) => problem ?? []));
        return ui.page(
            say("Split"),
            notes,
            ui.choice(say("How"), way, ways, { change: (to) => void (way = to) }),
            way === "count" &&
                ui.number(say("Pages in each file"), count, { min: 1, change: (to) => void (count = to || 1) }),
            way === "bookmarks" &&
                deepest > 1 &&
                ui.slider(say("Levels of bookmarks"), levels, {
                    min: 1,
                    max: deepest,
                    change: (to) => void (levels = to),
                }),
            way === "ranges" &&
                ui.input(say("Pages"), typed, {
                    placeholder: "1-3, 5, 8-",
                    hint: say("Each part between commas is a file of its own"),
                    change: (to) => void (typed = to),
                }),
            [...problems].map((problem) => ui.note(problem, "warn")),
            ui.table<Part>(
                [
                    { title: say("New file"), value: "name" },
                    { title: say("Pages"), value: ({ pages }) => rangesOf(pages.map(({ number }) => number)) },
                ],
                parts,
                pdfs.length > 1 ? { group: ({ pdf }) => pdf.item.name } : {},
            ),
            ui.button(say("Make {n} files", { n: parts.length }), () => make(parts), {
                main: true,
                closes: true,
                off: !parts.length || problems.size > 0,
            }),
        );
    };
}
