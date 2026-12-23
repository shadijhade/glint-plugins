// Signs requests as S3 wants it, with version 4 of Amazon's signatures:
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-authenticating-requests.html.

import { hex } from "../bytes.ts";

export interface Key {
    id: string;
    secret: string;
    region: string;
}

/** A request without its body. The query is written as {@link queryOf} does it. */
export interface Unsigned {
    method: string;
    url: string;
    headers: Record<string, string>;
}

const ALGORITHM = "AWS4-HMAC-SHA256";

const bytesOf = (text: string) => new TextEncoder().encode(text);

export const hashOf = async (data: Uint8Array<ArrayBuffer>) =>
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", data)));

/** A text as a part of an address, in which only letters, digits and `-._~` stay as they are. */
export const encoded = (text: string) =>
    encodeURIComponent(text).replace(/[!'()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`);

const byName = ([one]: string[], [other]: string[]) => (one < other ? -1 : 1);

/** A query in the order in which it is signed. */
export function queryOf(values: Record<string, string>): string {
    const parts = Object.entries(values).map((part) => part.map(encoded));
    return parts
        .sort(byName)
        .map((part) => part.join("="))
        .join("&");
}

/** All headers for a request, with the one that signs it. `payload` is the hash of its body. */
export async function signed(request: Unsigned, payload: string, key: Key, now = new Date()) {
    const headers = { ...request.headers, "x-amz-content-sha256": payload, "x-amz-date": momentOf(now) };
    const { names, signature } = await sign({ ...request, headers }, payload, key, now);
    const who = `Credential=${key.id}/${scopeOf(key, now)}`;
    return { ...headers, authorization: `${ALGORITHM} ${who}, SignedHeaders=${names}, Signature=${signature}` };
}

/** An address that gives a file to everybody who has it, for so many `seconds`. */
export async function openAddress(url: string, key: Key, seconds: number, now = new Date()): Promise<string> {
    const query = queryOf({
        "X-Amz-Algorithm": ALGORITHM,
        "X-Amz-Credential": `${key.id}/${scopeOf(key, now)}`,
        "X-Amz-Date": momentOf(now),
        "X-Amz-Expires": String(seconds),
        "X-Amz-SignedHeaders": "host",
    });
    const request = { method: "GET", url: `${url}?${query}`, headers: {} };
    const { signature } = await sign(request, "UNSIGNED-PAYLOAD", key, now);
    return `${request.url}&X-Amz-Signature=${signature}`;
}

/** The signature of a request, and the names of the headers that it is for. */
async function sign({ method, url, headers }: Unsigned, payload: string, key: Key, now: Date) {
    const { host, pathname, search } = new URL(url);
    const all = Object.entries({ ...headers, host }).sort(byName);
    const names = all.map(([name]) => name).join(";");
    const lines = all.map(([name, value]) => `${name}:${value.trim()}\n`).join("");
    const request = [method, pathname, search.slice(1), lines, names, payload].join("\n");
    const toSign = [ALGORITHM, momentOf(now), scopeOf(key, now), await hashOf(bytesOf(request))].join("\n");

    let secret = bytesOf(`AWS4${key.secret}`);
    for (const part of scopeOf(key, now).split("/")) secret = await keyedHash(secret, part);
    return { names, signature: hex(await keyedHash(secret, toSign)) };
}

/** `20130524T000000Z`. */
const momentOf = (now: Date) => now.toISOString().replace(/[-:]|\.\d+/g, "");

/** What a signature is good for: a day, a region, and S3. */
const scopeOf = ({ region }: Key, now: Date) => `${momentOf(now).slice(0, 8)}/${region}/s3/aws4_request`;

async function keyedHash(secret: Uint8Array<ArrayBuffer>, text: string): Promise<Uint8Array<ArrayBuffer>> {
    const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, bytesOf(text)));
}
