// Shows what a message says, with its pictures where they belong, and below it the pictures that are attached.

import { type Content, pictureOf, ui } from "glint";
import { type Bytes, bytesOf } from "../bytes/bytes.ts";
import { fromDataAddress } from "../bytes/encodings.ts";
import { bytesIn, isPicture, nameOf } from "../mail/files.ts";
import type { Attachment } from "../mail/message.ts";
import type { Text } from "../mail/text.ts";
import type { Shown } from "../text/blocks.ts";
import { piecesOf } from "../text/markdown.ts";
import { say } from "../words.ts";

/** How much of a text is shown. Glint takes 256 KB and 200 blocks for a page, and not all of them are for this. */
const MOST_TEXT = 150_000;
const MOST_PIECES = 120;

/** How many pictures are shown, and how many bytes they have in all. They go to Glint each time the page is drawn. */
const MOST_PICTURES = 20;
const MOST_BYTES = 2 ** 25;

/** How wide a picture is at most, in pixels. */
const WIDEST = 1200;

export async function textOn(text: Text, files: readonly Attachment[]): Promise<Content[]> {
    const { blocks, webPictures, pictureAt } = text;
    const draw = drawer();
    const content: Content[] = [];
    let size = 0;
    let isWhole = true;
    for (const piece of piecesOf(blocks)) {
        const isText = typeof piece === "string";
        if (isText) size += bytesOf(piece).length;
        if (size > MOST_TEXT || content.length === MOST_PIECES) {
            isWhole = false;
            break;
        }
        const block = isText ? ui.text(piece) : await draw(() => bytesAt(piece, pictureAt), piece.alt, piece.width);
        if (block === false) isWhole = false;
        content.push(block);
    }
    if (!isWhole) content.push(ui.note(say("There is more in it than the page shows. “Convert…” writes all of it")));
    if (webPictures > 0) {
        const left = "{n} pictures from the web are left out. Loading them tells the sender that you read the message";
        content.push(ui.note(say(left, { n: webPictures })));
    }
    for (const file of files.filter(isPicture)) content.push(await draw(() => bytesIn(file), nameOf(file)));
    return content;
}

async function bytesAt({ source }: Shown, pictureAt: Text["pictureAt"]): Promise<Bytes | undefined> {
    if (/^data:/i.test(source)) return fromDataAddress(source);
    const file = pictureAt(source);
    return file && bytesIn(file);
}

/** Makes blocks of pictures: `false` where there is no more room for one, and nothing of one that can't be read. */
function drawer() {
    let count = 0;
    let size = 0;
    return async (read: () => Promise<Bytes | undefined>, alt: string, width = WIDEST): Promise<Content> => {
        if (count === MOST_PICTURES) return false;
        const bytes = await read();
        if (!bytes) return undefined;
        if (size + bytes.length > MOST_BYTES) return false;
        count += 1;
        size += bytes.length;
        return ui.picture(pictureOf(bytes).fit(Math.min(width, WIDEST)), alt);
    };
}
