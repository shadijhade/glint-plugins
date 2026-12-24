// What a drawing of the pad is for in a look. The look has it under a name of its own, by which stickers and signs show
// it. A pattern and the icon of a kind of files have it once more, under the name of that use.

import { newSeed } from "../../making/chance.ts";
import { dressed } from "../../making/drawn/dressed.ts";
import { isAlike, type Pad, padIn as padOfDrawing, svgOf } from "../../making/pixels.ts";
import { styleOf, type Theme, withStyle } from "../../making/theme.ts";
import { say } from "../../words.ts";

/** What is on the pad, and the name that a look has it by. It stays the same drawing whatever is changed on it. */
export interface Drawing {
    readonly name: string;
    readonly pad: Pad;
}

/** A sticker of a look. What it doesn't say is {@link USUAL}. */
interface Sticker {
    readonly draw: string;
    readonly at?: string;
    readonly x?: number;
    readonly y?: number;
    readonly size?: number;
}

/** What is on every folder, and what is in the title bar in place of Glint's own mark. */
type Sign = "folderSign" | "emblem";

/** The icons that a drawing can take the place of. */
export const ICONS: readonly { name: string; label: string }[] = [
    { name: "folder", label: "Folders" },
    { name: "file", label: "All files" },
    { name: "file-image", label: "Pictures" },
    { name: "file-video", label: "Videos" },
    { name: "file-audio", label: "Music" },
    { name: "file-text", label: "Texts" },
    { name: "file-sheet", label: "Tables" },
    { name: "file-slides", label: "Slides" },
    { name: "file-book", label: "Books" },
    { name: "file-archive", label: "Archives" },
    { name: "file-code", label: "Code" },
    { name: "file-data", label: "Data" },
    { name: "file-script", label: "Scripts" },
    { name: "file-settings", label: "Settings" },
    { name: "file-font", label: "Fonts" },
    { name: "file-database", label: "Databases" },
    { name: "file-disc", label: "Disc images" },
    { name: "file-key", label: "Keys" },
    { name: "file-link", label: "Shortcuts" },
    { name: "file-app", label: "Apps" },
];

/** What the names begin with that drawings of the pad have in a look. */
const DRAWN = "drawn-";

/** How many stickers a look can have. */
export const MOST_STICKERS = 24;

/** Where a sticker is that says nothing of it. */
const USUAL = { at: "bottom-end", x: 24, y: 24, size: 120 };

/** How large a drawing is that is stuck on, and how far one is from the next. */
const HIGH = 128;
const APART = 12;

/** A name for a drawing, which no look has yet. `id` says in the look's file what it was at first. */
export const newName = (id: string): string => `${DRAWN}${id}-${newSeed().toString(36).slice(-4)}`;

/** `pad` as a drawing that no look has yet. */
export const newDrawing = (id: string, pad: Pad): Drawing => ({ name: newName(id), pad });

/** Whether the drawing was at first what `id` says. */
export const isFrom = ({ name }: Drawing, id: string): boolean => name.startsWith(`${DRAWN}${id}-`);

/** The drawings that `theme` has, by their names. */
const drawingsOf = (theme: Theme): Readonly<Record<string, string>> => styleOf(theme).drawings ?? {};

/**
 * The drawing as a look has it. An icon and a pattern are known as one of its uses by the same text, and two drawings can
 * look alike. So it says which one it is: its first path ends with moves to places of its own, where nothing is drawn.
 */
function textOf({ name, pad }: Drawing): string {
    const number = Number.parseInt(name.slice(-4), 36) || 0;
    const moves = number
        .toString(8)
        .padStart(8, "0")
        .replace(/(.)(.)/g, "M$1 $2");
    return svgOf(pad).replace("z'/>", `z${moves}'/>`);
}

/** What is drawn in `svg`, without the frame around it. */
const shapesIn = (svg: string): string => svg.replace(/^<svg[^>]*>|<\/svg>$/g, "");

/** Whether a sticker or a sign of `theme` shows the drawing `name`. */
function isInSight(theme: Theme, name: string): boolean {
    const { stickers = [], folderSign, emblem } = styleOf(theme);
    return [folderSign, emblem, ...stickers.map(({ draw }: Sticker) => draw)].includes(`own:${name}`);
}

/** What the drawing `name` looks like in `theme`, if it is there and one for the pad. */
export function padIn(theme: Theme, name: string): Pad | undefined {
    const svg = drawingsOf(theme)[name];
    return svg === undefined ? undefined : padOfDrawing(svg);
}

/** The drawings in `theme` that the pad can go on with. */
export function drawingsForPad(theme: Theme): Drawing[] {
    const names = Object.keys(drawingsOf(theme)).filter((name) => name.startsWith(DRAWN) || isInSight(theme, name));
    return names.flatMap((name) => {
        const pad = padIn(theme, name);
        return pad ? [{ name, pad }] : [];
    });
}

/** The names of the icons that are the drawing `name` in `theme`. */
function iconsOf(theme: Theme, name: string): string[] {
    const { [name]: svg, ...others } = drawingsOf(theme);
    return svg === undefined ? [] : ICONS.map((icon) => icon.name).filter((icon) => others[icon] === svg);
}

/** The icon in whose place `theme` has the drawing `name`. */
export const iconIn = (theme: Theme, name: string): string | undefined => iconsOf(theme, name)[0];

/** Whether the pattern of `theme` is the drawing `name`. */
export function isPattern(theme: Theme, name: string): boolean {
    const { pattern, [name]: svg } = drawingsOf(theme);
    return Boolean(svg && styleOf(theme).pattern === "own" && pattern?.includes(shapesIn(svg)));
}

