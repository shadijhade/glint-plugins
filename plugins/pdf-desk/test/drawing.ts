// Small pictures, and a Glint that draws: in a test it only says what it would.

import { pictureOf, type Picture } from "glint";
import { bytesOf, fromBase64, textIn } from "./making.ts";

/** 8 by 4 pixels, 144 to an inch, written by Pillow 13: `image.save(file, "JPEG", quality=50, optimize=True)`. */
export const JPEG = fromBase64(`
    /9j/4AAQSkZJRgABAQEAkACQAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBk
    eFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAEAAgD
    ASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABgQAQEAAwAAAAAAAAAAAAAAAAAFBCEj/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABwR
    AAEDBQAAAAAAAAAAAAAAAAIAAQMEEhMhMf/aAAwDAQACEQMRAD8AT5GHrmABKZXdSKCQ8Lbdf//Z
`);

/** 4 by 2 pixels in full color, 144 to an inch, by Pillow too. */
export const PNG = fromBase64(`
    iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAACXBIWXMAABYlAAAWJQFJUiTwAAAAFklEQVR4nGNkYGC3YWCAIBaGFAY4AAASsQEl
    QoofTgAAAABJRU5ErkJggg==
`);

/** The same with 4 colors in a palette. */
export const PNG_PALETTE = fromBase64(`
    iVBORw0KGgoAAAANSUhEUgAAAAQAAAACAgMAAAACxpXwAAAADFBMVEV4ZAcAZAd4AAcAAAdguowmAAAADElEQVR4nGN4xeAAAAMCAStfLPDtAAAA
    AElFTkSuQmCC
`);

/** The same with how solid each pixel is: 0, 50, 100, 255 in the first row, and 255, 255, 1, 2 in the second. */
export const PNG_SEE_THROUGH = fromBase64(`
    iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAIElEQVR4nGNkYGBnsGFgMILi2SwMKQz/GSCAiYGBYR4AOrIDw/DuntEAAAAASUVO
    RK5CYII=
`);

/** A PNG with these parts between its header, which has 4 by 2 pixels, and its end. */
export function pngOf(
    bits: number,
    color: number,
    parts: Record<string, Uint8Array>,
    isInterlaced = false,
): Uint8Array {
    const header = Uint8Array.of(0, 0, 0, 4, 0, 0, 0, 2, bits, color, 0, 0, Number(isInterlaced));
    const chunks = Object.entries({ IHDR: header, ...parts, IEND: new Uint8Array() }).map(([name, bytes]) => {
        const length = String.fromCharCode(bytes.length >> 8, bytes.length & 255);
        // Nobody looks at the sums here, which are the last four bytes.
        return `\0\0${length}${name}${textIn(bytes)}\0\0\0\0`;
    });
    return bytesOf(`\x89PNG\r\n\x1a\n${chunks.join("")}`);
}

/** {@link JPEG} with another part at its beginning: of which kind it is, and what stands in it. */
export function jpegWith(kind: number, text: string, jpeg = JPEG): Uint8Array {
    const length = text.length + 2;
    return Uint8Array.of(0xff, 0xd8, 0xff, kind, length >> 8, length & 255, ...bytesOf(text), ...jpeg.subarray(2));
}

/** {@link JPEG} with an EXIF part that says how the camera was held. */
export function jpegHeld(orientation: number): Uint8Array {
    const turned = String.fromCharCode(orientation);
    return jpegWith(0xe1, `Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0${turned}\0\0\0\0\0\0`);
}

/** {@link JPEG} that says it is of another size and has so many colors, and with so many more bytes. */
export function jpegOf(width: number, height: number, { more = 0, colors = 3 } = {}): Uint8Array {
    const jpeg = new Uint8Array(JPEG.length + more);
    jpeg.set(JPEG);
    const frame = jpeg.findIndex((byte, at) => byte === 0xff && jpeg[at + 1] === 0xc0);
    new DataView(jpeg.buffer).setUint32(frame + 5, height * 65536 + width);
    jpeg[frame + 9] = colors;
    return jpeg;
}

/** Has Glint write what `encode` gives for each picture while `work` runs. */
export async function drawing<Result>(encode: Picture["encode"], work: () => Promise<Result>): Promise<Result> {
    const drawer: Pick<Picture, "encode"> = Object.getPrototypeOf(pictureOf(JPEG));
    const own = drawer.encode;
    drawer.encode = encode;
    try {
        return await work();
    } finally {
        drawer.encode = own;
    }
}
