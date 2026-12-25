// What the server found out that received a message: whether it comes from where it says (RFC 8601).

import { haveSameOwner, mailHostOf } from "../text/hosts.ts";
import { say } from "../words.ts";
import { type Head, partsOf, valuesOf } from "./head.ts";
import { aboveSender, lastLineOf } from "./way.ts";

export interface Check {
    /** The server that says it. Some leave out their name. */
    readonly server: string;
    /** The server that the sender's address is at. */
    readonly host: string;
    /** Whether the message comes from there. */
    readonly hasPassed: boolean;
}

/** What stands in one field. */
interface Told {
    readonly server: string;
    readonly results: readonly Result[];
}

/** One of the three ways to find that out, as "dkim=pass header.d=example.com". */
interface Result {
    readonly way: string;
    readonly result: string;
    /** The server that it holds for. */
    readonly host: string;
}

const NAME = "Authentication-Results";

/**
 * What the last server on the way says of a message from the `host`, or nothing where it says neither yes nor no. A yes
 * only counts where no sender can have written it. A no counts wherever it stands, as nobody pretends that their own
 * message failed, but only together with all the rest: a server can write one result above its line and others below.
 */
export function checkIn(head: Head, host: string): Check | undefined {
    const all = valuesOf(head, NAME).map(resultsIn);
    const [last] = all;
    if (!last || !host) return undefined;
    // Those without a name can be from anybody.
    const isSame = (one: Told) => one === last || (one.server !== "" && one.server === last.server);
    const verdict = (some: readonly Told[]) =>
        verdictOf(
            some.filter(isSame).flatMap(({ results }) => results),
            host,
        );
    const hasPassed = verdict(all.slice(0, countSure(head, last))) || (verdict(all) === false ? false : undefined);
    return hasPassed === undefined ? undefined : { server: last.server, host, hasPassed };
}

export function inWords({ server, host, hasPassed }: Check): string {
    if (hasPassed) {
        return server
            ? say("{server} confirmed that it comes from {host}", { server, host })
            : say("The server that received it confirmed that it comes from {host}", { host });
    }
    return server
        ? say("{server} could not confirm that it comes from {host}", { server, host })
        : say("The server that received it could not confirm that it comes from {host}", { host });
}

/**
 * Services whose results stand further down, but which write them into each message that they receive. So the first
 * ones are theirs. With other servers, nobody can tell what they wrote there from what a sender did.
 */
const SERVICES = [
    // Its last server has no name, and doesn't say from whom it has a message: "by 2002:a05:6a10:1:b0:1:2:3 with SMTP".
    { name: /^mx\.google\.com$/i, line: /^by\s+(?:10\.|2002:a)[\da-f.:]+\s/i },
    // Microsoft leaves out its name in the results.
    { name: /^$/, line: /\sby\s+\S+\.(?:outlook|office365|exchangelabs)\.(?:com|cn|us)\s/i },
    // "from 10.1.2.3 by atlas116.free.mail.bf1.yahoo.com pod-id NONE with HTTPS". AOL and others are there as well.
    { name: /\.yahoo\.com$/i, line: /^from\s+(?:10|127)\.[\d.]+\s+by\s+\S+\.yahoo\.com\s/i },
];

/** How many of the fields with results no sender can have written, from the `last` one that was written on. */
function countSure(head: Head, last: Told): number {
    const count = valuesOf(aboveSender(head), NAME).length;
    if (count > 0) return count;
    const lastLine = lastLineOf(head);
    return SERVICES.some(({ name, line }) => name.test(last.server) && line.test(lastLine)) ? 1 : 0;
}

/** What servers put in quotes: a sum, a reason, or what stands before the "@" of an address. */
const QUOTED = /"[^\s"\\]*"(?=[\s;@]|$)|\breason\s*=\s*"[^"\\]*"/gi;

/**
 * All other quotes, and a bracket in a name or in brackets. Somebody who has a server or a key of their own can give it
 * a name with these signs, as "example.com(.evil.example.org", and then nobody can tell what stands behind them.
 */
const ODD = /["\\]|\([^()]*\(|(?<!^|[\s;]|(?:^|[\s;])\w+=\w+)\(/;

const HAS_FAILED = /(?:^|;)\s*dmarc\s*=\s*fail\b/i;

function resultsIn(field: string): Told {
    const [first, ...others] = partsOf(withoutComments(field));
    const [server] = first.split(/\s/, 1);
    // Microsoft begins with the first result.
    const isNameless = server.includes("=");
    const isOdd = ODD.test(field.replace(QUOTED, ""));
    const results = isOdd ? [] : (isNameless ? [first, ...others] : others).flatMap(resultIn);
    // No name can hide this.
    if (HAS_FAILED.test(field)) results.push({ way: "dmarc", result: "fail", host: "" });
    return { server: isNameless ? "" : server, results };
}

/** Whom a result holds for. All else that stands in quotes is passed over, as a sender can have made it up. */
const HOLDS_FOR =
    /"(?:[^"\\]|\\[^])*(?:"|\\?$)|\s(?:header\.(?:from|d|i)|smtp\.mailfrom)\s*=\s*((?:"(?:[^"\\]|\\[^])*"|[^\s"])+)/gi;

function resultIn(text: string): Result[] {
    const [, way, result] = /^(spf|dkim|dmarc)\s*=\s*(\w+)/i.exec(text) ?? [];
    if (!way) return [];
    const [address = ""] = Array.from(text.matchAll(HOLDS_FOR), ([, found]) => found).filter(Boolean);
    // The quotes can be around all of it, or only around what stands before the "@".
    const host = mailHostOf(address.replace(/"$/, "")).replace(/^"/, "");
    return [{ way: way.toLowerCase(), result: result.toLowerCase(), host }];
}

/** Without what stands in brackets. A sender's address can be there too, with brackets of its own in quotes. */
function withoutComments(field: string): string {
    let depth = 0;
    let plain = "";
    for (const [piece] of field.matchAll(/"(?:[^"\\]|\\[^])*"|\\[^]|[^"\\()]+|[^]/g)) {
        if (piece === "(") depth += 1;
        else if (piece === ")") depth = Math.max(0, depth - 1);
        else if (depth === 0) plain += piece;
    }
    return plain;
}

/** DMARC sums up the other two. Where it isn't used, one of them has to have passed for the sender's own server. */
function verdictOf(results: readonly Result[], host: string): boolean | undefined {
    const sums = results.filter(({ way }) => way === "dmarc");
    if (sums.some(({ result }) => result === "fail")) return false;
    // Some servers leave out whom it holds for.
    if (sums.some((one) => one.result === "pass" && (!one.host || haveSameOwner(one.host, host)))) return true;
    const own = results.filter((one) => haveSameOwner(one.host, host)).map(({ result }) => result);
    if (own.includes("pass")) return true;
    return own.some((result) => /^(soft)?fail$/.test(result)) ? false : undefined;
}
