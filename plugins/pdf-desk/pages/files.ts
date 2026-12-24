// The files on both ends of a command: the PDFs that the person chose, and the new ones.

import { itemAt, ui, type Block, type Call, type Data, type Item } from "glint";
import type { Draft } from "../pdf/draft.ts";
import { signedFields } from "../pdf/fields.ts";
import { openPdf, Unreadable, type Pdf } from "../pdf/file.ts";
import { written } from "../pdf/write.ts";
import { say } from "../words.ts";

export type Progress = Call["progress"];

export interface Opened {
    readonly pdfs: readonly Pdf[];
    /** What the person should know: which files can't be read, and what a new file won't have. */
    readonly notes: readonly Block[];
}

/** Opens the PDFs among `items`. When none of them can be read, it throws what is wrong with the first. */
export async function openAll(items: readonly Item[], progress: Progress): Promise<Opened> {
    const pdfs: Pdf[] = [];
    const signed: Pdf[] = [];
    const faults: Unreadable[] = [];
    for (const [done, item] of items.entries()) {
        await progress(done, items.length, item.name);
        try {
            const pdf = await openPdf(item);
            pdfs.push(pdf);
            if ((await signedFields(pdf)).length) signed.push(pdf);
        } catch (error) {
            if (!(error instanceof Unreadable)) throw error;
            faults.push(error);
        }
    }
    if (!pdfs.length) throw faults[0];
    const broken = pdfs.filter((pdf) => pdf.isBroken);
    const locked = pdfs.filter((pdf) => pdf.isLocked);
    const notes = [
        ...faults.map(({ message }) => ui.note(message, "bad")),
        ...broken.map(({ item }) =>
            ui.note(say("“{name}” is broken. A new file has only what is left of it", { name: item }), "warn"),
        ),
        ...signed.map(({ item }) =>
            ui.note(say("“{name}” is signed. A new file can't have the signature", { name: item }), "warn"),
        ),
        ...locked.map(({ item }) =>
            ui.note(say("“{name}” is locked against changes. A new file isn't locked", { name: item })),
        ),
    ];
    return { pdfs, notes };
}

/**
 * Writes `draft`, which is made of the files `from`, to a new place or over a file. It calls `pause` again and again, and
 * the person can stop it there: what is written until then is thrown away.
 */
export async function writeDraft<Written>(
    draft: Draft,
    to: { write(data: Data): Promise<Written> },
    from: readonly Item[],
    pause: () => Promise<void>,
): Promise<Written> {
    async function* parts() {
        for await (const part of written(draft)) {
            await pause();
            yield part;
        }
        // The page may have been open for long, and what was read until now was as the files were then.
        for (const item of from) {
            const now = await itemAt(item.path);
            const isSame = now?.size === item.size && now.modified.getTime() === item.modified.getTime();
            if (!isSame) throw new Error(say("“{name}” has changed meanwhile. Open it here once more", { name: item }));
        }
    }
    return to.write(parts());
}

/** The name for a new PDF: what the person `typed`, or else the one that was `suggested`. */
export function nameFor(typed: string, suggested: string): string {
    const name = typed.trim() || suggested;
    const [sign] = FORBIDDEN.exec(name) ?? [];
    if (sign) throw new Error(say("The name of a file can't have a {sign} in it", { sign }));
    return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

/** A name for a PDF that is made of all `items`. */
export function nameOfAll(items: readonly Item[]): string {
    const [first, second] = items.map(({ stem }) => stem);
    if (items.length > 2) return plainName(say("{first} and {n} more", { first, n: items.length - 1 }));
    return items.length === 2 ? plainName(say("{first} and {second}", { first, second })) : first;
}

/** `text` without what the name of a file can't have. */
export function plainName(text: string): string {
    // A sentence that is read from the right has invisible signs in it, and around the names.
    const plain = text
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
        .replace(new RegExp(FORBIDDEN, "g"), " ");
    return plain.replace(/\s+/g, " ").replace(/^ |[ .]+$/g, "");
}

const FORBIDDEN = /[\\/:*?"<>|\0-\x1f]/;
