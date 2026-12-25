// A look at a file on a server, without keeping it.

import { ui, type Content } from "glint";
import { joined } from "../bytes.ts";
import type { Entry } from "../remote.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";
import { download } from "./download.ts";
import type { Folder } from "./folder.ts";

const PICTURE = /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i;

/** The most bytes of a picture that are fetched for a look. */
const MOST = 32 << 20;

/** How much is read of any other file. It is shown when it is a text. */
const HEAD = 64 << 10;

export async function look(desk: Desk, folder: Folder, file: Entry, signal: AbortSignal): Promise<void> {
    const { name, size, modified } = file;
    const isPicture = PICTURE.test(name) && (size ?? 0) <= MOST;
    const most = isPicture ? MOST : HEAD;
    const all = size && Math.min(size, most);
    const remote = await desk.connections.to(folder.server, signal);
    const parts: Uint8Array[] = [];
    let has = 0;
    // Whether there is more is seen by one byte of it. Not each server says a size, and a file can have grown since.
    for await (const part of remote.read(file, isPicture ? undefined : HEAD + 1)) {
        parts.push(part);
        has += part.length;
        await (all ? desk.progress(Math.min(has, all), all, name) : desk.progress(name));
        if (has > most) break;
    }
    const isWhole = isPicture && has <= MOST;
    const seen = isWhole ? ui.picture(joined(parts), name) : beginning(joined(parts));
    desk.turnTo(() =>
        ui.page(
            name,
            seen,
            ui.facts([
                [say("Size"), size === undefined ? null : { size }],
                [say("Changed"), modified],
            ]),
            ui.button(
                say("Download…"),
                async ({ signal }) => {
                    desk.goBack();
                    await download(desk, folder, [file], signal);
                },
                { icon: "download" },
            ),
            ui.button(say("Back"), desk.goBack, { icon: "arrow-left", keys: "Escape" }),
        ),
    );
}

/** What there is to see of a file that begins with these `bytes`. */
function beginning(bytes: Uint8Array): Content {
    const head = bytes.subarray(0, HEAD);
    const isUtf16 = head[0] === 0xff && head[1] === 0xfe;
    if (head.includes(0) && !isUtf16) {
        return ui.note(say("There is nothing to see of such a file here. Download it to open it"));
    }
    return [
        // It can end in the middle of a letter, which is left out.
        ui.code(new TextDecoder(isUtf16 ? "utf-16le" : "utf-8").decode(head, { stream: true })),
        bytes.length > HEAD && ui.text(say("This is its beginning.")),
    ];
}
