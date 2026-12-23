// Asks a service that speaks S3 for something, signed with the key of the person.

import type { S3 } from "../server.ts";
import { send } from "../web.ts";
import { say } from "../words.ts";
import { Refusal, refusalIn } from "./refusal.ts";
import { encoded, hashOf, openAddress, queryOf, signed } from "./sign.ts";

/** What goes along with a request. */
export interface Along {
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: Uint8Array<ArrayBuffer>;
}

export interface Asker {
    /** Asks for something at the path of a bucket or a file. */
    ask(method: string, path: string, along?: Along): Promise<Response>;
    /** Asks for something whose answer has nothing to read. */
    does(method: string, path: string, along?: Along): Promise<void>;
    /** An address that gives a file to everybody who has it, for so many `seconds`. */
    openTo(path: string, seconds: number): Promise<string>;
}

const NOTHING = new Uint8Array();

/** A path as addresses have it. */
export const encodedPath = (path: string) => path.split("/").map(encoded).join("/");

export function askerOf({ address, region, keyId }: S3, secret: string): Asker {
    const { origin, hostname } = new URL(address);
    const key = { id: keyId, secret, region: region || regionIn(hostname) };

    function addressOf(path: string): string {
        if (path.split("/").some((part) => part === "." || part === "..")) {
            throw new Error(say("Nobody can ask for it, as a part of its path is nothing but dots"));
        }
        return `${origin}/${encodedPath(path)}`;
    }

    async function ask(method: string, path: string, along: Along = {}): Promise<Response> {
        const { query, headers = {}, body = NOTHING } = along;
        const url = addressOf(path) + (query ? `?${queryOf(query)}` : "");
        const hash = await hashOf(body);
        // S3 wants a length with these, also when there is nothing in them.
        const hasLength = method === "PUT" || method === "POST";
        for (let isSecond = false; ; isSecond = true) {
            // Without a key, it is what everybody may see.
            const all = keyId ? await signed({ method, url, headers }, hash, key) : headers;
            const answer = await send(url, { method, headers: all, body: hasLength ? body : undefined });
            if (answer.ok) return answer;
            const refusal = await refusalIn(answer, url);
            // The service knows best in which region it is.
            if (isSecond || !(refusal instanceof Refusal) || !refusal.region) throw refusal;
            key.region = refusal.region;
        }
    }

    return {
        ask,
        async does(method, path, along) {
            const { body } = await ask(method, path, along);
            await body?.cancel();
        },
        openTo: async (path, seconds) => (keyId ? openAddress(addressOf(path), key, seconds) : addressOf(path)),
    };
}

/** The region that the name of a server has in it, as `s3.eu-central-1.amazonaws.com`. Most others take any. */
function regionIn(host: string): string {
    if (host.endsWith(".r2.cloudflarestorage.com")) return "auto";
    return /\bs3[.-](?:dualstack\.)?([a-z]+(?:-[a-z\d]+)+)\./.exec(host)?.[1] ?? "us-east-1";
}
