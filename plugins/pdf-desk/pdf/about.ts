// What a PDF says of itself: its title, who wrote it, and which program made it when. It stands in two places, in a
// dictionary and in XMP, and both have to say the same.

import { bareJpeg } from "../picture/jpeg.ts";
import { bareJpeg2000 } from "../picture/jpeg2000.ts";
import type { Draft } from "./draft.ts";
import type { Pdf } from "./file.ts";
import { filtersOf, isCutOff, unpack, unpacked } from "./filters.ts";
import { textBytes, textOf } from "./text.ts";
import {
    dictIn,
    dictOf,
    dictWith,
    isDict,
    isRef,
    isStream,
    isText,
    nameOf,
    resolved,
    streamIn,
    streamOf,
} from "./values.ts";
import type { Dict, Stream, Value } from "./values.ts";
import { objectsFrom } from "./walk.ts";
import { DUBLIN_CORE, escaped, PDF, textsIn, withProperty, XMP, xmlOf, type Property } from "./xmp.ts";

/** What a person can write there. A text that is empty isn't there. */
export interface Words {
    readonly title: string;
    readonly author: string;
    readonly subject: string;
    readonly keywords: string;
}

export interface About extends Words {
    /** The program in which it was written, and the one that made a PDF of that. */
    readonly program: string;
    readonly maker: string;
    readonly created?: Date;
    readonly changed?: Date;
    /** Whether the two places say different things in {@link Words}, as a program has changed only one of them. */
    readonly isMixed: boolean;
}

/** How XMP holds a text: by itself, in a list of all languages, or as one of several, with or without an order. */
type Shape = "text" | "Alt" | "Seq" | "Bag";

/** Where something stands: its key in the dictionary, and its properties in XMP. */
interface Place {
    readonly key: string;
    readonly inXmp: readonly (Property & { readonly shape: Shape })[];
}

const PLACES: Record<Exclude<keyof About, "isMixed">, Place> = {
    title: { key: "Title", inXmp: [{ space: DUBLIN_CORE, name: "title", shape: "Alt" }] },
    author: { key: "Author", inXmp: [{ space: DUBLIN_CORE, name: "creator", shape: "Seq" }] },
    subject: { key: "Subject", inXmp: [{ space: DUBLIN_CORE, name: "description", shape: "Alt" }] },
    keywords: {
        key: "Keywords",
        inXmp: [
            { space: PDF, name: "Keywords", shape: "text" },
            { space: DUBLIN_CORE, name: "subject", shape: "Bag" },
        ],
    },
    program: { key: "Creator", inXmp: [{ space: XMP, name: "CreatorTool", shape: "text" }] },
    maker: { key: "Producer", inXmp: [{ space: PDF, name: "Producer", shape: "text" }] },
    created: { key: "CreationDate", inXmp: [{ space: XMP, name: "CreateDate", shape: "text" }] },
    changed: { key: "ModDate", inXmp: [{ space: XMP, name: "ModifyDate", shape: "text" }] },
};

/** What separates several authors or keywords in one text. */
const BETWEEN: Record<Shape, RegExp | undefined> = { text: undefined, Alt: undefined, Seq: /;/, Bag: /[,;]/ };

/** What takes out of a photo all that it says of itself, by the filter that stands for its kind. */
const BARE = new Map([
    ["DCTDecode", bareJpeg],
    ["JPXDecode", bareJpeg2000],
]);

/** What programs keep for themselves all over a file, and what else tells where something in it comes from. */
const TRACES = dictWith({ Metadata: null, PieceInfo: null, LastModified: null });

export async function aboutOf(pdf: Pdf): Promise<About> {
    const info = await dictIn(pdf.trailer, "Info");
    const xml = await xmpIn(pdf.catalog);
    const textsOf = async (what: keyof typeof PLACES) => {
        const { key, inXmp } = PLACES[what];
        const value = await resolved(info?.get(key));
        const texts = inXmp.map((property) => textsIn(xml, property).join("; "));
        return [isText(value) ? textOf(value) : "", ...texts].map((text) => text.trim()).filter(Boolean);
    };
    const said = async (what: keyof typeof PLACES) => (await textsOf(what))[0] ?? "";
    const words = await Promise.all((["title", "author", "subject", "keywords"] as const).map(textsOf));
    return {
        title: await said("title"),
        author: await said("author"),
        subject: await said("subject"),
        keywords: await said("keywords"),
        program: await said("program"),
        maker: await said("maker"),
        created: momentIn(await said("created")),
        changed: momentIn(await said("changed")),
        isMixed: words.some((texts) => new Set(texts).size > 1),
    };
}

