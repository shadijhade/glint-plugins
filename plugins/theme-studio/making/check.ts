// Whether a theme can be read, what to change where it can't, and what it still lacks before others get it.

import { colorsOf, contrast, distance, eachOf, isColor, isDark, light, middle, mixed, readable } from "./color.ts";
import { underFiles, wholeOf as sideOfAll } from "./modes.ts";
import { type Option, OPTIONS } from "./options.ts";
import { FILLS, isSame, type Palette, paletteOf, PLAIN, plain, type Seen, sideOf, SIGNS } from "./theme.ts";
import { styleOf, type Theme, withColors } from "./theme.ts";

/** Something that is read, and what it is read on. */
export interface Pair {
    id: string;
    /** What it is and where: "Text on the files". */
    label: string;
    /** The names of the two colors in {@link Seen}. */
    text: string;
    on: string;
    /** How well it is read where that is hardest, from 1 to 21. */
    ratio: number;
    /** How well it has to be read. */
    least: number;
}

/** One thing that a theme needs, or is better for having, when others get it. */
export interface Point {
    id: string;
    label: string;
    isDone: boolean;
    /** Whether the theme gallery takes no theme without it. */
    isNeeded: boolean;
}

/**
 * How well words have to be read, then the accent, then the signs, which are told apart by their colors and have to be
 * seen as well as Glint's own yellow is on white, and then folders, which are large.
 */
const [WORDS, SHAPES, HUES, FOLDERS] = [4.5, 3, 1.9, 1.5];

const [BLACK, WHITE] = ["#000000", "#ffffff"];

/** How far two colors can be from each other without anybody seeing it. */
const UNSEEN = 0.02;

/** How far a ground goes to black or to white, a little further each time, until words can be read on it. */
const STEPS = Array.from({ length: 41 }, (_, step) => step / 40);

/** What there are words on, and what those are. What is selected is never stronger than its words allow. */
const GROUNDS: readonly (readonly [on: string, label: string])[] = [
    ["sheet", "Text on the files"],
    ["head", "The folder's name over the files"],
    ["title", "Text in the title bar"],
    ["sidebar", "Names in the sidebar"],
    ["toolbar", "Words on the toolbar"],
    ["panel", "Text in menus"],
    ["preview", "Text in the preview"],
];

/** All of those where the files lie on cards. */
const ON_CARDS: typeof GROUNDS = [
    ["card", "Text on the files"],
    ["sheet", "Text around the files"],
    ...GROUNDS.slice(1),
];

const groundsOf = (under: string): typeof GROUNDS => (under === "card" ? ON_CARDS : GROUNDS);

/** The colors of a ground on which words have to be read: where it goes from one to another, what is between them too. */
const wholeOf = (ground: string): string[] => [...new Set([...colorsOf(ground), middle(ground)])];

/** How well one is read on the other where that is hardest, as each can go from one color to another. */
const worst = (one: string, other: string): number =>
    Math.min(...colorsOf(one).flatMap((color) => wholeOf(other).map((ground) => contrast(color, ground))));

/**
 * The name of the color that words on `ground` have. It is the text's, or where that can't be read, the sheet's: a dark
 * sidebar beside light files has light names in Glint too.
 */
export function inkOn(seen: Seen, ground: string): "text" | "sheet" {
    const own = worst(seen.text, ground);
    return own >= WORDS || own >= worst(seen.sheet, ground) ? "text" : "sheet";
}

/**
 * Whether the words on the part `on` are in the text's own color, as those on the files, in menus and on the window round
 * them are. On a part with another color, and on a dark window round light files, Glint finds words that are read there.
 */
function hasTheText(seen: Seen, on: string): boolean {
    const isRound = isDark(middle(seen.window)) === isDark(seen.sheet);
    return ["sheet", "panel", ...(isRound ? ["window"] : [])].some((ground) => seen[ground] === seen[on]);
}

/**
 * What there is to read in a theme whose files lie `under` on its sheet or on a card each, and how well it can be. Of the
 * signs it is the one that is seen worst.
 */
