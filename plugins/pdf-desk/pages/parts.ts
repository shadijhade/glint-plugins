// How a PDF is split: which pages come into which file, and what the files are called.

import type { Pdf } from "../pdf/file.ts";
import type { Bookmark } from "../pdf/outline.ts";
import type { Page } from "../pdf/pages.ts";
import { plainName } from "./files.ts";
import { textOf, type Range } from "./ranges.ts";

/** A new file with pages of an old one. */
export interface Part {
    readonly pdf: Pdf;
    readonly name: string;
    readonly pages: readonly Page[];
}

/** The longest title that is taken into the name of a file. */
const MOST_TITLE = 80;

/** Ranges of so many pages each. */
export function rangesOfEach(pdf: Pdf, count: number): Range[] {
    const last = pdf.pages.length;
    return Array.from({ length: Math.ceil(last / count) }, (_, at) => ({
        first: at * count + 1,
        last: Math.min((at + 1) * count, last),
    }));
}

/** A file for each range, with its pages in the name. */
export function partsByRanges(pdf: Pdf, ranges: readonly Range[]): Part[] {
    const digits = String(pdf.pages.length).length;
    return ranges.map((range) => {
        // With zeros before them, the files stand in the order of the pages.
        const pages = textOf(range).replace(/\d+/g, (number) => number.padStart(digits, "0"));
        return { pdf, name: `${pdf.item.stem} ${pages}.pdf`, pages: pdf.pages.slice(range.first - 1, range.last) };
    });
}

/** A file for each bookmark, down to so many levels, with its title as the name. */
export function partsByBookmarks(pdf: Pdf, bookmarks: readonly Bookmark[], levels: number): Part[] {
    const titles = titlesOf(pdf, bookmarks, levels);
    // What stands before the first bookmark, such as a title page, is a part too.
    if (!titles.has(1)) titles.set(1, pdf.item.stem);
    const starts = [...titles].sort(([one], [other]) => one - other);
    const digits = String(starts.length).length;
    return starts.map(([first, title], at) => {
        const last = (starts[at + 1]?.[0] ?? pdf.pages.length + 1) - 1;
        const name = `${`${at + 1}`.padStart(digits, "0")} ${beginningOf(plainName(title))}`.trim();
        return { pdf, name: `${name}.pdf`, pages: pdf.pages.slice(first - 1, last) };
    });
}

/** As much of a title as fits. No emoji and no letter is cut in half: many of them are made of several signs. */
function beginningOf(title: string): string {
    let end = 0;
    for (const { index, segment } of new Intl.Segmenter().segment(title)) {
        if (index + segment.length > MOST_TITLE) break;
        end = index + segment.length;
    }
    return title.slice(0, end).trim();
}

/** The least number of levels with which the bookmarks split a file: often the first has only one, for the whole. */
export function levelsNeeded(pdf: Pdf, bookmarks: readonly Bookmark[]): number {
    const all = depthOf(bookmarks);
    for (let levels = 1; levels < all; levels += 1) if (titlesOf(pdf, bookmarks, levels).size > 1) return levels;
    return all;
}

/** How many levels of bookmarks there are. */
export function depthOf(bookmarks: readonly Bookmark[]): number {
    return bookmarks.length ? 1 + Math.max(...bookmarks.map(({ kids }) => depthOf(kids))) : 0;
}

/** The pages that a bookmark leads to, with its title. Of several for one page the first counts. */
function titlesOf(pdf: Pdf, bookmarks: readonly Bookmark[], levels: number): Map<number, string> {
    const numbers = new Map(pdf.pages.map(({ ref, number }) => [ref.number, number]));
    const titles = new Map<number, string>();
    function visit(below: readonly Bookmark[], level: number) {
        for (const { title, lead, kids } of below) {
            const number = typeof lead === "object" ? numbers.get(lead.page.number) : undefined;
            if (number !== undefined && !titles.has(number)) titles.set(number, title);
            if (level < levels) visit(kids, level + 1);
        }
    }
    visit(bookmarks, 1);
    return titles;
}