/** Has a document say these `words` of itself, and that it was changed `now`. What isn't among them stays as it was. */
export async function changeAbout(draft: Draft, words: ReadonlyMap<keyof Words, string>, now: Date): Promise<void> {
    const moment = now.toISOString();
    const info: Dict = new Map();
    for (const [what, text] of words) info.set(PLACES[what].key, text ? textBytes(text) : null);
    info.set(PLACES.changed.key, textBytes(`D:${moment.replace(/[-:T]|\.\d+/g, "")}`));
    const held = draft.trailer.get("Info") ?? null;
    if (isRef(held)) await draft.edit(held, info);
    else draft.trailer.set("Info", draft.add(info));

    const root = await dictIn(draft.trailer, "Root");
    const metadata = root?.get("Metadata") ?? null;
    let xml = await xmpIn(root);
    // Every reader looks into the dictionary, so a file without XMP does without it.
    if (!isRef(metadata) || !xml) return;
    for (const [what, text] of new Map<keyof typeof PLACES, string>([...words, ["changed", moment]])) {
        for (const property of PLACES[what].inXmp)
            xml = withProperty(xml, property, text ? elementOf(property, text) : undefined);
    }
    const dict = (await dictOf(metadata)) ?? new Map<string, Value>();
    draft.set(metadata, streamOf(dict, new TextEncoder().encode(xml)));
}

/** Has a document say nothing of itself, and neither anything in it, such as a picture. */
export async function dropAbout(draft: Draft): Promise<void> {
    draft.trailer.delete("Info");
    draft.id = draft.version;
    for await (const [ref, value] of objectsFrom(draft, draft.trailer)) {
        const photo = isStream(value) && (await barePhoto(value));
        if (photo) draft.set(ref, photo);
        const dict = isStream(value) ? value.dict : value;
        if (isDict(dict) && [...TRACES.keys()].some((key) => dict.has(key))) await draft.edit(ref, TRACES);
    }
}

/**
 * The photo in `stream` without what a camera and other programs have written into it. It is made again when the file
 * is written, as there can be more of them than there is memory for.
 */
async function barePhoto(stream: Stream): Promise<Stream | undefined> {
    const filters = await filtersOf(stream.dict);
    const last = filters.at(-1);
    const bare = BARE.get(last?.name ?? "");
    if (!last || !bare) return undefined;
    const { bytes, left } = await unpack(stream);
    // Of a photo that was unpacked up to the limit, this can be only the beginning.
    if (left.length > 1 || (left.length < filters.length && isCutOff(bytes))) return undefined;
    const { length } = bare(bytes);
    const changes = dictWith({ Filter: nameOf(last.name), DecodeParms: last.options ?? null });
    const parts = async function* () {
        yield bare((await unpack(stream)).bytes);
    };
    return { dict: new Map([...stream.dict, ...changes]), size: async () => length, parts };
}

/** What stands in XMP, or an empty text when there is none. */
async function xmpIn(catalog: Dict | undefined): Promise<string> {
    const stream = await streamIn(catalog, "Metadata");
    const bytes = stream && (await unpacked(stream));
    return bytes ? xmlOf(bytes) : "";
}

/** What writes `text` as an element of XMP. */
function elementOf({ name, shape }: { name: string; shape: Shape }, text: string): (rdf: string) => string {
    const separator = BETWEEN[shape];
    const texts = separator ? text.split(separator).flatMap((part) => part.trim() || []) : [text];
    return (rdf) => {
        const language = shape === "Alt" ? ' xml:lang="x-default"' : "";
        const items = texts.map((item) => `<${rdf}:li${language}>${escaped(item)}</${rdf}:li>`).join("");
        const inside = shape === "text" ? escaped(text) : `<${rdf}:${shape}>${items}</${rdf}:${shape}>`;
        return `<own:${name}>${inside}</own:${name}>`;
    };
}

/** A moment as PDF has it, `D:20261223140506+09'00'`, or XMP, `2026-12-23T14:05:06+09:00`. All behind the year can be missing. */
function momentIn(text: string): Date | undefined {
    const parts =
        /^(?:D:)?(\d{4})-?(\d\d)?-?(\d\d)?T?(\d\d)?:?(\d\d)?:?(\d\d)?(?:\.\d+)?([-+Z])?(\d\d)?[':]?(\d\d)?/.exec(text);
    if (!parts) return undefined;
    const [, year, month = "01", day = "01", hour = "00", minute = "00", second = "00", sign = "", ...offset] = parts;
    const [hours = "00", minutes = "00"] = offset;
    // Without a sign it is the time where it is read.
    const zone = sign === "+" || sign === "-" ? `${sign}${hours}:${minutes}` : sign;
    const moment = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${zone}`);
    return Number.isNaN(moment.getTime()) ? undefined : moment;
}
