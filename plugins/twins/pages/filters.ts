// Which files the person wants to have looked at.

import { format, ui, type Content } from "glint";
import type { Filter } from "../finding/files.ts";
import { say } from "../words.ts";

/** What the person has set. */
export interface Wanted {
    kind: "all" | "pictures" | "videos" | "sound" | "documents" | "other";
    /** The types for "other", as they were typed. */
    types: string;
    least: number;
    /** The names of folders, as they were typed. */
    skip: string;
}

/** As it is the first time. Programs have the same file in many places, and need each of them. */
export const FIRST: Wanted = {
    kind: "all",
    types: "",
    least: 1,
    skip: "Windows, Program Files, Program Files (x86), ProgramData, AppData, $Recycle.Bin, System Volume Information, node_modules, .git",
};

const TYPES = {
    pictures: "jpg jpeg png gif webp bmp tif tiff heic heif avif svg psd dng cr2 cr3 nef arw orf rw2 raf",
    videos: "mp4 m4v mov mkv avi wmv webm mpg mpeg 3gp mts m2ts",
    sound: "mp3 m4a flac wav ogg opus aac wma aif aiff",
    documents: "pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt md csv epub",
};

const KB = 1 << 10;
const MB = 1 << 20;

/** The least sizes to choose from. A file with nothing in it has no copies. */
const LEAST = [1, 100 * KB, MB, 10 * MB, 100 * MB, 1_000 * MB];

export function filterOf({ kind, types, least, skip }: Wanted): Filter {
    const listed = kind === "all" ? "" : kind === "other" ? types : TYPES[kind];
    const wanted = listed.toLowerCase().match(/[^\s,;.*]+/g);
    return { types: wanted ?? undefined, least, skip: skip.split(",").flatMap((name) => name.trim() || []) };
}

/** The fields for the kind of file. */
export function kindFields({ kind, types }: Wanted, set: (change: Partial<Wanted>) => void): Content {
    const kinds = [
        { value: "all", label: say("All files") },
        { value: "pictures", label: say("Pictures") },
        { value: "videos", label: say("Videos") },
        { value: "sound", label: say("Sound") },
        { value: "documents", label: say("Documents") },
        { value: "other", label: say("Other types") },
    ] as const;
    return [
        ui.choice(say("Look for"), kind, kinds, { change: (kind) => set({ kind }) }),
        kind === "other" &&
            ui.input(say("Types"), types, { placeholder: "iso, zip, 7z", change: (types) => set({ types }) }),
    ];
}

/** The fields for the size of files, and for where they are. */
export function placeFields({ least, skip }: Wanted, set: (change: Partial<Wanted>) => void): Content {
    const sizes = LEAST.map((size) => ({ value: size, label: size === 1 ? say("Any size") : format.size(size) }));
    return [
        ui.choice(say("At least"), least, sizes, { change: (least) => set({ least }) }),
        ui.input(say("Folders to skip"), skip, { lines: 2, change: (skip) => set({ skip }) }),
    ];
}