export function pairs(seen: Seen, under = "sheet"): Pair[] {
    const pair = (id: string, label: string, text: string, on: string, least: number): Pair => {
        return { id, label, text, on, ratio: worst(seen[text], seen[on]), least };
    };
    const [files, ...others] = groundsOf(under).map(([on, label]) => {
        if (hasTheText(seen, on)) return pair(on, label, "text", on, WORDS);
        const ink = inkOn(seen, seen[on]);
        return { ...pair(on, label, ink, on, WORDS), ratio: worst(foundOn(seen[on], seen[ink]), seen[on]) };
    });
    const [faint] = [...SIGNS].sort((one, other) => worst(seen[one], seen[under]) - worst(seen[other], seen[under]));
    const all = [
        files,
        pair("quiet", "Dates and sizes", "quiet", "sheet", WORDS),
        pair("accent", "The accent on the files", "accent", "sheet", SHAPES),
        pair("signs", "Colored icons on the files", faint, under, HUES),
        pair("folder", "Folders on the files", "folder", under, FOLDERS),
        ...others,
    ];
    const hasHeadings = hasTheText(seen, "sidebar");
    if (hasHeadings) all.push(pair("headings", "Headings in the sidebar", "quiet", "sidebar", WORDS));
    return all;
}

/** What can't be read well in {@link pairs}. A part that has the same colors as one that is named isn't named again. */
export function faults(seen: Seen, under?: string): Pair[] {
    const isSame = (one: Pair, other: Pair) =>
        one.text === other.text && farFrom(seen[one.on], seen[other.on]) < UNSEEN;
    return pairs(seen, under)
        .filter(({ ratio, least }) => ratio < least)
        .filter((pair, at, all) => !all.slice(0, at).some((one) => isSame(one, pair)));
}

/** The color of words on `ground` that is nearest to `ink`. Only where a ground goes too far there is none for all of it. */
const foundOn = (ground: string, ink: string): string => readable(ink, wholeOf(ground), WORDS);

/**
 * `theme` with all there is to read on one side of it as readable as it has to be. The text and the signs get only so
 * much lighter or darker, and a ground only where nothing could be read on it. What can be read already stays.
 */
export function mended(theme: Theme, isDark: boolean, seen: Seen): Theme {
    const named = paletteOf(theme, isDark);
    const [under] = underFiles(theme);
    const source = sourcesOf(named, seen);
    const now = { ...seen };
    const changes: Palette = {};
    const change = (key: string, fill: string) => {
        if (colorsOf(fill).join() === colorsOf(now[key]).join()) return;
        changes[source[key]] = fill;
        for (const other of Object.keys(now)) if (source[other] === source[key]) now[other] = fill;
    };

    change("text", textFor(seen));
    const along = light(now.sheet) < light(now.text) ? BLACK : WHITE;
    for (const [on] of groundsOf(under)) {
        if (hasTheText(now, on)) change(on, groundFor(now[on], [now.text], [along]));
        else if (worst(foundOn(now[on], now.text), now[on]) < WORDS) {
            change(on, groundFor(now[on], [now.text, now.sheet], [BLACK, WHITE]));
        }
    }
    const quietOn = [now.sheet, ...(hasTheText(now, "sidebar") ? wholeOf(now.sidebar) : [])];
    change("quiet", readable(now.quiet, quietOn, WORDS));
    change(
        "accent",
        eachOf(now.accent, (color) => readable(color, [now.sheet], SHAPES)),
    );
    for (const key of SIGNS) change(key, readable(now[key], [now[under]], HUES));
    change("folder", readable(now.folder, [now[under]], FOLDERS));
    const follow = under === "card" ? [...FOLLOWS, ...CARDS_FOLLOW] : FOLLOWS;
    for (const [key, from] of follow) if (changes[from] && !named[key]) changes[key] ??= now[key];
    return Object.keys(changes).length > 0 ? withColors(theme, isDark, changes) : theme;
}

/** `theme` where all of its light or its dark side can be read. */
export function readOn(theme: Theme, isDark: boolean): Theme {
    const named = paletteOf(theme, isDark);
    const seen = sideOfAll(named, isDark);
    // The words on a toolbar that is filled with the accent are on that.
    if (styleOf(theme).barFill === "accent" && !named.toolbar) seen.toolbar = seen.accent;
    return mended(theme, isDark, seen);
}

/** What Glint mixes from another color where a theme doesn't name it, and has to stay when that one is changed. */
const FOLLOWS = [
    ["sheet", "window"],
    ["quiet", "text"],
] as const;
const CARDS_FOLLOW = [
    ["card", "sheet"],
    ["card", "text"],
] as const;

/** What each color is changed by: itself where the theme names it, or else the ground that Glint takes it from. */
function sourcesOf(named: Palette, seen: Seen): Record<string, string> {
    const from = (key: string) => ["window", "sheet", "panel"].find((ground) => seen[ground] === seen[key]) ?? key;
    return Object.fromEntries(Object.keys(seen).map((key) => [key, named[key] ? key : from(key)]));
}

