// Reads a message as it goes through the internet, with all its parts: an .eml file, or a message in a mailbox.

import { type Bytes, bytesOf, joined, NEW_LINE, RETURN } from "../bytes/bytes.ts";
import { textIn, webPageIn } from "../bytes/charsets.ts";
import { base64Lines, takeUuencoded } from "../bytes/encodings.ts";
import { visible } from "../bytes/names.ts";
import { readTnef } from "../outlook/tnef.ts";
import { unflowed } from "../text/lines.ts";
import { envelopeIn, subjectIn } from "./envelope.ts";
import { headIn, isField, NO_HEAD, valueOf } from "./head.ts";
import { type Attachment, type Body, type Message, type Seal, sourcesOf, withPlaces } from "./message.ts";
import { contentOf, type Part, partIn, sizeOf } from "./parts.ts";
import { opened } from "./signed.ts";

export async function readMessage(bytes: Bytes): Promise<Message> {
    const whole = partIn(withLines(bytes));
    const { bodies, attachments, seal, rich } = await contentsOf(whole);
    // Of two texts without a look, the one that everybody can read is as good.
    const isPoorer = ({ html, plain = "" }: Body) => html === undefined && (rich?.html !== undefined || !plain.trim());
    const texts = rich && bodies.every(isPoorer) ? [rich] : bodies;
    return {
        ...envelopeIn(whole.head),
        bodies: texts,
        attachments: withPlaces(attachments, texts),
        head: whole.head,
        seal,
    };
}

/** Some old programs of the Mac ended their lines with a return alone. */
const withLines = (bytes: Bytes): Bytes =>
    bytes.includes(NEW_LINE) || !bytes.includes(RETURN)
        ? bytes
        : bytes.map((byte) => (byte === RETURN ? NEW_LINE : byte));

/** The head of a file that is a signed or an encrypted message. */
const SEALED = [
    'Content-Type: application/pkcs7-mime; name="smime.p7m"',
    'Content-Disposition: attachment; filename="smime.p7m"',
    "Content-Transfer-Encoding: base64",
];

/** What is in a signed or an encrypted message, which Outlook keeps as a file in another one. */
export async function readSealed(file: Bytes): Promise<Partial<Message> | undefined> {
    const isWhole = isField(file, 0);
    const sealed = isWhole ? file : joined([bytesOf(`${SEALED.join("\r\n")}\r\n\r\n`), ...base64Lines(file)]);
    const { bodies, attachments, seal } = await readMessage(sealed);
    return seal && { bodies, attachments, seal, sealed };
}

/** What is in a file with a signature around it, as "Invoice.pdf.p7m". Most often that is no message, but a file. */
export async function readSigned(file: Bytes, name: string): Promise<Message | undefined> {
    const { seal, content } = opened(file) ?? {};
    if (!seal) return undefined;
    if (content && isField(content, 0)) {
        const message = await readMessage(content);
        // What is signed most often are only the parts of a message. Its subject stood above the seal.
        return { ...message, subject: message.subject || name, seal };
    }
    const attachments = content ? [fileFrom(name.replace(/\.p7m$/i, ""), content)] : [];
    return { ...envelopeIn(NO_HEAD), subject: name, bodies: [], attachments, head: NO_HEAD, seal };
}

/** What is in the parts of a message. */
interface Contents {
    readonly bodies: readonly Body[];
    readonly attachments: readonly Attachment[];
    readonly seal?: Seal;
    /** The text of a "winmail.dat". Most messages have the same beside it, but without its look. */
    readonly rich?: Body;
}

const NOTHING: Contents = { bodies: [], attachments: [] };

const both = (one: Contents, other: Contents): Contents => ({
    bodies: [...one.bodies, ...other.bodies],
    attachments: [...one.attachments, ...other.attachments],
    seal: one.seal ?? other.seal,
    rich: one.rich ?? other.rich,
});

/** How often a message can be signed, one signature around the other. Nobody needs more, but somebody may try. */
const MOST_SEALS = 5;

/** It has so many `seals` around it. With `isFirst` there is no text before the part. */
async function contentsOf(part: Part, seals = 0, isFirst = true): Promise<Contents> {
    const { type, parts } = part;
    if (parts.length === 0) return contentsOfLeaf(part, seals, isFirst);
    if (type === "multipart/alternative") return bestOf(parts, seals);
    // Behind what is signed there is only the signature.
    if (type === "multipart/signed") return { ...(await contentsOf(parts[0], seals)), seal: "signed" };
    let all: Contents = type === "multipart/encrypted" ? { ...NOTHING, seal: "encrypted" } : NOTHING;
    for (const child of parts) all = both(all, await contentsOf(child, seals, isFirst && all.bodies.length === 0));
    return all;
}

