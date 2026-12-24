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
    const { name, size = 0, modified } = file;
    const isPicture = PICTURE.test(name) && size <= MOST;
    const remote = await desk.connections.to(folder.server, signal);
    const parts: Uint8Array[] = [];
    let has = 0;
    for await (const part of remote.read(file, isPicture ? undefined : HEAD)) {
        parts.push(part);
        has += part.length;
        await desk.progress(has, isPicture ? size : Math.min(size, HEAD), name);
    }
    const seen = isPicture ? ui.picture(joined(parts), name) : beginning(joined(parts), size);
    desk.turnTo(() =>
        ui.page(
            name,
            seen,
            ui.facts([
                [say("Size"), { size }],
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

/** What there is to see of the first bytes of a file. */
function beginning(bytes: Uint8Array, size: number): Content {
    const isUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
    if (bytes.includes(0) && !isUtf16) {
        return ui.note(say("There is nothing to see of such a file here. Download it to open it"));
    }
    return [
        // It can end in the middle of a letter, which is left out.
        ui.code(new TextDecoder(isUtf16 ? "utf-16le" : "utf-8").decode(bytes, { stream: true })),
        size > bytes.length && ui.text(say("This is its beginning.")),
    ];
}
