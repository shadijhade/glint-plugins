// What can be known of a message without reading all of it, for the columns and for folders with thousands of files.

import type { Item } from "glint";
import { BLOCK, MOST_BORDERS, scanBlock } from "../boxes/scan.ts";
import { sourceIn } from "../bytes/source.ts";
import { isCompound } from "../outlook/compound.ts";
import { glimpseIn } from "../outlook/message.ts";
import { openMsg } from "../outlook/msg.ts";
import { isTnef } from "../outlook/tnef.ts";
import { type Border, borderOf, type Count, countBehind } from "./count.ts";
import { type Head, headIn } from "./head.ts";
import type { Message } from "./message.ts";
import { openMessage, withoutFrame } from "./open.ts";
import { namesOf, type Summary, summaryIn } from "./summary.ts";

export interface Glimpse {
    readonly summary: Summary;
    /** Counts the files in it. For that more of the message has to be read. */
    readonly count: () => Promise<Count>;
}

/** Nearly all heads are shorter than the first of these, and none is longer than the second. */
const START = 2 ** 15;
const LONGEST = 2 ** 20;

/** It is nothing for a file that is no message. */
export async function glimpseOf(item: Item): Promise<Glimpse | undefined> {
    const start = await item.bytes(0, START);
    if (isCompound(start)) return glimpseIn(await openMsg(sourceIn(item)));
    if (isTnef(start) || item.type === "p7m") return glimpseFrom(await openMessage(item));
    const message = withoutFrame(start);
    const { head: first, body } = headIn(message);
    const goesOn = body === message.length && item.size > START;
    const head = goesOn ? headIn(withoutFrame(await item.bytes(0, LONGEST))).head : first;
    return head.fields.length > 0 ? { summary: summaryIn(head), count: () => countIn(item, head) } : undefined;
}

/** What there is to know of a message that had to be read as a whole. */
function glimpseFrom({ subject, from, to, sent, attachments }: Message): Glimpse {
    const files = attachments.filter(({ isInText }) => !isInText).length;
    const summary = {
        subject,
        from: namesOf(from),
        to: namesOf(to),
        address: from[0]?.address ?? "",
        sent: sent?.time,
        labels: "",
    };
    return { summary, count: () => Promise.resolve({ files, pictures: attachments.length - files }) };
}

async function countIn(item: Item, head: Head): Promise<Count> {
    let borders: Border[] = [borderOf(head)];
    for (let from = 0; from < item.size && borders.length < MOST_BORDERS; from += BLOCK) {
        const { before, messages } = await scanBlock(item, from, Math.min(from + BLOCK, item.size));
        // What would be the head of another message in a mailbox belongs to the text here.
        borders = [borders, before, ...messages.map(({ borders }) => borders.slice(1))].flat();
    }
    return countBehind(borders);
}
