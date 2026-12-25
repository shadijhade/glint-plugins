// How large the pictures of a document are on its pages. A picture needs no more pixels than one can see there.

import type { Bytes } from "./bytes.ts";
import { contentOf } from "./content.ts";
import type { Draft } from "./draft.ts";
import { unpacked } from "./filters.ts";
import { isSpace, isWord, read, type Cursor } from "./parse.ts";
import {
    dictIn,
    dictOf,
    isName,
    isNumber,
    isRef,
    isStream,
    listIn,
    nameIn,
    numberIn,
    numbersIn,
    RefMap,
} from "./values.ts";
import type { Dict, Ref, Stream, Value } from "./values.ts";
import { objectsFrom } from "./walk.ts";

/** How wide and high something is, in points, of which 72 are an inch. */
export interface Drawn {
    readonly width: number;
    readonly height: number;
}

/** What turns and scales all that is drawn: where a step to the right leads, and one up. How it is moved is no matter here. */
type Scale = readonly [rightX: number, rightY: number, upX: number, upY: number];

/** What a page or a part of one draws, and with what. */
interface Drawing {
    readonly content: Bytes;
    readonly resources: Dict | undefined;
    readonly scale: Scale;
}

/** What draws in ways that aren't followed here: patterns, masks, and letters that are pictures. */
const ELSEWHERE = ["Pattern", "ExtGState", "Font"];

/** With how many scales a part is followed. In a few parts that draw each other there can be any number of them. */
const MOST_SCALES = 10_000;

/**
 * How large each picture is where it is largest. One that is used in a way that isn't followed here is as large as can
 * be. There is nothing for a picture that isn't on any of the `pages`.
 */
export async function drawnSizes(
    draft: Draft,
    pages: readonly Ref[],
    pause: () => Promise<void>,
): Promise<RefMap<Drawn>> {
    const sizes = new RefMap<Drawn>();
    const elsewhere: Value[] = [];
    // The same part is often on many pages. What it draws there is as large as before when its scale is.
    const seen = new RefMap<Set<string>>();
    // The parts that are followed right now. In a broken file one of them can draw itself, each time a little larger.
    const open = new RefMap<boolean>();

    async function follow({ content, resources, scale }: Drawing): Promise<void> {
        await pause();
        for (const key of ELSEWHERE) elsewhere.push(resources?.get(key) ?? null);
        const things = await dictIn(resources, "XObject");
        if (!things?.size) return;
        for (const { name, scale: own } of drawsIn(content, draft, scale)) {
            const ref = things.get(name) ?? null;
            const place = isRef(ref) && draft.placeOf(ref);
            const thing = place ? await draft.valueOf(place) : null;
            if (!place || !isStream(thing)) continue;
            if ((await nameIn(thing.dict, "Subtype")) === "Image") grow(sizes, place, own);
            else if (!isNew(place, own, seen)) continue;
            else if (open.get(place) || (seen.get(place)?.size ?? 0) > MOST_SCALES) elsewhere.push(place);
            else {
                open.set(place, true);
                await follow(await partOf(thing, own, resources));
                open.set(place, false);
            }
        }
    }

    for (const ref of pages) {
        const page = (await dictOf(await draft.valueOf(ref))) ?? new Map<string, Value>();
        const unit = (await numberIn(page, "UserUnit")) ?? 1;
        const resources = await dictIn(page, "Resources");
        await follow({ content: await contentOf(page), resources, scale: [unit, 0, 0, unit] });
        // The looks of notes, stamps and fields.
        for (const annotation of await listIn(page, "Annots")) {
            elsewhere.push((await dictOf(annotation))?.get("AP") ?? null);
        }
    }
    for await (const [ref] of objectsFrom(draft, elsewhere)) sizes.set(ref, { width: Infinity, height: Infinity });
    return sizes;
}

/** What a content draws by a name, each with its scale. */
function* drawsIn(content: Bytes, home: Draft, scale: Scale): Generator<{ name: string; scale: Scale }> {
    const cursor: Cursor = { bytes: content, at: 0, home };
    const kept: Scale[] = [];
    let now = scale;
    let values: Value[] = [];
    for (let token = read(cursor); token !== undefined; token = read(cursor)) {
        if (!isWord(token)) {
            values.push(token);
            continue;
        }
        const last = values.at(-1) ?? null;
        if (token.word === "q") kept.push(now);
        else if (token.word === "Q") now = kept.pop() ?? now;
        else if (token.word === "cm") now = scaled(values.filter(isNumber), now);
        else if (token.word === "Do" && isName(last)) yield { name: last.name, scale: now };
        else if (token.word === "ID") skipPicture(cursor);
        values = [];
    }
}

/** Goes past the bytes of a picture that stands in the content itself, up to the `EI` behind it. */
function skipPicture(cursor: Cursor): void {
    const { bytes } = cursor;
    const [E, I] = [0x45, 0x49];
    for (let at = bytes.indexOf(E, cursor.at); at >= 0; at = bytes.indexOf(E, at + 1)) {
        const isAlone = isSpace(bytes[at - 1]) && (at + 2 >= bytes.length || isSpace(bytes[at + 2]));
        if (bytes[at + 1] !== I || !isAlone) continue;
        cursor.at = at + 2;
        return;
    }
    cursor.at = bytes.length;
}

/** A form: a part of a page that stands by itself, with resources of its own or those of what draws it. */
async function partOf(form: Stream, scale: Scale, resources: Dict | undefined): Promise<Drawing> {
    return {
        content: (await unpacked(form)) ?? new Uint8Array(),
        resources: (await dictIn(form.dict, "Resources")) ?? resources,
        scale: scaled(await numbersIn(form.dict, "Matrix"), scale),
    };
}

/** `scale` after the one that `matrix` has. */
function scaled([a = 1, b = 0, c = 0, d = 1]: readonly number[], [e, f, g, h]: Scale): Scale {
    return [a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h];
}

/** A picture fills a square whose sides are 1 long. */
function grow(sizes: RefMap<Drawn>, ref: Ref, [rightX, rightY, upX, upY]: Scale): void {
    const { width, height } = sizes.get(ref) ?? { width: 0, height: 0 };
    sizes.set(ref, {
        width: Math.max(width, Math.hypot(rightX, rightY)),
        height: Math.max(height, Math.hypot(upX, upY)),
    });
}

/** Whether nobody has asked for this part with this scale until now. */
function isNew(ref: Ref, scale: Scale, seen: RefMap<Set<string>>): boolean {
    const scales = seen.get(ref) ?? new Set<string>();
    const text = scale.map((number) => number.toPrecision(4)).join(" ");
    if (scales.has(text)) return false;
    seen.set(ref, scales.add(text));
    return true;
}
