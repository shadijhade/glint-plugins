// What the tests of Mail Desk share: Glint with the plugin in it, and messages that are put together here.

import assert from "node:assert/strict";
import { type FileAbout, type FileData, type Glint, startGlint } from "glint/test";
import { type Bytes, bytesOf } from "../bytes/bytes.ts";
import plugin from "../main.ts";
import type { Message } from "../mail/message.ts";
import { messageOf } from "../mail/open.ts";
import type { Block } from "../text/blocks.ts";
import { piecesOf } from "../text/markdown.ts";
import manifest from "../plugin.json" with { type: "json" };

type Files = Record<string, FileData | FileAbout>;
type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest" | "files">;

/** Glint with these files. Once it is there, a test can also call those functions that say something to the person. */
export const desk = (files: Files = {}, options: Options = {}): Promise<Glint> =>
    startGlint({ plugin, manifest, files, ...options });

/**
 * Fails when the `work` with a text of a megabyte takes seconds. Whatever goes over such a text once is done in a fraction
 * of one, and what looks at all of it again for each of its parts takes far longer.
 */
export async function isQuick(what: string, work: () => unknown): Promise<void> {
    const start = performance.now();
    await work();
    const time = performance.now() - start;
    assert.ok(time < 5_000, `${JSON.stringify(what)}: ${Math.round(time)} ms`);
}

/** Lines that end as those of a message do on the internet. */
export const lines = (...texts: readonly string[]): string => texts.join("\r\n");

/** A part of a message. */
export const part = (type: string, body: string, ...fields: readonly string[]): string =>
    lines(`Content-Type: ${type}`, ...fields, "", body);

let borders = 0;

/** Parts that are together in one. */
export function several(kind: string, ...parts: readonly string[]): string {
    borders += 1;
    const border = `--border-${borders}`;
    const inside = parts.flatMap((one) => [border, one]);
    return part(`multipart/${kind}; boundary="${border.slice(2)}"`, lines(...inside, `${border}--`, ""));
}

/** A part that is a file. */
export function file(name: string, data: string | Bytes, type = "application/octet-stream", id = ""): string {
    const bytes = typeof data === "string" ? bytesOf(data) : data;
    return part(
        `${type}; name="${name}"`,
        bytes.toBase64().replace(/.{76}(?=.)/g, "$&\r\n"),
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: ${id ? "inline" : "attachment"}; filename="${name}"`,
        ...(id ? [`Content-ID: <${id}>`] : []),
    );
}

/** A picture that is small enough for a test: a GIF with one pixel. */
export const PICTURE = Uint8Array.fromBase64("R0lGODlhAQABAIAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==");

/** When {@link mail} was sent. */
export const SENT = Date.UTC(2026, 11, 23, 9, 11, 12);

const USUAL = {
    From: "Anna Berg <anna@example.com>",
    To: "Ben <ben@example.org>",
    Date: "Wed, 23 Dec 2026 10:11:12 +0100",
    Subject: "Offer for the roof",
};

/** A message from Anna to Ben with a part in it. Its `fields` stand in place of the usual ones, or behind them. */
export function mail(fields: Readonly<Record<string, string>> = {}, content = part("text/plain", "Hello")): string {
    const head = Object.entries({ ...USUAL, ...fields }).filter(([, value]) => value);
    return lines(...head.map(([name, value]) => `${name}: ${value}`), content);
}

/** Messages as they stand in a mailbox. */
export const box = (...messages: readonly string[]): string =>
    messages.map((message) => `From - Wed Dec 23 09:11:12 2026\r\n${message}\r\n\r\n`).join("");

/** The message that is attached to another one, as the first file there or as the one at this place. */
export const attachedMessage = async ({ attachments }: Message, at = 0): Promise<Message> =>
    (await messageOf(attachments[at])?.()) ?? assert.fail("It is no message");

/** What is read as Markdown, with a picture as the source that the text has for it. */
export const markdown = (blocks: readonly Block[]): string =>
    piecesOf(blocks)
        .map((piece) => (typeof piece === "string" ? piece : `[picture ${piece.source}]`))
        .join("\n\n");
