// What the tests of PDF Desk share: Glint with the plugin in it, PDFs that are built here, and a look at those it writes.

import assert from "node:assert/strict";
import { plugin as pluginOf, type Item } from "glint";
import { startGlint, type Glint } from "glint/test";
import plugin from "../main.ts";
import { contentOf } from "../pdf/content.ts";
import { openPdf, type Pdf } from "../pdf/file.ts";
import { dictOfPage } from "../pdf/pages.ts";
import manifest from "../plugin.json" with { type: "json" };

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest">;

export const desk = (options: Options): Promise<Glint> => startGlint({ plugin, manifest, ...options });

/** The bytes of a text with one of them in each character. */
export const bytesOf = (text: string): Uint8Array => Uint8Array.from(text, (sign) => sign.charCodeAt(0));

/** The bytes that stand in a text as base64, in which there can be spaces and new lines. */
export const fromBase64 = (text: string): Uint8Array => bytesOf(atob(text));

/** The text with a character for each byte. */
export const textIn = (bytes: Uint8Array): string => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

/** An object with a stream. */
export const stream = (text: string, about = ""): string =>
    `<<${about}/Length ${text.length}>>\nstream\n${text}\nendstream`;

/** A PDF as the first programs wrote it: `objects` by their numbers, and a table of where each of them is. */
export function pdfOf(objects: Record<number, string>, { trailer = "", before = "" } = {}): Uint8Array {
    let text = `${before}%PDF-1.4\n`;
    const rows = ["0000000000 65535 f \n"];
    const last = Math.max(...Object.keys(objects).map(Number));
    for (let number = 1; number <= last; number += 1) {
        const object = objects[number];
        const at = `${text.length - before.length}`.padStart(10, "0");
        rows.push(object === undefined ? "0000000000 00000 f \n" : `${at} 00000 n \n`);
        if (object !== undefined) text += `${number} 0 obj\n${object}\nendobj\n`;
    }
    const start = text.length - before.length;
    const table = `xref\n0 ${rows.length}\n${rows.join("")}`;
    return bytesOf(
        `${text}${table}trailer\n<</Size ${rows.length}/Root 1 0 R${trailer}>>\nstartxref\n${start}\n%%EOF\n`,
    );
}

/**
 * What can be added to a {@link book}. Its pages are the objects from 11 on, and what is on them those from 101 on, or
 * behind the pages when there are more than 90.
 */
interface Additions {
    /** What the catalog says besides, and what page `number` does. */
    readonly catalog?: string;
    readonly page?: (number: number) => string;
    readonly objects?: Record<number, string>;
    readonly trailer?: string;
}

