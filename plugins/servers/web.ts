// What WebDAV and S3 have in common, as both are asked through `fetch`.

import { fetch } from "glint";
import { forbidden, full, goneBy, missing } from "./reasons.ts";
import type { Entry } from "./remote.ts";
import { say } from "./words.ts";

/** Asks a server for something. Nobody is sent on to another one without knowing it. */
export async function send(url: string, request: RequestInit): Promise<Response> {
    try {
        return await fetch(url, { ...request, redirect: "manual" });
    } catch (error) {
        throw goneBy(error);
    }
}

const REASONS: Record<number, () => string> = {
    403: forbidden,
    404: missing,
    413: () => say("The server takes no files as large as this"),
    507: full,
};

/** Why a server didn't do something, by the status of its answer. It was asked at `url`. */
export function reasonBy({ status, headers }: Response, url: string): string {
    const elsewhere = headers.get("location");
    if (status < 400 && elsewhere) {
        const address = new URL(elsewhere, url).href;
        return say("The server sends you on to {address}. Try that address", { address });
    }
    if (status === 400 && url.startsWith("http:")) {
        return say("The server doesn't understand that. Maybe it takes only https there");
    }
    return REASONS[status]?.() ?? say("The server didn't do it. Its answer was {status}", { status: String(status) });
}

type Ask = (method: string, path: string, along: { headers?: Record<string, string> }) => Promise<Response>;
type Asked = Pick<Entry, "path" | "size">;

/** The bytes of a file that `ask` gets from a server, or only the first `length` of them. */
export async function* bytesOf(ask: Ask, { path, size }: Asked, length = Infinity): AsyncIterableIterator<Uint8Array> {
    if (size === 0) return;
    // Of an empty file there is no first part to ask for. One whose size nobody says can be that.
    const headers = size && length < Infinity ? { range: `bytes=0-${length - 1}` } : undefined;
    yield* bytesIn(await ask("GET", path, { headers }), length);
}

/** The bytes that an answer brings, or only the first `length` of them. */
export async function* bytesIn({ body }: Response, length = Infinity): AsyncIterableIterator<Uint8Array> {
    const reader = body?.getReader();
    // Some servers give the whole file though they were asked for a part.
    let left = length;
    try {
        while (reader && left > 0) {
            const { value } = await reader.read();
            if (!value) return;
            yield value.subarray(0, left);
            left -= value.length;
        }
    } finally {
        await reader?.cancel();
    }
}
