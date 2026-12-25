// What a JPEG 2000 says of itself beside its picture. It is made of boxes: how long one is, its name, and what it has.

import { integerAt, joined, latin, type Bytes } from "../pdf/bytes.ts";

/** The boxes with any words, with what a camera wrote (EXIF, XMP), and with addresses, rights and labels. */
const SAYING = ["xml ", "uuid", "uinf", "jp2i", "asoc"];

/** A JPEG 2000 without the boxes that only say something of it. */
export function bareJpeg2000(bytes: Bytes): Bytes {
    const kept: Bytes[] = [];
    for (let at = 0; at < bytes.length;) {
        const [size, name] = [integerAt(bytes, at, 4), latin(bytes.subarray(at + 4, at + 8))];
        // With a 1, the length stands behind the name. The last box can have a 0, and goes on to the end.
        const length = size === 1 ? integerAt(bytes, at + 8, 8) : size || bytes.length - at;
        // Where there are no boxes at all, this is no length, and the picture is all there is.
        const isWhole = length >= 8 && at + length <= bytes.length;
        const isSaying = SAYING.includes(name);
        // An `ftbl` says where in the file the picture's pieces are, and a picture can follow behind a wrong length.
        if (name === "ftbl" || (isSaying && !isWhole)) return bytes;
        const end = isWhole ? at + length : bytes.length;
        if (!isSaying) kept.push(bytes.subarray(at, end));
        at = end;
    }
    return joined(kept);
}
