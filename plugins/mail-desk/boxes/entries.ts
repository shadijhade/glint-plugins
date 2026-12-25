// The messages in files and mailboxes, as many as there are: what a list says of them, and where they stand.

import type { Item } from "glint";
import { type Bytes, characters, own, standsAt } from "../bytes/bytes.ts";
import { type Border, type Count, countBehind } from "../mail/count.ts";
import { glimpseOf } from "../mail/glimpse.ts";
import { headIn } from "../mail/head.ts";
import type { Message } from "../mail/message.ts";
import { messageIn, openMessage } from "../mail/open.ts";
import { type Summary, summaryIn } from "../mail/summary.ts";
import { say } from "../words.ts";
import { FROM, fromBox } from "./box.ts";
import { BLOCK, MOST_BORDERS, scanBlock } from "./scan.ts";

/** A message in a list. */
export interface Entry extends Summary, Count {
    /** The file that it is, or the mailbox that it is in. */
    readonly item: Item;
    /** Where it begins in the mailbox. It is missing for a file of its own. */
    readonly at?: number;
    readonly size: number;
}

/** The entry of a file that is a message. */
export async function entryOf(item: Item): Promise<Entry> {
    const glimpse = await glimpseOf(item);
    if (!glimpse) throw new Error(say("There is no message in it"));
    return { item, size: item.size, ...(await glimpse.count()), ...glimpse.summary };
}

export const openEntry = async (entry: Entry): Promise<Message> =>
    entry.at === undefined ? openMessage(entry.item) : messageIn(await bytesOfEntry(entry));

/** What to call it where something is wrong with it. */
export const nameOfEntry = ({ item, at, subject }: Entry): Item | string => (at === undefined ? item : subject);

/** The message as the bytes of a file. */
export async function bytesOfEntry({ item, at, size, sent, subject, address }: Entry): Promise<Bytes> {
    if (at === undefined) return item.bytes();
    const bytes = await item.bytes(at, size + FROM.length);
    const message = fromBox(bytes.subarray(0, size));
    // If a program changed the mailbox since it was read, a part of another message can be there, or all of one.
    const isWhole = standsAt(bytes, FROM, 0) && (bytes.length === size || standsAt(bytes, FROM, size));
    const now = summaryIn(headIn(message).head);
    const isSame = isWhole && now.sent === sent && now.subject === subject && now.address === address;
    if (!isSame) throw new Error(say("There is no message in it"));
    return message;
}

/** The most messages that are kept. Each of them takes 200 to 300 bytes. */
export const MOST_ENTRIES = 500_000;

/** Its mailboxes have the same type as others, and nothing else in common with them. */
const OF_EXPRESS = /^JMF[69]/;

/**
 * Adds the messages of a mailbox to the `entries`, from the last one to the first: programs write new messages at the end,
 * and those are wanted most. `watch` hears again and again how many bytes are done.
 */
export async function addBox(item: Item, entries: Entry[], watch: (done: number) => Promise<void>): Promise<void> {
    if (OF_EXPRESS.test(characters(await item.bytes(0, 4)))) {
        throw new Error(say("It is a mailbox of Outlook Express, which only that program can read"));
    }
    const share = sharing();
    const first = entries.length;
    /** Where the message ends that is looked for, and which of its borders were found in the blocks behind. */
    let end = item.size;
    let rest: Border[] = [];
    for (let to = item.size; to > 0 && entries.length < MOST_ENTRIES; to -= BLOCK) {
        const from = Math.max(0, to - BLOCK);
        const { before, messages } = await scanBlock(item, from, to);
        for (const { at, end: endOfText, summary, borders } of messages.reverse()) {
            if (endOfText !== undefined && endOfText > end) end = takeInner(entries, first, item, endOfText) ?? end;
            entries.push({
                item,
                at,
                size: end - at,
                ...countBehind([...borders, ...rest]),
                subject: own(summary.subject),
                from: share(summary.from),
                to: share(summary.to),
                address: share(summary.address),
                sent: summary.sent,
                labels: share(summary.labels),
            });
            end = at;
            rest = [];
        }
        rest = [...before, ...rest].slice(0, MOST_BORDERS);
        await watch(item.size - from);
    }
}

/**
 * Not all programs mark a line in a text that begins with "From ". Where the head says that the text goes on up to
 * `endOfText`, and it really ends there, no message begins before that. Those that were found are taken out again, and
 * the end of the text is there. The entries of the mailbox begin at `first`, with its last message.
 */
function takeInner(entries: Entry[], first: number, item: Item, endOfText: number): number | undefined {
    const kept = countBefore(entries, first, endOfText);
    const next = kept > first ? (entries[kept - 1].at ?? 0) : item.size;
    // Between two messages there are the end of a line, which some programs don't count, and an empty one.
    if (next - endOfText > 4 || next < endOfText) return undefined;
    entries.length = kept;
    return next;
}

/** How many entries there are up to the last one that doesn't begin before `end`. There can be very many of them. */
function countBefore(entries: readonly Entry[], first: number, end: number): number {
    let [from, to] = [first, entries.length];
    while (from < to) {
        const middle = (from + to) >> 1;
        if ((entries[middle].at ?? 0) >= end) from = middle + 1;
        else to = middle;
    }
    return from;
}

/** Gives the same text for all that are equal, so that a sender is in memory once and not for each message. */
function sharing(): (text: string) => string {
    const known = new Map<string, string>();
    return (text) => {
        const kept = known.get(text) ?? own(text);
        known.set(kept, kept);
        return kept;
    };
}
