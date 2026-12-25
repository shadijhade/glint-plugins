// The items of a HEIC or an AVIF: one box says what each of them is, and another one where its pieces are.

import { boxesIn, boxIn, cursorIn } from "./boxes.ts";
import type { Span } from "./edit.ts";
import { partOf, type Source } from "./source.ts";

/** What there is to say of the picture: EXIF or XMP, and where its pieces are. */
export interface Note {
    readonly isExif: boolean;
    readonly pieces: readonly Source[];
}

export interface Items {
    readonly notes: readonly Note[];
    /** Where the pieces of all others are: of the pictures, and of what belongs to them. */
    readonly others: readonly Span[];
}

/** The boxes that say how a file is made. No item stands in them, but for those in a small box of the second one. */
const FRAME = ["ftyp", "meta", "moov"];

/** Finds the items. `about` is what the box `meta` has behind its version. */
export async function itemsIn(source: Source, about: Source): Promise<Items> {
    const [list, places] = [await boxIn(about, "iinf"), await placesIn(source, about)];
    const notes: Note[] = [];
    // Behind the version, it says in two bytes how many there are, or in four in a newer one.
    const [version] = (await list?.body.read(0, 1)) ?? [];
    for await (const item of list ? boxesIn(list.body, version ? 8 : 6) : []) {
        const next = await cursorIn(item.body);
        const isLong = next.number(4) >= 3 << 24;
        const number = next.number(isLong ? 4 : 2);
        const pieces = places.get(number) ?? [];
        next.number(2);
        const kind = next.name();
        next.text();
        const isXmp = kind === "mime" && next.text() === "application/rdf+xml";
        if ((kind !== "Exif" && !isXmp) || !pieces.length) continue;
        notes.push({ isExif: kind === "Exif", pieces });
        places.delete(number);
    }
    const others = Array.from(places.values()).flat();
    return { notes, others: others.map(({ start, size }) => ({ at: start, length: size })) };
}

/** Where the pieces of each item are, by its number. */
async function placesIn(source: Source, about: Source): Promise<Map<number, Source[]>> {
    const places = new Map<number, Source[]>();
    const box = await boxIn(about, "iloc");
    if (!box) return places;
    const own = await boxIn(about, "idat");
    const next = await cursorIn(box.body);
    const version = next.number(4) >> 24;
    // How many bytes the numbers have that follow.
    const [offsets, lengths] = [next.number(1)].flatMap((both) => [both >> 4, both & 15]);
    const [bases, indexes] = [next.number(1)].flatMap((both) => [both >> 4, both & 15]);
    const numbers = version < 2 ? 2 : 4;
    const count = Math.min(next.number(numbers), box.length);
    for (let item = 0; item < count; item += 1) {
        const number = next.number(numbers);
        // An item is somewhere in the file, or in a box beside this one, or made of others.
        const way = version ? next.number(2) & 15 : 0;
        const file = [source, own?.body][way];
        next.number(2);
        const base = next.number(bases);
        const pieces = Array.from({ length: Math.min(next.number(2), box.length) }, () => {
            if (version) next.number(indexes);
            return [base + next.number(offsets), next.number(lengths)] as const;
        });
        if (file)
            places.set(
                number,
                pieces.map(([at, length]) => partOf(file, at, length)),
            );
    }
    return measured(places, source, own?.body);
}

/**
 * The pieces as they really are. Each is in one box. A length of 0 can mean that a piece is all that is left there, up
 * to the next one. But programs that take a note out of a file also leave it like that, and then another item begins
 * there.
 */
async function measured(
    places: ReadonlyMap<number, readonly Source[]>,
    source: Source,
    own: Source | undefined,
): Promise<Map<number, Source[]>> {
    const boxes = await Array.fromAsync(boxesIn(source));
    const bodies = boxes.flatMap(({ name, body }) => (FRAME.includes(name) ? [] : [body]));
    // In a damaged file, something else can stand where a box should begin.
    const end = boxes.reduce((_, { at, length }) => at + length, 0);
    const parts = [...(own ? [own] : []), ...bodies, partOf(source, end)];
    // Nothing here says where the pictures of a video are, and one of them could be what is left.
    const isVideo = boxes.some(({ name }) => name === "moov");
    const all = Array.from(places.values()).flat();

    function measure({ start, size }: Source): Source[] {
        const isHere = (other: Source) => start >= other.start && start < other.start + other.size;
        const part = parts.find(isHere);
        if (!part) return [];
        if (size) return [partOf(part, start - part.start, size)];
        if (isVideo || all.some(isHere)) return [];
        const next = all.reduce((next, other) => (other.start > start ? Math.min(next, other.start) : next), Infinity);
        return [partOf(part, start - part.start, next - start)];
    }

    return new Map(Array.from(places, ([number, pieces]) => [number, pieces.flatMap(measure)]));
}