/** The parts say the same in several ways, from the plainest to the best. */
async function bestOf(parts: readonly Part[], seals: number): Promise<Contents> {
    const ways: Contents[] = [];
    // Google's pages in mails need its own code to be seen.
    for (const part of parts) if (part.type !== "text/x-amp-html") ways.push(await contentsOf(part, seals));
    const all = ways.reduce(both, NOTHING);
    const best = ways.findLast(({ bodies }) => bodies.some(({ html }) => html !== undefined))?.bodies;
    const texts = ways.find(({ bodies }) => bodies.some(({ plain }) => plain !== undefined))?.bodies ?? [];
    if (!best) return { ...all, bodies: texts };
    const plain = texts.length > 0 ? texts.map(({ plain = "" }) => plain).join("\n") : undefined;
    return { ...all, bodies: best.map((body, at) => (at === 0 ? { plain, ...body } : body)) };
}

async function contentsOfLeaf(part: Part, seals: number, isFirst: boolean): Promise<Contents> {
    const { type, disposition } = part;
    const name = nameOf(part);
    const isText = type === "text/plain" || type === "text/html";
    // Some programs give a name to the text as well.
    if (isText && disposition !== "attachment" && (isFirst || !name)) return textOf(part);
    if (/^application\/(x-)?pkcs7-mime$/.test(type) || /\.p7m$/i.test(name)) {
        const { seal, content } = opened(contentOf(part)) ?? {};
        if (content && seals < MOST_SEALS && isField(content, 0)) {
            return { ...(await contentsOf(partIn(content), seals + 1)), seal };
        }
        // By another name it is a file that somebody attached, and says nothing of the message.
        return { ...fileOf(part), seal: seal === "encrypted" && /^(smime\.p7m)?$/i.test(name) ? seal : undefined };
    }
    // It says no more than which version of PGP the part behind it needs.
    if (type === "application/pgp-encrypted") return NOTHING;
    if (type === "application/ms-tnef" || /^winmail\.dat$/i.test(name)) {
        const inside = await readTnef(contentOf(part));
        if (inside) return { ...NOTHING, attachments: inside.attachments, rich: inside.bodies[0] };
    }
    return fileOf(part);
}

const nameOf = ({ fileName, about }: Part): string => visible(fileName || (about.get("name") ?? ""));

function textOf(part: Part): Contents {
    const { type, about } = part;
    const charset = about.get("charset");
    if (type === "text/html") return { ...NOTHING, bodies: [{ html: webPageIn(contentOf(part), charset) }] };
    const { text, files } = takeUuencoded(textIn(contentOf(part), charset));
    const isFlowed = about.get("format")?.toLowerCase() === "flowed";
    const plain = isFlowed ? unflowed(text, about.get("delsp")?.toLowerCase() === "yes") : text;
    const attachments = files.map(({ name, bytes }) => fileFrom(visible(name), bytes));
    return { bodies: [{ plain }], attachments, seal: sealIn(plain) };
}

/** A file of which no more is known than its name. */
const fileFrom = (name: string, bytes: Bytes): Attachment => ({
    name,
    type: "application/octet-stream",
    size: bytes.length,
    sources: [],
    isInText: false,
    bytes: () => Promise.resolve(bytes),
});

/** PGP writes its seal around the text. */
function sealIn(text: string): Seal | undefined {
    const [found] = /^-----BEGIN PGP (SIGNED )?MESSAGE-----/m.exec(text) ?? [];
    if (!found) return undefined;
    return found.includes("SIGNED") ? "signed" : "encrypted";
}

const fileOf = (part: Part): Contents => ({ ...NOTHING, attachments: [attachmentOf(part)] });

function attachmentOf(part: Part): Attachment {
    const { type, head } = part;
    const isMessage = /^message\/(rfc822|global|news)$/.test(type);
    return {
        name: nameOf(part) || (isMessage ? titleOf(part) : ""),
        type,
        size: sizeOf(part),
        sources: sourcesOf(valueOf(head, "Content-ID"), valueOf(head, "Content-Location")),
        isInText: false,
        bytes: () => Promise.resolve(contentOf(part)),
        message: isMessage ? () => readMessage(contentOf(part)) : undefined,
    };
}

/** What a message without a name can be called that is attached to another one. */
function titleOf(part: Part): string {
    const subject = subjectIn(headIn(contentOf(part)).head);
    return subject && `${subject}.eml`;
}