/** The objects of a document with `count` pages, on each of which stands "Page 1" or whatever its number is. */
export function objectsOfBook(count: number, { catalog = "", page = () => "", objects = {} }: Additions = {}) {
    const numbers = Array.from({ length: count }, (_, at) => at + 1);
    const all: Record<number, string> = {
        1: `<</Type/Catalog/Pages 2 0 R${catalog}>>`,
        2: `<</Type/Pages/Count ${count}/Kids[${numbers.map((number) => `${number + 10} 0 R`).join(" ")}]>>`,
        3: "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    };
    for (const number of numbers) {
        const resources = page(number).includes("/Resources") ? "" : "/Resources<</Font<</F 3 0 R>>>>";
        const content = number + Math.max(100, count + 10);
        const contents = `/Parent 2 0 R/MediaBox[0 0 200 100]/Contents ${content} 0 R`;
        all[number + 10] = `<</Type/Page${contents}${resources}${page(number)}>>`;
        all[content] = stream(`BT /F 12 Tf 20 40 Td (Page ${number}) Tj ET`);
    }
    return { ...all, ...objects };
}

export const book = (count: number, additions: Additions = {}): Uint8Array =>
    pdfOf(objectsOfBook(count, additions), { trailer: additions.trailer });

/** Has `work` run as the function of a command that gets these files. */
export async function withItems<Result>(
    files: Options["files"] & {},
    work: (items: Item[]) => Promise<Result>,
): Promise<Result> {
    const results: Result[] = [];
    const failures: unknown[] = [];
    const works = pluginOf({
        commands: {
            async work({ items }) {
                await work(items).then(
                    (result) => results.push(result),
                    (failure: unknown) => failures.push(failure),
                );
            },
        },
    });
    const about = { commands: [{ label: "Work", call: "work" }], may: [{ read: "chosen" }] };
    const glint = await startGlint({ plugin: works, manifest: about, files });
    await glint.run("Work", ...Object.keys(files));
    if (failures.length) throw failures[0];
    return results[0];
}

/** What `work` makes of a PDF that the plugin has opened. */
export function reading<Result>(bytes: Uint8Array, work: (pdf: Pdf) => Promise<Result>): Promise<Result> {
    return withItems({ "C:\\Read.pdf": bytes }, async ([item]) => work(await openPdf(item)));
}

/** What stands on each page of a {@link book}, or of what became of one. */
export function textsOn(bytes: Uint8Array): Promise<string[]> {
    return reading(bytes, (pdf) =>
        Promise.all(
            pdf.pages.map(async (page) => {
                const content = textIn(await contentOf(await dictOfPage(page)));
                return Array.from(content.matchAll(/\(([^)]*)\) Tj/g), ([, text]) => text).join(" ");
            }),
        ),
    );
}

/**
 * Reads a file that the plugin wrote as strictly as can be, and without the plugin's reader: each object has to stand just
 * where the table says, and each stream to be just as long as it says.
 */
export async function assertSound(bytes: Uint8Array): Promise<void> {
    const text = textIn(bytes);
    const streamAt = async (at: number) => {
        const found = /^\d+ 0 obj\n<<([^]*?)>>\nstream\n/.exec(text.slice(at));
        assert.ok(found, `there is no stream at ${at}`);
        const [head, dict] = found;
        const numberOf = (key: string) => Number(new RegExp(`/${key} (\\d+)`).exec(dict)?.[1]);
        const [begin, end] = [at + head.length, at + head.length + numberOf("Length")];
        assert.ok(text.startsWith("\nendstream\nendobj\n", end), `the stream at ${at} isn't as long as it says`);
        const isPacked = dict.includes("/Filter /FlateDecode");
        return { dict, numberOf, bytes: isPacked ? await inflated(bytes.slice(begin, end)) : bytes.slice(begin, end) };
    };
    const start = Number(/\nstartxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    const table = await streamAt(start);
    const width = Number(/\/W \[1 (\d) 1\]/.exec(table.dict)?.[1]);
    assert.equal(table.bytes.length, table.numberOf("Size") * (width + 2));
    for (let number = 1; number < table.numberOf("Size"); number += 1) {
        const row = [...table.bytes.subarray(number * (width + 2), (number + 1) * (width + 2))];
        const place = row.slice(1, -1).reduce((sum, byte) => sum * 256 + byte, 0);
        if (row[0] === 1) {
            assert.ok(text.startsWith(`${number} 0 obj\n`, place), `object ${number} isn't where the table says`);
            await streamAt(place);
        } else if (row[0] === 2) {
            const packAt = [...table.bytes.subarray(place * (width + 2) + 1, (place + 1) * (width + 2) - 1)];
            const pack = await streamAt(packAt.reduce((sum, byte) => sum * 256 + byte, 0));
            const heads = textIn(pack.bytes.subarray(0, pack.numberOf("First")))
                .trim()
                .split(" ")
                .map(Number);
            assert.equal(
                heads[row[row.length - 1] * 2],
                number,
                `object ${number} isn't in the pack that the table says`,
            );
        }
    }
}

async function inflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
    const plain = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(plain).arrayBuffer());
}
