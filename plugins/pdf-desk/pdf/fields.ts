// The fields of a form. They hang on a tree of their own, beside the pages that they are drawn on.

import type { Draft } from "./draft.ts";
import type { Pdf } from "./file.ts";
import { oncePer } from "./memory.ts";
import { textBytes, textOf } from "./text.ts";
import { dictIn, dictOf, dictWith, isRef, listIn, nameIn, RefMap, resolved, textIn } from "./values.ts";
import type { Dict, Ref, Value } from "./values.ts";

/** What a form says of how its fields look. It counts for those that say nothing of it themselves. */
const LOOKS = ["DA", "Q"];

/** The fields in which somebody signed the file. */
export const signedFields = oncePer(async (pdf: Pdf): Promise<readonly Ref[]> => {
    const signed: Ref[] = [];
    for await (const [ref, dict] of fieldsBelow(await fieldsAbove(pdf))) {
        // The kind of a field can stand in the one above it. But of all values only a signature is a dictionary.
        const isSignature = (await nameIn(dict, "FT")) === "Sig" || (await dictIn(dict, "V"));
        if (isSignature && dict.get("V")) signed.push(ref);
    }
    return signed;
});

/** The form of several files together, with the fields that are still drawn on a page. There can be none left. */
export async function joinedForm(pdfs: readonly Pdf[], draft: Draft, drawn: RefMap<true>): Promise<Dict | undefined> {
    const form: Dict = new Map();
    const fonts: Dict = new Map();
    const fields: Ref[] = [];
    const order: Value[] = [];
    const names = new Set<string>();
    for (const pdf of pdfs) {
        const own = await dictIn(pdf.catalog, "AcroForm");
        const left = await fieldsLeft(await fieldsAbove(pdf), draft, drawn);
        if (!left.length) continue;
        for (const field of left) await nameApart(field, draft, names);
        fields.push(...left);
        order.push(...(await listIn(own, "CO")).filter((ref) => isRef(ref) && draft.placeOf(ref)));
        const looks: Dict = new Map([...(own ?? [])].filter(([key]) => LOOKS.includes(key)));
        // Beside those of other files, fields have to say it themselves.
        if (pdfs.length > 1) await addLooks(left, looks, draft);
        else for (const [key, look] of looks) form.set(key, look);
        // One file with fields that the reader has to draw is enough.
        if ((await resolved(own?.get("NeedAppearances"))) === true) form.set("NeedAppearances", true);
        await addResources(fonts, await dictIn(own, "DR"));
    }
    if (!fields.length) return undefined;
    return new Map([...form, ["Fields", fields], ["CO", order.length ? order : null], ["DR", fonts]]);
}

/** The fields that have no other above them. */
async function fieldsAbove(pdf: Pdf): Promise<Ref[]> {
    return (await listIn(await dictIn(pdf.catalog, "AcroForm"), "Fields")).filter(isRef);
}

/** All fields from `refs` on down, and the places where they are drawn, which hang on the same tree. */
async function* fieldsBelow(refs: Ref[], seen = new RefMap<true>()): AsyncGenerator<[ref: Ref, dict: Dict]> {
    for (const ref of refs) {
        const dict = seen.get(ref) ? undefined : await dictOf(ref);
        if (!dict) continue;
        seen.set(ref, true);
        yield [ref, dict];
        yield* fieldsBelow((await listIn(dict, "Kids")).filter(isRef), seen);
    }
}

/** Those of `refs` that are drawn somewhere, or have one below them that is. The others are taken out of the document. */
async function fieldsLeft(refs: Ref[], draft: Draft, drawn: RefMap<true>, seen = new RefMap<true>()): Promise<Ref[]> {
    const left: Ref[] = [];
    for (const ref of refs) {
        if (seen.get(ref)) continue;
        seen.set(ref, true);
        const below = (await listIn(await dictOf(ref), "Kids")).filter(isRef);
        const kids = await fieldsLeft(below, draft, drawn, seen);
        if (kids.length || drawn.get(ref)) left.push(ref);
        else draft.set(ref, null);
        if (kids.length < below.length && kids.length) await draft.edit(ref, dictWith({ Kids: kids }));
    }
    return left;
}

/** Gives a field another name if one of another file has the same. They would be one field otherwise, with one value. */
async function nameApart(ref: Ref, draft: Draft, names: Set<string>): Promise<void> {
    const name = textOf((await textIn(await dictOf(ref), "T")) ?? new Uint8Array());
    if (!name) return;
    let apart = name;
    for (let number = 2; names.has(apart); number += 1) apart = `${name} (${number})`;
    names.add(apart);
    if (apart !== name) await draft.edit(ref, dictWith({ T: textBytes(apart) }));
}

/** Has `fields` say these `looks` themselves, where they don't have some of their own. */
async function addLooks(fields: readonly Ref[], looks: Dict, draft: Draft): Promise<void> {
    for (const field of fields) {
        const own = await dictOf(await draft.valueOf(field));
        draft.set(field, new Map([...looks, ...(own ?? [])]));
    }
}

/** Adds the fonts and the like that a form has for its fields. Of two with the same name the first counts. */
async function addResources(all: Dict, own: Dict | undefined): Promise<void> {
    for (const [kind, value] of own ?? []) {
        const [has, more] = [all.get(kind), await resolved(value)];
        if (has instanceof Map && more instanceof Map) all.set(kind, new Map([...more, ...has]));
        else if (!has) all.set(kind, more);
    }
}
