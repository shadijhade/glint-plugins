// Sends a large file to S3 in parts, several at once. The service puts them together when all are there.

import { format, type Item } from "glint";
import { inPieces } from "../bytes.ts";
import type { Leftovers } from "../leftovers.ts";
import { inParallel } from "../parallel.ts";
import type { Done } from "../remote.ts";
import { say } from "../words.ts";
import { readXml, textAt } from "../xml.ts";
import type { Asker } from "./ask.ts";
import { throwIfRefused } from "./refusal.ts";

/** How large a part is. A file that has no more is sent in one go. */
export const PART = 8 << 20;

/** How many parts there can be. So those of a very large file are larger, up to what fits into memory. */
const MOST = 10_000;
const LARGEST = 32 << 20;

/** How many bytes of a file are on their way at once. */
const UNDER_WAY = 3 * PART;

/** Writes `file` to `path`. Until it is whole, `left` knows of its parts. */
export async function sendParts(
    { ask }: Asker,
    path: string,
    file: Item,
    { type, left, sent }: { type: string; left: Leftovers; sent: Done },
): Promise<void> {
    // All of them have to be of one size, but for the last.
    const length = Math.max(PART, Math.ceil(file.size / MOST));
    if (length > LARGEST) {
        throw new Error(say("Files of more than {size} can't be sent to S3", { size: format.size(MOST * LARGEST) }));
    }
    const begun = await ask("POST", path, { query: { uploads: "" }, headers: { "content-type": type } });
    const upload = textAt(readXml(await begun.text()), "UploadId");

    await left.during(JSON.stringify([path, upload]), true, async () => {
        const tags: string[] = [];
        const atOnce = Math.max(1, Math.floor(UNDER_WAY / length));
        await inParallel(inPieces(file.stream(), length), atOnce, async ({ at, piece }) => {
            const number = at / length + 1;
            const query = { partNumber: String(number), uploadId: upload };
            const { headers, body } = await ask("PUT", path, { query, body: piece });
            await body?.cancel();
            tags[number - 1] = headers.get("etag") ?? "";
            await sent(piece.length);
        });
        const parts = tags.map((tag, at) => `<Part><PartNumber>${at + 1}</PartNumber><ETag>${tag}</ETag></Part>`);
        const all = `<CompleteMultipartUpload>${parts.join("")}</CompleteMultipartUpload>`;
        const query = { uploadId: upload };
        await throwIfRefused(await ask("POST", path, { query, body: new TextEncoder().encode(all) }));
    });
}

/** Has the service throw away the parts of a file that never became whole. */
export async function dropParts({ does }: Asker, what: string): Promise<void> {
    const [path, upload]: [string, string] = JSON.parse(what);
    await does("DELETE", path, { query: { uploadId: upload } });
}
