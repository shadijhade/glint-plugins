// What somebody should know before they trust a message: where it looks like something that it isn't, as fraud does.

import { type Block, spansIn } from "../text/blocks.ts";
import { haveSameOwner, mailHostOf } from "../text/hosts.ts";
import { misleadingIn } from "../text/links.ts";
import { say } from "../words.ts";
import { type Check, inWords } from "./check.ts";
import { isProgram } from "./files.ts";
import { valueOf } from "./head.ts";
import type { Message } from "./message.ts";

/** The most sentences on one matter. */
const MOST = 3;

/** In sentences, the ones that say most first. */
export function doubtsAbout(message: Message, text: readonly Block[], check: Check | undefined): string[] {
    const failed = check && !check.hasPassed ? [inWords(check)] : [];
    const matters = [aboutSender(message), failed, aboutAnswers(message), aboutLinks(text), aboutFiles(message)];
    return matters.flatMap((sentences) => sentences.slice(0, MOST));
}

/** The most of a name that is looked at. */
const LONGEST = 200;

function aboutSender({ from }: Message): string[] {
    return from.flatMap(({ name, address }) => {
        const [shown] = /[^\s<>"'()[\]]+@[^\s<>@"'()[\]]+\.[a-z]{2,}/i.exec(name.slice(0, LONGEST)) ?? [];
        if (!shown || !address || shown.toLowerCase() === address.toLowerCase()) return [];
        return [say("The sender's name is “{shown}”, but the address is {address}", { shown, address })];
    });
}

function aboutAnswers({ from: [sender], replyTo, head }: Message): string[] {
    // What is written on a list is answered there.
    const isList = ["List-Id", "List-Unsubscribe"].some((name) => valueOf(head, name) !== undefined);
    if (isList || !sender?.address) return [];
    return replyTo
        .filter(({ address }) => address && !haveSameOwner(mailHostOf(address), mailHostOf(sender.address)))
        .map(({ address }) => say("Answers go to {address}, not to the sender", { address }));
}

const aboutLinks = (text: readonly Block[]): string[] =>
    misleadingIn(spansIn(text)).map((link) => say("The link “{shown}” leads to {leadsTo}", { ...link }));

const aboutFiles = ({ attachments }: Message): string[] =>
    attachments
        .filter(isProgram)
        .map(({ name }) => say("“{name}” is a program. Open it only if you know what it does", { name }));
