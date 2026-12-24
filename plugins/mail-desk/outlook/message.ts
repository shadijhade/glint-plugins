// Makes a message of what Outlook keeps of it, whether that is in an .msg file or in a "winmail.dat".

import { bytesOf } from "../bytes/bytes.ts";
import { textInPage, webPageIn } from "../bytes/charsets.ts";
import { visible } from "../bytes/names.ts";
import type { Sent } from "../mail/dates.ts";
import { type Envelope, envelopeIn, momentOf } from "../mail/envelope.ts";
import type { Glimpse } from "../mail/glimpse.ts";
import { type Head, headFrom } from "../mail/head.ts";
import { type Attachment, type Body, type Message, sourcesOf, withPlaces } from "../mail/message.ts";
import { readSealed } from "../mail/mime.ts";
import { inShort, type Person, personOf } from "../mail/people.ts";
import { writeMessage } from "../mail/write.ts";
import { say } from "../words.ts";
import { aboutKind } from "./kinds.ts";
import { unpackRtf } from "./packed.ts";
import { type Kept, type KeptFile, OF_FILE, OF_MESSAGE, OF_PERSON, type Properties } from "./properties.ts";
import { readRtf } from "./rtf.ts";

export async function messageFrom(kept: Kept): Promise<Message> {
    const { properties } = kept;
    const head = await headOf(properties);
    const inHead = envelopeIn(head);
    const bodies = await bodiesOf(properties);
    const attachments = await Promise.all((await kept.files()).map(attachmentOf));
    const message = {
        ...(await peopleIn(kept, inHead)),
        subject: visible((await properties.text(OF_MESSAGE.subject)) ?? "") || inHead.subject,
        sent: sentIn(properties, inHead.sent),
        bodies,
        attachments: withPlaces(attachments, bodies),
        head,
        ...(await aboutKind(kept)),
    };
    // Outlook has what is signed or encrypted as the only file of the message.
    const isSealed = /^ipm\.note\.smime/i.test((await properties.text(OF_MESSAGE.kind)) ?? "");
    const inside = isSealed && attachments.length === 1 ? await readSealed(await attachments[0].bytes()) : undefined;
    return { ...message, ...inside };
}

/** What a list says of the message. */
export async function glimpseIn(kept: Kept): Promise<Glimpse> {
    const { properties } = kept;
    const textOf = async (id: number) => visible((await properties.text(id)) ?? "");
    const writer = await writerOf(properties);
    const summary = {
        subject: await textOf(OF_MESSAGE.subject),
        from: inShort(writer),
        to: (await textOf(OF_MESSAGE.to)).replaceAll("; ", ", "),
        address: writer.address,
        sent: (sentIn(properties, undefined) ?? momentOf(await headOf(properties)))?.time,
        labels: "",
    };
    const count = async () => {
        const all = await kept.files();
        const pictures = all.filter(({ properties }) => isInText(properties)).length;
        return { files: all.length - pictures, pictures };
    };
    return { summary, count };
}

const headOf = async (properties: Properties): Promise<Head> =>
    headFrom(bytesOf((await properties.text(OF_MESSAGE.head)) ?? ""));

/** When it was sent. Only the head knows how late it was there. */
function sentIn(properties: Properties, inHead: Sent | undefined): Sent | undefined {
    const time = properties.number(OF_MESSAGE.submitted) ?? properties.number(OF_MESSAGE.delivered);
    return time === undefined ? inHead : { time, offset: inHead?.offset };
}