/** The text as it can be read on the files, and in menus and on the window where these are as light or as dark. */
function textFor({ text, sheet, panel, window }: Seen): string {
    const most = light(readable(text, [sheet], WORDS)) > light(sheet) ? WHITE : BLACK;
    const along = [panel, window].filter((ground) => worst(most, ground) >= WORDS && worst(sheet, ground) < WORDS);
    return readable(text, [sheet, ...along.flatMap(colorsOf)], WORDS);
}

/** The ground nearest to `ground` that has one of `inks` read on all of it, on its way to one of `ends`. */
function groundFor(ground: string, inks: readonly string[], ends: readonly string[]): string {
    const ways = inks.flatMap((ink) => ends.map((end) => ({ ink, fill: under(ground, ink, end) })));
    const [nearest] = ways
        .filter(({ ink, fill }) => worst(ink, fill) >= WORDS)
        .sort((one, other) => farFrom(ground, one.fill) - farFrom(ground, other.fill));
    return nearest?.fill ?? ground;
}

/** `ground` with each of its colors only so much nearer to `end`, black or white, as `ink` needs to be read there. */
const under = (ground: string, ink: string, end: string): string =>
    eachOf(ground, (color) => {
        const isRead = (color: string) =>
            contrast(color, ink) >= WORDS && light(color) < light(ink) === (end === BLACK);
        return STEPS.map((share) => mixed(color, end, share)).find(isRead) ?? end;
    });

/** How far two grounds are from each other at the end where that is more. */
function farFrom(one: string, other: string): number {
    const [ends, others] = [colorsOf(one), colorsOf(other)];
    return Math.max(...[0, 1].map((at) => distance(ends[at] ?? ends[0], others[at] ?? others[0])));
}

// ---------------------------------------------------------------------------------------------------- What others get

/** How many letters the words of a theme can have in the theme gallery, and how many tags it can have. */
const LONGEST = { name: 40, author: 40, about: 160, tag: 16 };
const TAGS = 5;

/** How many bytes a theme can have there, and how many of them its drawings, to be shown in the list. */
const [WHOLE, DRAWINGS] = [512 * 1024, 64 * 1024];

/** How far a folder has to be from what it lies on. */
const APART = 0.15;

const LINK = /\b(?:[a-z][a-z\d+.-]*:\/\/|www\.|mailto:)\S/iu;
const ENDINGS =
    "com|net|org|io|dev|app|gg|ly|be|me|co|xyz|site|online|shop|store|link|info|biz|tv|to|sh|ai|us|uk|de|fr|es|it|nl|" +
    "ru|cn|jp|br|in|eu";
/** An address with nothing before it. */
const PLACE = new RegExp(`[\\p{L}\\d]\\.(?:${ENDINGS}|${ENDINGS.toUpperCase()})(?![\\p{L}\\d])`, "u");

/** What a drawing is made of, and what in one does something or comes from elsewhere. */
const SHAPE =
    /^<\/?(?:svg|g|path|rect|circle|ellipse|line|polyline|polygon|defs|use|symbol|clipPath|mask|linearGradient|radialGradient|stop|title|desc|metadata)\b/;
