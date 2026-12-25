// HEIC and AVIF: a file of items, each of them a picture or what there is to say of it. Nothing is moved in such a
// file, as every place in it counts from its beginning.

import { integerAt, integerBytes, joined, toBytes, type Bytes } from "./bytes.ts";
import { boxesIn, boxIn, cursorIn, type Box } from "./boxes.ts";
import { beside, blank, cut, damaged, type Edit } from "./edit.ts";
import { exifIn, type Exif } from "./exif.ts";
import type { Found, Look } from "./found.ts";
import { itemsIn, type Note } from "./items.ts";
import { smallExif } from "./small-exif.ts";
import { PART, partOf, type Source } from "./source.ts";

/** The boxes that a file needs, and that of a video that a phone took. Others are there for whatever a program wants. */
const NEEDED = ["ftyp", "meta", "moov", "mdat", "free"];
const VIDEO = "mpvd";

/** XMP that says nothing. */
const NO_XMP =
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>';

/** The beginning of EXIF, behind which zeros say nothing. Some programs open no picture whose EXIF hasn't got it. */
const NO_EXIF = joined([integerBytes(0, 4), toBytes("MM"), integerBytes(42, 2), integerBytes(8, 4)]);

export async function readHeic(source: Source): Promise<Found | undefined> {
    const type = await boxIn(source, "ftyp");
    const meta = type?.at === 0 ? await boxIn(source, "meta") : undefined;
    if (!type || !meta) return undefined;
    // Many boxes begin with four bytes that say of which version they are.
    const about = partOf(meta.body, 4);
    const { notes, others } = await itemsIn(source, about);
    const { exif, xmp, unread } = await saidIn(notes);
    let end = 0;
    for await (const { name, at, length, body } of boxesIn(source)) {
        if (![...NEEDED, VIDEO].includes(name)) unread.push(body);
        end = at + length;
    }
    // In a damaged file, something else can stand where a box should begin.
    if (end < source.size) unread.push(partOf(source, end));
    const pictures = await propertiesOfPicture(about);
    const has = async (name: string) => {
        const box = pictures.find((property) => property.name === name);
        return box && cursorIn(box.body);
    };
    const video = await boxIn(source, VIDEO);
    const size = await has("ispe");
    const turn = await has("irot");
    size?.number(4);
    return {
        format: (await cursorIn(type.body)).name().startsWith("avi") ? "AVIF" : "HEIC",
        size: size && { width: size.number(4), height: size.number(4) },
        isOnItsSide: turn !== undefined && turn.number(1) % 2 === 1,
        exif,
        xmp,
        iptc: [],
        profile: await profileIn(pictures),
        texts: [],
        unread,
        behind: video && (async () => video.body),
        bare: async (look) => [...(await otherBoxes(source)), ...notes.flatMap((note) => bareNote(note, look))],
        sealed: async (edits) => beside(edits, others),
    };
}

/** Reads the notes. One that is in several pieces can't be read here. */
async function saidIn(notes: readonly Note[]): Promise<{ exif: Exif[]; xmp: Source[]; unread: Source[] }> {
    const exif: Exif[] = [];
    const xmp: Source[] = [];
    const unread: Source[] = [];
    for (const { isExif, pieces } of notes) {
        const [whole] = pieces.length === 1 ? pieces : [];
        const found = isExif && whole ? await exifInNote(whole) : undefined;
        if (found) exif.push(found);
        else if (!isExif && whole) xmp.push(whole);
        // What was taken out of a file has left pieces there that say nothing.
        else for (const piece of pieces) if (!saysNothing(await piece.read(0, PART))) unread.push(piece);
    }
    return { exif, xmp, unread };
}

const saysNothing = (piece: Bytes): boolean =>
    !piece.some(Boolean) || piece.every((byte, at) => byte === (NO_EXIF[at] ?? 0));

/** EXIF begins here with a number that says how many bytes there are before it. */
async function exifInNote(note: Source): Promise<Exif | undefined> {
    const before = integerAt(await note.read(0, 4), 0, 4);
    return exifIn(partOf(note, 4 + before));
}

/** What the file says of the item that is its picture: boxes with its size, its turn and its colors. */
async function propertiesOfPicture(about: Source): Promise<Box[]> {
    const [first, all] = [await boxIn(about, "pitm"), await boxIn(about, "iprp")];
    const [list, uses] = all ? [await boxIn(all.body, "ipco"), await boxIn(all.body, "ipma")] : [];
    if (!first || !list || !uses) return [];
    const picture = await cursorIn(first.body);
    const number = picture.number(picture.number(4) >> 24 ? 4 : 2);
    const properties: Box[] = [];
    for await (const property of boxesIn(list.body)) properties.push(property);
    const next = await cursorIn(uses.body);
    const [version, flags] = [next.number(1), next.number(3)];
    const count = Math.min(next.number(4), uses.length);
    for (let item = 0; item < count; item += 1) {
        const owner = next.number(version ? 4 : 2);
        // The first bit of each number says whether a program has to know the property.
        const used = Array.from({ length: next.number(1) }, () =>
            flags & 1 ? next.number(2) & 0x7fff : next.number(1) & 0x7f,
        );
        if (owner === number) return used.flatMap((at) => properties[at - 1] ?? []);
    }
    return [];
}

/** What the colors are exactly, if the file has that as ICC and not only as a number. */
async function profileIn(properties: readonly Box[]): Promise<Bytes | undefined> {
    for (const { name, body } of properties) {
        const kind = name === "colr" ? (await cursorIn(partOf(body, 0, 4))).name() : "";
        if (kind === "prof" || kind === "rICC") return body.read(4, body.size);
    }
    return undefined;
}

const emptied = ({ start, size }: Source): Edit => blank(start, size);

/** Nothing in place of a note, but for the little of EXIF that says how the picture looks. */
function bareNote({ isExif, pieces }: Note, look: Look): Edit[] {
    const [{ start, size }] = pieces;
    const left = isExif ? joined([integerBytes(0, 4), smallExif(look)]) : toBytes(NO_XMP);
    const hasRoom = pieces.length === 1 && left.length <= size;
    const data = new Uint8Array(size).fill(isExif || !hasRoom ? 0 : 0x20);
    if (hasRoom) data.set(left);
    else if (isExif && size >= NO_EXIF.length) data.set(NO_EXIF);
    return [{ at: start, length: size, data }, ...pieces.slice(1).map(emptied)];
}

/** Takes out the boxes that the picture doesn't need: those at the end of the file, and what is in all others. */
async function otherBoxes(source: Source): Promise<Edit[]> {
    const edits: Edit[] = [];
    let [end, last] = [0, 0];
    for await (const { name, at, length, body } of boxesIn(source)) {
        last = at + length;
        if (NEEDED.includes(name)) end = last;
        // With this name, a box is only there to fill the space.
        else edits.push({ at: at + 4, length: 4, data: toBytes("free") }, blank(body.start, body.size));
    }
    // The pixels can be in a box behind one whose length is wrong.
    if (last !== source.size) throw damaged();
    return [...edits.filter(({ at }) => at < end), cut(end, source.size - end)];
}