async function peopleIn(kept: Kept, inHead: Envelope): Promise<Omit<Envelope, "subject" | "sent">> {
    const { properties } = kept;
    const writer = await writerOf(properties);
    const sender = await personIn(properties, OF_MESSAGE.sentBy, OF_MESSAGE.sentByMail, OF_MESSAGE.sentByAddress);
    const all = await kept.people();
    // 1 is for those it is to, 2 for copies, and 3 for copies that the others don't see.
    const withRole = async (role: number): Promise<Person[]> => {
        const people = all.filter((person) => ((person.number(OF_PERSON.role) ?? 1) & 15) === role);
        return Promise.all(people.map((one) => personIn(one, OF_PERSON.name, OF_PERSON.mail, OF_PERSON.address)));
    };
    const [to, cc, bcc] = await Promise.all([1, 2, 3].map(withRole));
    const from = writer.name || writer.address ? [writer] : [];
    return {
        // Within a company Outlook knows people by other addresses than those of their mail.
        from: from[0]?.address || inHead.from.length === 0 ? from : inHead.from,
        sender: sender.address && writer.address && sender.address !== writer.address ? sender : undefined,
        replyTo: inHead.replyTo,
        to: to.length > 0 ? to : inHead.to,
        cc: cc.length > 0 ? cc : inHead.cc,
        bcc,
    };
}

/** Who wrote it, or else who sent it. */
async function writerOf(properties: Properties): Promise<Person> {
    const writer = await personIn(
        properties,
        OF_MESSAGE.writtenBy,
        OF_MESSAGE.writtenByMail,
        OF_MESSAGE.writtenByAddress,
    );
    if (writer.name || writer.address) return writer;
    return personIn(properties, OF_MESSAGE.sentBy, OF_MESSAGE.sentByMail, OF_MESSAGE.sentByAddress);
}

/** Somebody whose name and addresses are in the properties with these numbers. */
async function personIn(properties: Properties, name: number, mail: number, other: number): Promise<Person> {
    const [plain = "", ...addresses] = await Promise.all([name, mail, other].map(properties.text));
    return personOf(
        plain,
        addresses.find((address) => address?.includes("@")),
    );
}

async function bodiesOf(properties: Properties): Promise<Body[]> {
    const html = await htmlOf(properties);
    const plain = await properties.text(OF_MESSAGE.plain);
    if (html !== undefined) return [{ html, plain }];
    const packed = await properties.bytes(OF_MESSAGE.rich);
    const rtf = packed && unpackRtf(packed);
    const body = { plain, ...(rtf && readRtf(rtf)) };
    // Outlook makes a better text of what is only rich than what comes out here.
    return body.html || plain || body.plain ? [{ html: body.html, plain: plain || body.plain }] : [];
}

async function htmlOf(properties: Properties): Promise<string | undefined> {
    const bytes = await properties.bytes(OF_MESSAGE.html);
    if (!bytes) return properties.text(OF_MESSAGE.html);
    const page = properties.number(OF_MESSAGE.webPage);
    return page ? textInPage(bytes, page) : webPageIn(bytes);
}

/** How a file is in a message. All other ways than these two leave it where it was. */
const AS_BYTES = 1;
const AS_MESSAGE = 5;

/** The text shows the picture itself. */
const IS_SHOWN = 4;

const isInText = (properties: Properties): boolean =>
    ((properties.number(OF_FILE.flags) ?? 0) & IS_SHOWN) > 0 || properties.number(OF_FILE.isHidden) === 1;

async function attachmentOf({ properties, message }: KeptFile): Promise<Attachment> {
    const texts = [OF_FILE.longName, OF_FILE.shortName, OF_FILE.name, OF_FILE.type, OF_FILE.id, OF_FILE.location];
    const [longName, shortName, title, type, id, location] = await Promise.all(texts.map(properties.text));
    const name = visible(longName || shortName || title || "");
    const about = { sources: sourcesOf(id, location), isInText: isInText(properties) };
    if (message) {
        const read = async () => messageFrom(await message());
        return {
            ...about,
            name: `${name || say("Message")}.eml`,
            type: "message/rfc822",
            size: properties.number(OF_FILE.size) ?? 0,
            bytes: async () => writeMessage(await read()),
            message: read,
        };
    }
    const bytes = async () => {
        const content = await properties.bytes(OF_FILE.data);
        if (content) return content;
        const method = properties.number(OF_FILE.method) ?? AS_BYTES;
        if (method === AS_BYTES || method === AS_MESSAGE) throw new Error(say("It is missing in the message"));
        throw new Error(say("The message has only a link to it, or it belongs to another program"));
    };
    return { ...about, name, type: type?.toLowerCase() ?? "", size: properties.sizeOf(OF_FILE.data), bytes };
}