/** Whether `theme` has the drawing `name` as this sign. */
export const isSign = (theme: Theme, sign: Sign, name: string): boolean => styleOf(theme)[sign] === `own:${name}`;

/** `theme` with the drawing as it is on the pad, wherever it has it. The same theme if it has no other. */
export function withDrawing(theme: Theme, drawing: Drawing): Theme {
    const { name, pad } = drawing;
    const before = padIn(theme, name);
    if (!(name in drawingsOf(theme)) || (before && isAlike(before, pad))) return theme;
    const svg = textOf(drawing);
    const drawings = { ...drawingsOf(theme), [name]: svg };
    for (const icon of iconsOf(theme, name)) drawings[icon] = svg;
    if (isPattern(theme, name)) drawings.pattern = tileOf(svg, pad.size);
    return withStyle(theme, { drawings });
}

/** `theme` with the drawing among its own, for something that shows it. */
export function having(theme: Theme, drawing: Drawing): Theme {
    const { name } = drawing;
    if (name in drawingsOf(theme)) return withDrawing(theme, drawing);
    return withStyle(theme, { drawings: { ...drawingsOf(theme), [name]: textOf(drawing) } });
}

/** `theme` without the drawings of the pad that nothing shows any more. */
export function swept(theme: Theme): Theme {
    const isUsed = (name: string) => isInSight(theme, name) || iconIn(theme, name) || isPattern(theme, name);
    return withDrawings(theme, ([name]) => !name.startsWith(DRAWN) || Boolean(isUsed(name)));
}

/** `theme` with those of its drawings that `stays` says. */
function withDrawings(theme: Theme, stays: (drawing: [name: string, svg: string]) => boolean): Theme {
    const left = Object.entries(drawingsOf(theme)).filter(stays);
    return withStyle(theme, { drawings: left.length > 0 ? Object.fromEntries(left) : undefined });
}

/** `theme` with the drawing stuck on the window once more, beside those that are there. */
export function stuck(theme: Theme, drawing: Drawing): Theme {
    const { size } = drawing.pad;
    return withSticker(having(theme, drawing), drawing.name, Math.round(HIGH / size) * size);
}

/** `theme` with the drawing `svg` stuck on the window. It has it under this `name` from now on. */
export const stuckOn = (theme: Theme, name: string, svg: string): Theme =>
    withSticker(withStyle(theme, { drawings: { ...drawingsOf(theme), [name]: svg } }), name, HIGH);

/** `theme` with a sticker so many pixels high that shows its drawing `name`, beside the others. */
function withSticker(theme: Theme, name: string, size: number): Theme {
    const stickers: Sticker[] = styleOf(theme).stickers ?? [];
    if (stickers.length >= MOST_STICKERS) {
        throw new Error(say("There is room for {n} stickers", { n: MOST_STICKERS }));
    }
    const corner = stickers.map((one) => ({ ...USUAL, ...one })).filter(({ at }) => at === USUAL.at);
    const places = Array.from({ length: MOST_STICKERS + 1 }, (_, number) => ({
        x: USUAL.x + (number % 4) * (size + APART),
        y: USUAL.y + Math.floor(number / 4) * (size + APART),
    }));
    const isFree = ({ x, y }: { x: number; y: number }) =>
        corner.every((one) => x >= one.x + one.size || one.x >= x + size || y >= one.y + one.size || one.y >= y + size);
    const sticker = { draw: `own:${name}`, at: USUAL.at, ...(places.find(isFree) ?? places[0]), size };
    return swept(withStyle(theme, { stickers: [...stickers, sticker] }));
}

/** `theme` with the drawing as this sign, or without a sign. */
export function withSign(theme: Theme, sign: Sign, drawing: Drawing, isOn: boolean): Theme {
    if (!isOn) return swept(withStyle(theme, { [sign]: undefined }));
    return swept(withStyle(having(theme, drawing), { [sign]: `own:${drawing.name}` }));
}

/** `theme` with the drawing as its pattern, or without one. */
export function withPattern(theme: Theme, drawing: Drawing, isOn: boolean): Theme {
    if (!isOn)
        return swept(
            withStyle(
                withDrawings(theme, ([name]) => name !== "pattern"),
                { pattern: undefined },
            ),
        );
    const had = having(theme, drawing);
    return swept(dressed(had, "pattern", tileOf(drawingsOf(had)[drawing.name], drawing.pad.size)));
}

/** `theme` with the drawing in the place of the icon that is called `icon`, or of none. */
export function withIcon(theme: Theme, drawing: Drawing, icon?: string): Theme {
    const before = iconsOf(theme, drawing.name);
    const bare = having(
        withDrawings(theme, ([name]) => !before.includes(name)),
        drawing,
    );
    const { [drawing.name]: svg, ...others } = drawingsOf(bare);
    return swept(icon ? withStyle(bare, { drawings: { ...others, [drawing.name]: svg, [icon]: svg } }) : bare);
}

/** How plain a pattern is, which stands behind the names of the files. */
const FAINT = 0.3;

/** The tile of a pattern: the drawing `svg` small, and once more where four of the others meet. */
function tileOf(svg: string, size: number): string {
    const cell = Math.max(1, Math.round(36 / size));
    const side = cell * size;
    return (
        `<svg viewBox='0 0 ${side * 3} ${side * 3}' shape-rendering='crispEdges'>` +
        `<g id='a' opacity='${FAINT}' transform='translate(${side / 4} ${side / 4}) scale(${cell})'>${shapesIn(svg)}</g>` +
        `<use href='#a' transform='translate(${side * 1.5} ${side * 1.5})'/></svg>`
    );
}