const REACHES = /\son\w+\s*=|(?:href\s*=|url\()\s*["']?\s*[^"'#\s]/i;

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/**
 * What a theme needs or is better for having when others get it, and whether that is there. `taken` are the names of the
 * themes that the gallery has already.
 */
export function ready(theme: Theme, seen: { light: Seen; dark: Seen }, taken: readonly string[] = []): Point[] {
    const isIt = (name: string) => name.trim().toLowerCase() === theme.name.trim().toLowerCase();
    const point = (id: string, label: string, isDone: boolean, isNeeded = false): Point => {
        return { id, label, isDone, isNeeded };
    };
    const all = theme.mode === "light" || theme.mode === "dark" ? [seen[theme.mode]] : [seen.light, seen.dark];
    const [under] = underFiles(theme);
    const drawings = drawingsOf(theme);
    const isLight = bytesOf(drawings.join("")) <= DRAWINGS;
    const isSmall = bytesOf(JSON.stringify(theme, null, 2)) <= WHOLE;
    return [
        point("name", "A name of its own", !["", "Glint", ...taken].some(isIt), true),
        point("look", "A look that isn't Glint's own", !isUsual(theme), true),
        point("author", "Who made it", Boolean(theme.author?.trim())),
        point("about", "A line about it", Boolean(theme.about?.trim())),
        point("tags", "Tags to find it by", Boolean(theme.tags?.length)),
        point("words", "Short texts without links", areWordsFine(theme), true),
        point("sides", "Colors for both light and dark, unless it is made for one", hasItsSides(theme)),
        point(
            "reads",
            "Text that can be read everywhere",
            all.every((seen) => isRead(seen, under)),
        ),
        point(
            "folders",
            "Folders that stand out from the background",
            all.every((seen) => isFolderSeen(seen, under)),
        ),
        point("known", "Only colors and options that Glint knows", isKnown(theme), true),
        point("shapes", "Drawings made of nothing but shapes", drawings.every(isOfShapes), true),
        point("drawings", "Drawings of 64 KB at the most", isLight),
        point("size", "A file of 512 KB at the most", isSmall, true),
    ];
}

const isRead = (seen: Seen, under: string): boolean =>
    pairs(seen, under).every(({ ratio, least }) => least < WORDS || ratio >= least);

const isFolderSeen = ({ folder, ...seen }: Seen, under: string): boolean =>
    contrast(folder, seen[under]) >= FOLDERS && distance(folder, seen[under]) >= APART;

function areWordsFine({ name, author = "", about = "", tags = [] }: Theme): boolean {
    const isFine = (text: string, longest: number) =>
        [...text].length <= longest && !LINK.test(text) && !PLACE.test(text);
    return (
        isFine(name, LONGEST.name) &&
        isFine(author, LONGEST.author) &&
        isFine(about, LONGEST.about) &&
        tags.length <= TAGS &&
        tags.every((tag) => isFine(tag, LONGEST.tag))
    );
}

/** Whether it looks as Glint does, as it says nothing or only what is so anyway. */
function isUsual(theme: Theme): boolean {
    const said = Object.entries(styleOf(theme)).filter(([key, value]) => value !== OPTIONS[key]?.usual);
    const backdrop = theme.backdrop === "mica" ? undefined : theme.backdrop;
    return isSame({ ...theme, mode: undefined, backdrop, style: Object.fromEntries(said) }, plain());
}

/** Whether it has its colors on each side that it is seen on, or has none at all. */
function hasItsSides(theme: Theme): boolean {
    const [light, dark] = [false, true].map((isDark) => Object.keys(paletteOf(theme, isDark)).length > 0);
    if (theme.mode === "light") return light || !dark;
    if (theme.mode === "dark") return dark || !light;
    return light === dark;
}

function isKnown(theme: Theme): boolean {
    const { light: _light, dark: _dark, stickers: _stickers, drawings: _drawings, ...options } = styleOf(theme);
    const sides = [false, true].flatMap((isDark) => Object.entries(sideOf(theme, isDark)));
    const isOnSide = ([key, value]: [string, unknown]) =>
        OPTIONS[key]?.hasSides ? canBe(OPTIONS[key], value) : isFill(key, value);
    return sides.every(isOnSide) && Object.entries(options).every(([key, value]) => canBe(OPTIONS[key], value));
}

/** Whether `value` is one for the color `key`: a color, or for some of them two with a way between. */
function isFill(key: string, value: unknown): boolean {
    if ((PLAIN as readonly string[]).includes(key)) return isColor(value);
    const isTwo = /^#[\da-f]{6} to #[\da-f]{6}(?: at \d{1,3})?$/i.test(String(value));
    return (FILLS as readonly string[]).includes(key) && (isColor(value) || isTwo);
}

/** Whether `value` is one for `option`. What a sign is, or which parts are hidden, can be said in many ways. */
function canBe(option: Option | undefined, value: unknown): boolean {
    if (!option) return false;
    if (option.isLevel) return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100;
    if (!option.of) return typeof value === "boolean";
    return option.of.length === 1 || value === option.usual || option.of.includes(String(value));
}

/** All drawings of a theme: those that have a name, and those that stand where they are drawn. */
function drawingsOf(theme: Theme): string[] {
    const { drawings = {}, stickers = [], emblem, folderSign } = styleOf(theme);
    const there = [emblem, folderSign, ...stickers.map(({ draw }: { draw?: string }) => draw)];
    return [...Object.values<string>(drawings), ...there.filter((draw) => /^\s*</.test(draw))];
}

function isOfShapes(drawing: string): boolean {
    const tags = drawing.match(/<\/?[a-z][^>]*>/gi) ?? [];
    return tags.length > 0 && tags.every((tag) => SHAPE.test(tag) && !REACHES.test(tag));
}
