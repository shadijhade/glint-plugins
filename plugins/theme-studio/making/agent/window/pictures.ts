// The small pictures in a window: folders, files, places and signs, in the colors of the part that they are on. They
// are the theme's own drawings, or else Glint's in the look that the theme has chosen.

import { drawingFor, placed } from "../../poster/drawings.ts";
import { folder } from "../../poster/folders.ts";
import { lined, type Look, moved, n, path } from "../../poster/look.ts";
import { type Frame, lookIn } from "./frame.ts";
import { kindOn, placeOn } from "./hues.ts";
import { pageOf, placeOf, SMALL } from "./looks.ts";
import { MARKS, SIGNS } from "./signs.ts";
import { motifAt, motifOf } from "./stickers.ts";
import { type Tone, WHITE } from "./tones.ts";

/** How thick lines are, how they end and how they meet. Windows' own signs are Glint's here, as fine as those are. */
const LINES: Readonly<Record<string, readonly [number, string, string]>> = {
    thin: [1.25, "round", "round"],
    regular: [2, "round", "round"],
    thick: [2.75, "round", "round"],
    sharp: [2, "square", "miter"],
    windows: [1.5, "round", "round"],
};

/** The strokes of a sign on a ground of 24 by 24, if it is one that is known here. */
export const strokesOf = (name: string): string | undefined => SIGNS[name] ?? MARKS[name];

/** The sign `name` with its middle at (x, y), in the lines that the theme has. */
export function signAt(
    { look }: Frame,
    name: string,
    x: number,
    y: number,
    color: string,
    size = 16,
    much = 1,
): string {
    const [thick, ends, meets] = LINES[look.style.strokes] ?? LINES.regular;
    const at = `translate(${n(x - size / 2)} ${n(y - size / 2)}) scale(${scaleOf(size)})`;
    const how = `stroke-linecap="${ends}" stroke-linejoin="${meets}"`;
    return path(strokesOf(name) ?? "", `transform="${at}" ${lined(color, thick, much)} ${how}`);
}

/** How many times as large a sign on 24 by 24 is in this size. */
const scaleOf = (size: number): number => Math.round((size / 24) * 1e4) / 1e4;

/** What draws the sign `name` in a picture, whose lines are always round. */
const signer = (name: string) => (x: number, y: number, size: number, color: string, wide: number, much?: number) => {
    const at = `transform="translate(${n(x)} ${n(y)}) scale(${scaleOf(size)})"`;
    return path(
        strokesOf(name) ?? "",
        `${at} ${lined(color, wide, much)} stroke-linecap="round" stroke-linejoin="round"`,
    );
};

/** A folder. What a theme names for its sign is on it where it is large enough to be seen. */
export function folderAt(frame: Frame, tone: Tone, x: number, y: number, size: number, name = "folder"): string {
    const look = lookIn(frame, tone);
    const said = size >= SMALL ? motifOf(look.style.folderSign) : undefined;
    const strokes = said?.kind === "sign" ? strokesOf(said.name) : undefined;
    if (said?.kind === "sign" && !strokes) frame.hinted.add(`the sign "${said.name}" on the folders (it is left out)`);
    const own = drawingFor(look, name) ?? drawingFor(look, "folder");
    const use = { name: `${tone.id}-${name}`, color: tone.folder, sign: strokes };
    if (own) return placed(look, own, { x, y, wide: size, high: size }, use);
    if (!said || (said.kind === "sign" && !strokes)) return folder(look, x, y, size);
    const spot = { x: x + size / 2, y: y + size * 0.6, high: size / 3, color: inkOn(look, tone) };
    return folder(look, x, y, size) + motifAt(frame, tone, said, spot);
}

/** The color of a sign on a folder: white where the folder is filled, and the folder's own where that is of lines. */
const inkOn = ({ style }: Look, { folder: color, text }: Tone): string =>
    ["line", "neon"].includes(style.icons) ? color : ["block", "sketch"].includes(style.icons) ? text : WHITE;

/** The sign of a kind of file, and what a theme's own drawing of it is called. */
const KINDS: Readonly<Record<string, readonly [sign: string, drawn: string]>> = {
    image: ["image", "image"],
    video: ["play", "video"],
    audio: ["music", "audio"],
    text: ["text-align-start", "text"],
    document: ["text-align-start", "text"],
    pdf: ["text-align-start", "text"],
    sheet: ["sheet", "sheet"],
    slides: ["presentation", "slides"],
    archive: ["package", "archive"],
    code: ["code-xml", "code"],
};

/** A file of a kind. */
export function pageAt(frame: Frame, tone: Tone, x: number, y: number, size: number, kind: string): string {
    const look = lookIn(frame, tone);
    const [sign, drawn] = KINDS[kind] ?? [KINDS.text[0], kind];
    const color = kindOn(frame, tone, kind);
    const own = drawingFor(look, `file-${drawn}`) ?? drawingFor(look, "file");
    const use = { name: `${tone.id}-file-${kind}`, color, sign: strokesOf(sign) };
    if (own) return placed(look, own, { x, y, wide: size, high: size }, use);
    const paints = { color, ink: tone.text, ground: tone.ground, isSmall: size < SMALL, sign: signer(sign) };
    return moved(x, y, size / 48, pageOf(look, paints));
}

/** The sign of each place, for the looks that have one frame for all of them. */
const PLACES: Readonly<Record<string, string>> = {
    recent: "clock",
    gallery: "images",
    home: "house",
    desktop: "monitor",
    documents: "file-text",
    downloads: "download",
    pictures: "image",
    music: "music",
    videos: "film",
    drive: "hard-drive",
    bin: "trash",
    settings: "settings",
};

/** A place in the sidebar or on a tab, in a color that isn't its own where something is to be said with it. */
export function placeAt(
    frame: Frame,
    tone: Tone,
    x: number,
    y: number,
    size: number,
    place: string,
    color = placeOn(frame, tone, place),
): string {
    const look = lookIn(frame, tone);
    const sign = PLACES[place] ?? PLACES.documents;
    const own = drawingFor(look, `place-${place}`) ?? drawingFor(look, "place");
    const use = { name: `${tone.id}-place-${place}`, color, sign: strokesOf(sign) };
    if (own) return placed(look, own, { x, y, wide: size, high: size }, use);
    const paints = { color, ink: tone.text, ground: tone.ground, isSmall: size < SMALL, sign: signer(sign) };
    return moved(x, y, size / 24, placeOf(look, place, paints, tone.isDark));
}
