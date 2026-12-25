// Servers that are made up, and the plugin started with one of them. Those that keep files have them in memory.

import assert from "node:assert/strict";
import { startGlint, type Glint, type Page } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";
import type { Server } from "../server.ts";

/** Files by their paths: "photos/cat.jpg". A folder has a `/` at its end, and nothing in it. */
export type Files = Map<string, Uint8Array<ArrayBuffer>>;

/** A server that is made up. */
export interface Made {
    /** What the person has filled in about it, and its password or key. */
    server: Server;
    secret: string;
    files: Files;
    /** What it was asked for, in this order: "PUT /files/cat.jpg". */
    asked: string[];
    network(request: Request): Promise<Response>;
}

type Options = Omit<Partial<Parameters<typeof startGlint>[0]>, "network">;

/** What answers in the place of a server, or nothing when that one is to do it. */
type Instead = (request: Request) => Response | undefined | Promise<Response | undefined>;

/** Starts the plugin with a server that was added before. */
export function startWith({ server, secret, network }: Made, options: Options = {}, instead?: Instead): Promise<Glint> {
    const { access } = server;
    assert.ok(access.kind !== "sftp");
    return startGlint({
        plugin,
        manifest,
        stored: { servers: [server] },
        secrets: secret ? { [`server ${server.id}`]: secret } : {},
        servers: [new URL(access.address).origin],
        network: async (request) => (await instead?.(request)) ?? network(request),
        ...options,
    });
}

/** Opens the place, and the server that was added before. */
export async function openPlace(glint: Glint): Promise<Page> {
    const page = await glint.place("Servers");
    await page.open(0);
    return page;
}

/** The names in the first table of a page. */
export const names = ({ rows }: Page): string[] => rows.map(([name]) => name);

/** The texts of a page as a person reads them. In Markdown, some signs have a `\` before them. */
export const read = ({ texts }: Page): string[] => texts.map((text) => text.replace(/\\(.)/g, "$1"));

export function rowOf(page: Page, name: string): number {
    const row = names(page).indexOf(name);
    assert.ok(row >= 0, `“${name}” isn't among ${names(page).join(", ")}`);
    return row;
}

export const tick = (page: Page, ...all: string[]) => page.tick(...all.map((name) => rowOf(page, name)));
export const open = (page: Page, name: string) => page.open(rowOf(page, name));

export const filesOf = (texts: Record<string, string>): Files =>
    new Map(Object.entries(texts).map(([path, text]) => [path, bytesOf(text)]));

/** The files with their texts, in the order of their paths. */
export const textsOf = (files: Files): Record<string, string> =>
    Object.fromEntries(
        [...files]
            .sort(([one], [other]) => (one < other ? -1 : 1))
            .map(([path, bytes]) => [path, new TextDecoder().decode(bytes)]),
    );

export const bytesOf = (text: string) => new TextEncoder().encode(text);

/** Bytes that differ, so that none can be in a wrong place without a test seeing it. */
export function manyBytes(length: number): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(length);
    for (let at = 0, state = 1; at < length; at += 1) {
        state = (state * 48271) % 0x7fffffff;
        bytes[at] = state;
    }
    return bytes;
}

/** Bytes as they come from a server or a disk: one part after another. */
export async function* inTurn(...parts: Uint8Array<ArrayBuffer>[]) {
    yield* parts;
}

/** The part of a file that a request asks for in `Range`, or all of it. */
export function partOf(bytes: Uint8Array<ArrayBuffer>, { headers }: Request): Response {
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(headers.get("range") ?? "") ?? [];
    // Nothing is there, as in an empty file.
    if (Number(first) >= bytes.length) return new Response(null, { status: 416 });
    const part = first ? bytes.slice(Number(first), Number(last) + 1) : bytes;
    return new Response(part, { status: first ? 206 : 200, headers: { "content-length": String(part.length) } });
}

/** Waits until something is so. What goes on in the background has no other end to wait for. */
export async function until(isSo: () => boolean): Promise<void> {
    while (!isSo()) await new Promise((done) => setTimeout(done, 5));
}
