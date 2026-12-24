// What a message is here, whichever kind of file it comes from.

import type { Bytes } from "../bytes/bytes.ts";
import type { Envelope } from "./envelope.ts";
import type { Head } from "./head.ts";

/** A part of the text. It can be there in two ways, with a look and without one. */
export interface Body {
    readonly html?: string;
    readonly plain?: string;
}

/** A file in a message. */
export interface Attachment {
    /** As the message calls it. It can be empty, or a name that no file can have. */
    readonly name: string;
    /** What it is, as "application/pdf". */
    readonly type: string;
    /** How many bytes it has, or nearly so many. */
    readonly size: number;
    /** What the text can call it, as "cid:logo". */
    readonly sources: readonly string[];
    /** Whether it is a picture in the text, and nothing that somebody attached. */
    readonly isInText: boolean;
    readonly bytes: () => Promise<Bytes>;
    /** The message that it is. */
    readonly message?: () => Promise<Message>;
}

/** What is done to a message so that nobody can read or change it on its way. */
export type Seal = "signed" | "encrypted";

export interface Message extends Envelope {
    readonly bodies: readonly Body[];
    readonly attachments: readonly Attachment[];
    /** It is empty for a message that Outlook has and that never came through the internet. */
    readonly head: Head;
    readonly seal?: Seal;
    /** All of it below its head, if Outlook keeps it so that the seal holds. */
    readonly sealed?: Bytes;
    /** What it is if it is no mail, as an appointment that Outlook saved, and what that says besides. */
    readonly kind?: string;
    readonly facts?: readonly (readonly [string, string])[];
}

/** What a text can call a file by its `id`, and by the `place` that it had on the web. */
export function sourcesOf(id = "", place = ""): string[] {
    const plain = id.replace(/[<>\s]/g, "");
    return [...(plain ? [`cid:${plain}`] : []), ...(place ? [place] : [])];
}

/** The attachments, once it is clear which of the pictures among them the text shows. */
export function withPlaces(attachments: readonly Attachment[], bodies: readonly Body[]): Attachment[] {
    const named = /\bcid:[^"'\s<>)]+|\bsrc\s*=\s*["']?([^"'\s>]+)/gi;
    const shown = new Set<string>();
    for (const { html = "" } of bodies) {
        for (const [whole, source] of html.matchAll(named)) shown.add(comparable(source ?? whole));
    }
    return attachments.map((one) => ({
        ...one,
        isInText: one.isInText || (isImage(one) && one.sources.some((source) => shown.has(comparable(source)))),
    }));
}

const isImage = ({ name, type }: Attachment): boolean =>
    type.startsWith("image/") || /\.(png|jpe?g|gif|bmp|webp|svg|tiff?|[ew]m[fz])$/i.test(name);

/** A source as it can be compared with another one: in an address, some signs can be written as "%40". */
export function comparable(source: string): string {
    const plain = source.trim().replace(/^cid:/i, "cid:");
    try {
        return decodeURIComponent(plain);
    } catch {
        // It has a "%" in it that means itself.
        return plain;
    }
}
