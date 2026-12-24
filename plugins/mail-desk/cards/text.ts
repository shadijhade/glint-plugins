// What an event says, with the pages that belong to it.

import { readHtml } from "../html/read.ts";
import { treeOf } from "../html/tree.ts";
import type { Block } from "../text/blocks.ts";
import { linkTo } from "../text/links.ts";
import { readPlain } from "../text/plain.ts";
import type { CalendarEvent } from "./calendar.ts";

export function textOf({ text, links }: CalendarEvent): Block[] {
    const pages = new Set(links.flatMap((link) => linkTo(link) ?? []));
    const paragraphs = Array.from(pages, (link): Block => ({ kind: "paragraph", spans: [{ text: link, link }] }));
    return [...(isHtml(text) ? readHtml(treeOf(withBreaks(text)), () => false) : readPlain(text)), ...paragraphs];
}

/** Google writes HTML into its calendars. */
const isHtml = (text: string): boolean => /<\/?(a|b|br|div|html-blob|i|li|p|span|u|ul)\b[^<>]*>/i.test(text);

/** Where only words are marked, the lines end as in a plain text. */
const withBreaks = (html: string): string => (/<(br|p|div)\b/i.test(html) ? html : html.replaceAll("\n", "<br>"));
