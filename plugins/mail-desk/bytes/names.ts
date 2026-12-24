// What strangers wrote, as a person may see it, and as the name of a file. In both of them signs can stand that nobody
// sees and that make a text look like another one.

/** Turns the letters behind it around: with it, "invoice\u202efdp.exe" looks like "invoiceexe.pdf". */
const OVERRIDES = /[\u202d\u202e]/g;

/** They only say in which direction a part of the text is read. A page and a list keep the texts on them apart. */
const DIRECTIONS = /[\u202a-\u202c\u2066-\u2069]/g;

/** All that have no picture of their own, but for tabs and the ends of lines. */
const CONTROLS = /[\0-\x08\x0b-\x1f\x7f-\x9f]/g;

const codeOf = (sign: string): string => `[U+${sign.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}]`;

/** What a stranger wrote, with the signs that deceive shown as what they are. */
export const revealed = (text: string): string =>
    text.replace(DIRECTIONS, "").replace(OVERRIDES, codeOf).replace(CONTROLS, codeOf);

/** The same in one line. */
export const visible = (text: string): string => revealed(text.replace(/[\t\r\n]+/g, " ")).trim();

/** What no file can be called in Windows, whatever its type is. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i;

/** The longest name without its type. A path can have only 260 letters in many programs. */
const LONGEST = 120;

/** Signs that nobody sees. In a name they only hide what it is. */
const UNSEEN = /[\0-\x1f\x7f-\x9f\xad\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;

/**
 * A name that a file can have, made of a `text` that anybody wrote. It is one name, whatever folders stand in it, and
 * `otherwise` when nothing is left.
 */
export function fileName(text: string, otherwise: string): string {
    const plain = text
        .replace(UNSEEN, "")
        .replace(/[\\/|]/g, "-")
        .replace(/[:*?"<>]/g, "")
        .replace(/\s+/g, " ")
        .toWellFormed()
        .trim();
    const [type] = /\.[^. ]{1,16}$/.exec(plain) ?? [""];
    const stem = plain.slice(0, plain.length - type.length).slice(0, LONGEST);
    // An emoji is two characters, and its first half alone is none.
    const name = (stem.replace(/[\ud800-\udbff]$/, "").trimEnd() + type).replace(/[ .]+$/, "").replace(RESERVED, "_$1");
    return name.replace(/^[ .-]+$/, "") || otherwise;
}

/** The types of files for what mail attaches without a name. */
const TYPES = new Map(
    Object.entries({
        "application/gzip": "gz",
        "application/msword": "doc",
        "application/ms-tnef": "dat",
        "application/pdf": "pdf",
        "application/pgp-signature": "asc",
        "application/pkcs7-mime": "p7m",
        "application/pkcs7-signature": "p7s",
        "application/rtf": "rtf",
        "application/vnd.ms-excel": "xls",
        "application/vnd.ms-powerpoint": "ppt",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
        "application/xml": "xml",
        "application/zip": "zip",
        "audio/mpeg": "mp3",
        "audio/mp4": "m4a",
        "image/jpeg": "jpg",
        "image/svg+xml": "svg",
        "image/tiff": "tif",
        "image/x-icon": "ico",
        "message/delivery-status": "txt",
        "message/rfc822": "eml",
        "text/calendar": "ics",
        "text/directory": "vcf",
        "text/plain": "txt",
        "text/rfc822-headers": "txt",
        "text/vcard": "vcf",
        "text/x-vcard": "vcf",
        "video/quicktime": "mov",
    }),
);

/** The type of the files that have this `type` in a mail: "png" for "image/png". */
export function endingOf(type: string): string {
    const [, short] = /^(?:image|audio|video|text)\/([a-z0-9]{2,5})$/.exec(type) ?? [];
    return TYPES.get(type) ?? short ?? "bin";
}
