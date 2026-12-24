// Counts the files in a message by the heads of its parts alone. What is in the parts isn't looked at, so that this works
// for whole mailboxes.

import { type Bytes, characters, endOfLine, nextLine } from "../bytes/bytes.ts";
import { type Head, headIn, isField, valueOf } from "./head.ts";
import { aboutPart } from "./parts.ts";

/** What stands behind a line between two parts, or what a whole message is. */
export interface Border {
    /** The line. All those between the parts of one part are the same. */
    readonly mark: string;
    /** A "picture" is one that a text can show. Whether it does depends on where it stands. */
    readonly kind: "file" | "picture" | "message" | "other";
    /** The line between its own parts, if the pictures among them belong to the text there. */
    readonly related?: string;
}

/** The most bytes that are looked at of a line. A boundary has 70, with two dashes before it and behind the last one. */
const LONGEST = 76;

/**
 * The border in the line at `at`, which begins with two dashes, and where to look for the next one. Most of such lines in
 * a text are none.
 */
export function borderAt(bytes: Bytes, at: number): { border?: Border; next: number } {
    const mark = characters(bytes.subarray(at, Math.min(endOfLine(bytes, at), at + LONGEST))).trimEnd();
    const next = nextLine(bytes, at);
    if (isField(bytes, next)) {
        const { head, body } = headIn(bytes.subarray(next));
        return { border: borderOf(head, mark), next: next + body };
    }
    if (mark.length > 4 && mark.endsWith("--")) return { border: { mark: mark.slice(0, -2), kind: "other" }, next };
    return { border: endOfLine(bytes, next) === next ? { mark, kind: "other" } : undefined, next };
}

/** They only prove who wrote it, or say how it is encrypted. */
const SEALS = /^application\/((x-)?pkcs7-signature|pgp-(signature|encrypted))$/;

/** The border before the part with this `head`. Before a whole message there is none. */
export function borderOf(head: Head, mark = ""): Border {
    const { type, about, disposition, fileName } = aboutPart(head);
    if (type === "multipart/related") {
        return { mark, kind: "other", related: `--${about.get("boundary")}`.slice(0, LONGEST) };
    }
    if (type.startsWith("multipart/") || SEALS.test(type)) return { mark, kind: "other" };
    if (/^message\/(rfc822|global|news)$/.test(type)) return { mark, kind: "message" };
    if (type.startsWith("image/") && valueOf(head, "Content-ID")) return { mark, kind: "picture" };
    const isText = type === "text/plain" || type === "text/html";
    const isFile = disposition === "attachment" || fileName || about.has("name") || !isText;
    return { mark, kind: isFile ? "file" : "other" };
}

/** How much there is in a message besides its text. */
export interface Count {
    /** What is attached to it. */
    readonly files: number;
    /** The pictures that belong to its text. */
    readonly pictures: number;
}

/** What stands behind the `borders` of a message. What is in an attached message belongs to that one. */
export function countBehind(borders: Iterable<Border>): Count {
    const related = new Set<string>();
    let files = 0;
    let pictures = 0;
    let aroundMessage: string | undefined;
    for (const { mark, kind, related: inside } of borders) {
        if (aroundMessage !== undefined && mark !== aroundMessage) continue;
        aroundMessage = kind === "message" ? mark : undefined;
        if (inside) related.add(inside);
        if (kind === "picture" && related.has(mark)) pictures += 1;
        else if (kind !== "other") files += 1;
    }
    return { files, pictures };
}
