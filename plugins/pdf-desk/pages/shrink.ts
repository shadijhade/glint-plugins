// Makes a document smaller: what nobody sees goes, and what is left is packed as tightly as it can be.

import { gathered } from "../pdf/bytes.ts";
import type { Draft } from "../pdf/draft.ts";
import { drawnSizes, type Drawn } from "../pdf/drawn.ts";
import { repacked } from "../pdf/filters.ts";
import { mergeSame } from "../pdf/same.ts";
import { dictWith, isDict, isRef, isStream, nameIn, RefMap } from "../pdf/values.ts";
import type { Dict, Ref, Stream, Value } from "../pdf/values.ts";
import { objectsFrom } from "../pdf/walk.ts";
import { smallerPicture, type Wishes } from "../picture/smaller.ts";

/** What the person can't see or use: small pictures of the pages, and what the program that made it has kept for itself. */
const UNSEEN = dictWith({ Thumb: null, PieceInfo: null });

/** How many streams are looked after at once. Glint has several processors for the pictures. */
const AT_ONCE = 4;

/** How many bytes of new streams are kept in memory. Those above that are made once more when the file is written. */
const MOST_KEPT = 128 << 20;

/** A picture that doesn't look quite as before: how it was, and how it is. */
export interface Change {
    readonly before: Stream;
    readonly after: Stream;
}

/**
 * Makes `draft` smaller, whose pages are these. Without `wishes`, nothing is done that one could see, and the pictures
 * stay as they are. It calls `pause` again and again. It gives the picture that has lost the most bytes, if one has
 * been changed.
 */
export async function shrink(
    draft: Draft,
    pages: readonly Ref[],
    wishes: Wishes | undefined,
    pause: (done: number, of: number) => Promise<void>,
): Promise<Change | undefined> {
    for await (const [ref, value] of objectsFrom(draft, draft.trailer)) await dropUnseen(ref, value, draft);
    await mergeSame(draft);
    const drawn = wishes ? await drawnSizes(draft, pages, () => pause(0, 1)) : new RefMap<Drawn>();
    const { streams, masks } = await streamsIn(draft);
    let most = 0;
    let change: Change | undefined;
    let [done, kept] = [0, 0];

    async function improve([ref, before]: readonly [Ref, Stream]) {
        await pause(done, streams.length);
        const isPicture = (await nameIn(before.dict, "Subtype")) === "Image" && !masks.get(ref);
        const picture = async () => (isPicture && wishes ? smallerPicture(before, drawn.get(ref), wishes) : undefined);
        const changed = await picture();
        const after = changed ?? (await repacked(before));
        done += 1;
        if (!after) return;
        const size = await after.size();
        kept += size;
        draft.set(
            ref,
            kept < MOST_KEPT ? after : madeAgain(after.dict, size, changed ? picture : () => repacked(before)),
        );
        const saved = (await before.size()) - size;
        if (!changed || saved <= most) return;
        most = saved;
        change = { before, after };
    }

    await inTurns(streams, AT_ONCE, improve);
    return change;
}

async function dropUnseen(ref: Ref, value: Value, draft: Draft): Promise<void> {
    const dict = isStream(value) ? value.dict : value;
    if (isDict(dict) && [...UNSEEN.keys()].some((key) => dict.has(key))) await draft.edit(ref, UNSEEN);
}

/** All streams of a document, and which of them say of pictures where one can see through them. */
async function streamsIn(draft: Draft): Promise<{ streams: [ref: Ref, stream: Stream][]; masks: RefMap<true> }> {
    const streams: [ref: Ref, stream: Stream][] = [];
    const masks = new RefMap<true>();
    for await (const [ref, value] of objectsFrom(draft, draft.trailer)) {
        if (!isStream(value)) continue;
        streams.push([ref, value]);
        const mask = value.dict.get("SMask") ?? null;
        const place = isRef(mask) ? draft.placeOf(mask) : undefined;
        if (place) masks.set(place, true);
    }
    return { streams, masks };
}

/** A stream that isn't kept: `make` makes it again whenever its bytes are needed. */
function madeAgain(dict: Dict, size: number, make: () => Promise<Stream | undefined>): Stream {
    async function* parts() {
        const stream = await make();
        if (stream) yield gathered(stream.parts());
    }
    return { dict, size: async () => size, parts };
}

/** Does `work` with all `things`, with so many of them at once. */
async function inTurns<Thing>(
    things: readonly Thing[],
    most: number,
    work: (thing: Thing) => Promise<void>,
): Promise<void> {
    const left = things.values();
    const worker = async () => {
        for (const thing of left) await work(thing);
    };
    await Promise.all(Array.from({ length: most }, worker));
}
