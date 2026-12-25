// The page of a message: who wrote it, what it says, and what is attached to it.

import { type Content, ui } from "glint";
import { checkIn } from "../mail/check.ts";
import { doubtsAbout } from "../mail/doubts.ts";
import { nameOf } from "../mail/files.ts";
import type { Attachment, Message } from "../mail/message.ts";
import { messageOf } from "../mail/open.ts";
import { textOf } from "../mail/text.ts";
import { mailHostOf } from "../text/hosts.ts";
import { say } from "../words.ts";
import { calendarSheet } from "./calendar.ts";
import { contactsSheet } from "./contacts.ts";
import { areMany, everybodyIn, factsOf } from "./facts.ts";
import { filesOn } from "./files.ts";
import type { Around, Sheet } from "./reader.ts";
import { textOn } from "./text.ts";

/** An attached one can be made up from the first line to the last, so nothing in it proves where it comes from. */
export async function messageSheet(message: Message, around: Around, isAttached = false): Promise<Sheet> {
    const { subject, from, to, cc, bcc, sent, head, attachments } = message;
    const text = textOf(message);
    const told = checkIn(head, mailHostOf(from[0]?.address ?? ""));
    const check = isAttached && told?.hasPassed ? undefined : told;
    const doubts = doubtsAbout(message, text.blocks, check);
    const attached = attachments.filter(({ isInText }) => !isInText);
    const files = filesOn(attached, sent?.time, around, (file) => sheetOf(file, around));
    const written = await textOn(text, attached);
    let isEverybodyShown = false;
    let isSourceShown = false;

    const people = () => {
        const n = to.length + cc.length + bcc.length;
        const label = isEverybodyShown ? say("Show fewer") : say("Show all {n} people", { n });
        const button = ui.button(label, () => void (isEverybodyShown = !isEverybodyShown), { icon: "users" });
        return [button, isEverybodyShown && everybodyIn(message)];
    };

    const source = () => {
        const label = isSourceShown ? say("Message") : say("Source");
        return ui.button(label, () => void (isSourceShown = !isSourceShown));
    };

    const content = () => [
        ...doubts.map((doubt) => ui.note(doubt, "warn")),
        sealOn(message),
        factsOf(message, check),
        areMany(message) && people(),
        attached.length > 0 && files.table(),
        ...(isSourceShown ? [ui.code(head.text)] : written),
        head.text !== "" && source(),
        attached.length > 0 && files.button(),
    ];
    return { title: subject || say("No subject"), content };
}

/** What there is a page for here. */
async function sheetOf(file: Attachment, around: Around): Promise<Sheet | undefined> {
    const read = messageOf(file);
    if (read) return messageSheet(await read(), around, true);
    const name = nameOf(file);
    if (/\.vcf$/i.test(name)) return contactsSheet(await file.bytes(), name, around);
    return /\.ics$/i.test(name) ? calendarSheet(await file.bytes(), name, around) : undefined;
}

function sealOn({ seal }: Message): Content {
    if (seal === "signed") return ui.note(say("It is signed. Whether the signature is right isn't checked here"));
    if (seal === "encrypted") {
        return ui.note(say("It is encrypted. Only a mail program that has the key can show what it says"));
    }
    return undefined;
}
