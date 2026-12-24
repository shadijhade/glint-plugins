// What the server found out that received a message: whether it comes from where it says (RFC 8601).

import { haveSameOwner, hostOf } from "../text/hosts.ts";
import { say } from "../words.ts";
import { type Head, valuesOf } from "./head.ts";

export interface Check {
    /** The server that says it. Some leave out their name. */
    readonly server: string;
    /** The server that the sender's address is at. */
    readonly host: string;
    /** Whether the message comes from there. */
    readonly hasPassed: boolean;
}

/** One of the three ways to find that out, as "dkim=pass header.d=example.com". */
interface Result {
    readonly way: string;
    readonly result: string;
    /** The server that it holds for. */
    readonly host: string;
}

/** What the last server on the way says of a message from the `host`, or nothing where it says neither yes nor no. */
export function checkIn(head: Head, host: string): Check | undefined {
    // Each server writes above what is there already. What stands further down the sender could have written.
    const [last, ...others] = valuesOf(head, "Authentication-Results").map(resultsIn);
    if (!last || !host) return undefined;
    const same = others.filter(({ server }) => server === last.server);
    const hasPassed = verdictOf(
        [last, ...same].flatMap(({ results }) => results),
        host,
    );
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

function resultsIn(field: string): { server: string; results: Result[] } {
    const [first, ...others] = withoutComments(field).split(";");
    const [server] = first.trim().split(/\s/);
    // Microsoft begins with the first result.
    if (server.includes("=")) return { server: "", results: [first, ...others].flatMap(resultIn) };
    return { server, results: others.flatMap(resultIn) };
}

function resultIn(text: string): Result[] {
    const [, way, result] = /^\s*(spf|dkim|dmarc)\s*=\s*(\w+)/i.exec(text) ?? [];
    const [, address = ""] = /\b(?:header\.(?:from|d|i)|smtp\.mailfrom)\s*=\s*"?([^\s"]+)/i.exec(text) ?? [];
    return way ? [{ way: way.toLowerCase(), result: result.toLowerCase(), host: hostOf(address) }] : [];
}

function withoutComments(field: string): string {
    let depth = 0;
    let plain = "";
    for (const sign of field) {
        if (sign === "(") depth += 1;
        else if (sign === ")") depth = Math.max(0, depth - 1);
        else if (depth === 0) plain += sign;
    }
    return plain;
}

/** DMARC sums up the other two. Where it isn't used, one of them has to have passed for the sender's own server. */
function verdictOf(results: readonly Result[], host: string): boolean | undefined {
    const sum = results.find(({ way, result }) => way === "dmarc" && /^(pass|fail)$/.test(result));
    if (sum) return sum.result === "pass";
    const own = results.filter((one) => haveSameOwner(one.host, host)).map(({ result }) => result);
    if (own.includes("pass")) return true;
    return own.some((result) => /^(soft)?fail$/.test(result)) ? false : undefined;
}
