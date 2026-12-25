// The way that a message came (RFC 5321, section 4.4). Each server on it puts its own fields above all that is there
// already, and says in one of them from where it has the message.

import { type Head, isCalled, valueOf } from "./head.ts";

const RECEIVED = "Received";

/**
 * What the servers of the person who got the message have written: all that stands above the line with which the first
 * of them took it in. Whatever is further down, the sender could have written.
 */
export function aboveSender(head: Head): Head {
    const border = head.fields.findIndex((field) => isCalled(field, RECEIVED) && !wasInHouse(field.value));
    return border < 0 ? head : { ...head, fields: head.fields.slice(0, border) };
}

/**
 * Whether a server had the message from another one of the house. Only LMTP says that for sure, as it is for the last
 * step, to the mailbox. What comes from the same machine can be from any program there, and behind some routers all
 * that is from outside seems to come from within.
 */
const wasInHouse = (line: string): boolean => /^\S+(?:\s+\([^()]*\))*\s+with\s+LMTP/i.test(serverIn(line));

/** The line of the last server on the way, or nothing where a sender can have put the name of another one into it. */
export function lastLineOf(head: Head): string {
    const line = valueOf(head, RECEIVED) ?? "";
    return serverIn(line) ? line : "";
}

/**
 * What the server that wrote a line says of itself there, behind "by". It is nothing where there is more than one "by":
 * the names and addresses that a sender chooses can have spaces.
 */
function serverIn(line: string): string {
    const [, server = "", ...others] = ` ${line}`.split(/\sby\s+/i);
    return others.length > 0 ? "" : server;
}
