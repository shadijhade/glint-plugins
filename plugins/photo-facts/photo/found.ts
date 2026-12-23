// What the readers of all formats give: where in the file the things stand that a photo says of itself.

import type { Bytes } from "./bytes.ts";
import type { Edit } from "./edit.ts";
import type { Exif } from "./exif.ts";
import type { Source } from "./source.ts";

export interface Size {
    readonly width: number;
    readonly height: number;
}

/** What has to stay of what a photo says, so that it looks as it did. */
export interface Look {
    /** From 1 to 8, as EXIF counts them. 1 is upright. */
    readonly orientation: number;
    /** Whether its colors are those of Adobe RGB, and only EXIF says so. */
    readonly isAdobeRgb: boolean;
}

/** What a photo says of itself. */
export interface Said {
    /** What cameras write. When there is more than one, the first is that of the photo itself. */
    readonly exif: readonly Exif[];
    /** Where the two others stand, which programs write. */
    readonly xmp: readonly Source[];
    readonly iptc: readonly Source[];
    /** Where the time stands that the format itself has a place for. Windows takes the date of a PNG from there. */
    readonly created?: Source;
}

export interface Found extends Said {
    /** What the format is called. */
    readonly format: string;
    /** How large the picture is as it is stored. It can lie on its side there. */
    readonly size?: Size;
    /** Whether the format itself says that it lies on its side, as HEIC does. Then nobody looks at EXIF for that. */
    readonly isOnItsSide?: boolean;
    /** What the colors are exactly (ICC). */
    readonly profile?: Bytes;
    /** When the picture was changed, if the format itself has a place for that. */
    readonly changed?: Date;
    /** Texts that the format itself has a place for, with their names. */
    readonly texts: readonly (readonly [name: string, text: string])[];
    /** Parts that can't be read here: what programs keep for themselves or have packed, and what a damaged place hides. */
    readonly unread?: readonly Source[];
    /** What other photos in the same file say: a preview, or a picture behind the picture. */
    others?(): AsyncIterable<Said>;
    /** What else is in the file behind the picture: phones hide a video there. There can be nothing in it. */
    behind?(): Promise<Source>;
    /** What has to change so that nothing is left but the picture and its `look`. Of a raw file, more than that is needed. */
    bare?(look: Look): Promise<Edit[]>;
    /** Adds to changes inside of the parts what else has to be right in the file then. */
    sealed?(edits: readonly Edit[]): Promise<Edit[]>;
}

/** What is asked of a reader. */
export type Reader = (source: Source, isQuick: boolean) => Promise<Found | undefined>;
