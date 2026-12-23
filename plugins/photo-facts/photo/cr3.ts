// CR3, the raw files of Canon's newer cameras. They are made of boxes, and each directory of EXIF has one of its own.

import { boxesIn, boxIn } from "./boxes.ts";
import { blockIn, directoryAt, type Directory } from "./directories.ts";
import type { Found } from "./found.ts";
import { partOf, type Source } from "./source.ts";
import { rawSize } from "./tiff.ts";

/** What stands at the beginning of the boxes that Canon and Adobe have defined for themselves. */
const CANON = "85c0b687820f11e08111f4ce462b6a48";
const ADOBE = "be7acfcb97a942e89c71999491e3afac";

export async function readCr3(source: Source): Promise<Found | undefined> {
    const [type, movie] = [await boxIn(source, "ftyp"), await boxIn(source, "moov")];
    const own = type?.at === 0 && movie ? await ownBox(movie.body, CANON) : undefined;
    if (!own) return undefined;
    const directoryIn = async (name: string): Promise<Directory | undefined> => {
        const box = await boxIn(own, name);
        const block = box && (await blockIn(box.body));
        return block && directoryAt(block, block.first);
    };
    const main = await directoryIn("CMT1");
    const exif = { main, shot: await directoryIn("CMT2"), place: await directoryIn("CMT4") };
    const xmp = await ownBox(source, ADOBE);
    return {
        format: "Raw",
        size: await rawSize(exif, main ? [main] : []),
        exif: [exif],
        xmp: xmp ? [xmp] : [],
        iptc: [],
        texts: [],
    };
}

/** What is in the box with this sign, behind it. */
async function ownBox(source: Source, sign: string): Promise<Source | undefined> {
    for await (const { name, body } of boxesIn(source)) {
        if (name !== "uuid") continue;
        const own = Array.from(await body.read(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
        if (own === sign) return partOf(body, 16);
    }
    return undefined;
}
