// Looks from colors: from those of a picture, from the wallpaper's, or from one alone. The window has one of the looks, and
// small windows show the others.

import { type Block, type Item, looks, type Theme, ui } from "glint";
import { hexOf, middle, rgbOf } from "../making/color.ts";
import { otherSide, wholeOf } from "../making/modes.ts";
import { type Main, mainColors, type Pixels, type Reading, READINGS } from "../making/photo.ts";
import { paletteOf } from "../making/theme.ts";
import { say } from "../words.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Ready, Side, Studio } from "./studio.ts";

/** What the names of pictures end in. */
export const PICTURES: readonly string[] = [
    "png",
    "jpg",
    "jpeg",
    "webp",
    "bmp",
    "gif",
    "heic",
    "avif",
    "tif",
    "tiff",
    "svg",
];

/** How large a picture is for its colors, and how large it is seen. */
const [SMALL, LARGE] = [160, 640];

/** How much it counts that a place is in the middle of the picture, beside how near its color is. */
const MIDDLE = 900;

/** How long the person rests before the small windows are drawn for what they have dragged. */
const RESTS = 300;

/** The colors that are offered where any can be chosen. */
const ANY: readonly { color: string; label(): string }[] = [
    { color: "#e5484d", label: () => say("Red") },
    { color: "#f76b15", label: () => say("Orange") },
    { color: "#f5b400", label: () => say("Yellow") },
    { color: "#30a46c", label: () => say("Green") },
    { color: "#0d9b8a", label: () => say("Teal") },
    { color: "#1c7ed6", label: () => say("Blue") },
    { color: "#8e4ec6", label: () => say("Purple") },
    { color: "#e93d82", label: () => say("Pink") },
    { color: "#a07553", label: () => say("Brown") },
    { color: "#7c828a", label: () => say("Gray") },
];

/** What can be pressed for its color: one alone, or all of them where it doesn't say which. */
interface Swatch {
    readonly one?: string;
    readonly colors: readonly Main[];
    readonly title: string;
}

/** A look from the colors, on one side of the window. */
interface Look extends Choice {
    readonly way: Reading;
}

/** How a page of looks from colors begins. */
interface Begins {
    /** What can be pressed on it for a color. Those are its own colors without this. */
    readonly swatches?: readonly Swatch[];
    /** Whether the window keeps the look that it has until something is chosen. */
    readonly waits?: boolean;
    /** Makes that one step with what was changed just before with the same word, as while somebody types. */
    readonly joins?: string;
    /** The way that the person has chosen before to see such colors in, which stays on the side that is seen. */
    readonly way?: Reading;
}

/** A page of looks from colors. */
export interface Colored extends Ready {
    /** The way that the person has chosen to see the colors in, if that isn't the first one. */
    way(): Reading | undefined;
    /** The color that is used alone, if one is. */
    one(): string | undefined;
    /** Uses one color alone, or all of them again. With `joins` it goes on, as while somebody drags. */
    use(one?: string, joins?: string): Promise<void>;
}

/** `theme` for the light and the dark, also where it has colors for one of them alone. */
export function onBothSides(theme: Theme): Theme {
    const { mode, ...both } = theme;
    const isDark = mode === "dark";
    const hasBoth = (mode !== "light" && !isDark) || Object.keys(paletteOf(theme, !isDark)).length > 0;
    return hasBoth ? both : otherSide(theme, isDark, wholeOf(paletteOf(theme, isDark), isDark));
}

/** Colors of which only the order is known. The first one is the largest. */
const ranked = (colors: readonly string[]): Main[] => colors.map((color, nth) => ({ color, share: 1 / (nth + 2) }));

/** The colors beside one another, each as wide as its share. */
function drawn(colors: readonly Main[]): Uint8Array {
    const whole = colors.reduce((sum, { share }) => sum + share, 0);
    let from = 0;
    const bars = colors.map(({ color, share }) => {
        const bar = `<path d="M${from} 0H48V32H${from}z" fill="${color}"/>`;
        from += (48 * share) / whole;
        return bar;
    });
    return new TextEncoder().encode(
        `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64" viewBox="0 0 48 32">${bars.join("")}</svg>`,
    );
}

/** The colors as they can be pressed: all of them, and each alone. */
function swatchesOf(colors: readonly Main[]): Swatch[] {
    if (colors.length < 2) return [];
    const each = colors.map((main) => ({ one: main.color, colors: [main], title: main.color }));
    return [{ colors, title: say("All its colors") }, ...each];
}

/** The page of the looks that some colors give, for themes with this name. */
export function fromColors(
    { work, given }: Studio,
    name: string,
    colors: readonly Main[],
    { swatches = swatchesOf(colors), waits = false, joins, way: chosen }: Begins = {},
): Colored {
    /** What was chosen for each look that the window had from here. So "Undo" brings that back too. */
    const known = new WeakMap<Theme, { one?: string; way: Reading }>();
    let one: string | undefined;
    let way = chosen ?? READINGS[0];
    let all = made();
    let rests: ReturnType<typeof setTimeout> | undefined;

    function lookOf(way: Reading, isDark?: boolean): Look {
        const theme = way.make(one ? [{ color: one, share: 1 }] : colors, name);
        return { way, title: say(way.label), theme: onBothSides(theme), isDark: isDark ?? theme.mode === "dark" };
    }

    function made(): Look[] {
        return READINGS.map((way) => lookOf(way, false)).flatMap((look) => [look, { ...look, isDark: true }]);
    }

    async function wear(look: Look, joins?: string): Promise<void> {
        way = look.way;
        await work.change(look.title, () => look.theme, { isDark: look.isDark, joins });
        known.set(work.theme, { one, way });
    }

    async function use(color?: string, joins?: string): Promise<void> {
        one = color;
        await wear(lookOf(way, work.isDark), joins);
        clearTimeout(rests);
        if (!joins) all = made();
        else {
            rests = setTimeout(() => {
                all = made();
                given.show();
            }, RESTS);
        }
    }

    return {
        one: () => one,
        way: () => (way === READINGS[0] ? undefined : way),
        use,
        async opens() {
            if (!waits) await wear(lookOf(way, chosen && work.isDark), joins);
            waits = true;
            const before = known.get(work.theme);
            if (!before) return;
            ({ one, way } = before);
            all = made();
        },
        blocks: () => [
            swatches.length > 0 &&
                ui.tiles(swatches, {
                    id: "colors",
                    size: "small",
                    pick: "one",
                    picked: known.has(work.theme) ? swatches.filter((swatch) => swatch.one === one) : [],
                    picture: ({ colors }) => drawn(colors),
                    title: ({ title }) => title,
                    change: ([swatch]) => swatch && use(swatch.one),
                }),
            windows(work, "ways", all, wear),
        ],
    };
}

/** Where on the picture a color is, or the one that is nearest to it. Of many such places it is one in the middle. */
function placeOf({ data, width, height }: Pixels, color: string): { across: number; down: number } {
    const wanted = rgbOf(color).map((part) => part * 255);
    let [place, least] = [{ across: 0.5, down: 0.5 }, Infinity];
    for (let at = 0; at < data.length; at += 4) {
        if (data[at + 3] < 128) continue;
        const [across, down] = [((at / 4) % width) + 0.5, Math.floor(at / 4 / width) + 0.5];
        const here = { across: across / width, down: down / height };
        const aside = (here.across - 0.5) ** 2 + (here.down - 0.5) ** 2;
        const far = wanted.reduce((sum, part, nth) => sum + (data[at + nth] - part) ** 2, aside * MIDDLE);
        if (far < least) [place, least] = [here, far];
    }
    return place;
}

/** The color of the picture there. There is none where it is seen through. */
function colorAt({ data, width, height }: Pixels, across: number, down: number): string | undefined {
    const [x, y] = [Math.min(width - 1, Math.floor(across * width)), Math.min(height - 1, Math.floor(down * height))];
    const [red, green, blue, seen] = data.subarray((y * width + x) * 4);
    return seen < 128 ? undefined : hexOf([red / 255, green / 255, blue / 255]);
}

/** The name of a theme from that of a file: "bay-at-dawn" is "Bay at dawn". */
function nameFrom(stem: string): string {
    const name = stem.replace(/[-_\s]+/g, " ").trim();
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Shows the page of a picture in the place of what is there. */
export async function openPicture(studio: Studio, item: Item): Promise<void> {
    await studio.over(item.name, await ofPicture(studio, item));
}

/** Has the page take a picture that is dropped on it. */
export const takesPictures = (studio: Studio): Block =>
    ui.dropped(say("Make a theme of its colors"), ([item]) => openPicture(studio, item), { types: PICTURES });

/** The page of a picture. When the dot on it is dragged, the window has the color that is under it. */
export async function ofPicture(studio: Studio, item: Item): Promise<Side> {
    const pixels = await item.picture().fit(SMALL).pixels();
    const colors = mainColors(pixels);
    if (colors.length === 0) throw new Error(say("There are no colors in it"));
    const { one, use, opens, blocks } = fromColors(studio, nameFrom(item.stem), colors);
    // The dot would cover a small one.
    const larger = SMALL / Math.max(pixels.width, pixels.height);
    const [wide, high] = [pixels.width, pixels.height].map((side) => Math.max(1, Math.round(side * larger)));
    const seen = larger > 1 ? item.picture().resize(wide, high) : item.picture().fit(LARGE);
    let dot = { color: colors[0].color, ...placeOf(pixels, colors[0].color) };

    async function move(_: number, across: number, down: number): Promise<void> {
        const color = colorAt(pixels, across, down);
        if (!color) return;
        dot = { color, across, down };
        await use(color, "picture");
    }

    return {
        opens,
        blocks() {
            const color = one() ?? dot.color;
            if (color !== dot.color) dot = { color, ...placeOf(pixels, color) };
            const handles = [{ ...dot, label: say("The color of the window") }];
            return [takesPictures(studio), ui.picture(seen, item.name, { id: "picture", handles, move }), blocks()];
        },
    };
}

/** The page of the picture that is behind the desktop, or behind Glint's window. */
export async function ofWallpaper(studio: Studio): Promise<Side> {
    const colors = await looks.wallpaper();
    if (colors.length === 0) throw new Error(say("There is no picture behind your windows"));
    return fromColors(studio, "", ranked(colors));
}

/** The page of one color that the person chooses. */
export function ofColor(studio: Studio): Side {
    const swatches = ANY.map(({ color, label }) => ({ one: color, colors: ranked([color]), title: label() }));
    const first = middle(studio.work.seen.accent);
    const { one, use, opens, blocks } = fromColors(studio, "", ranked([first]), { swatches, waits: true });
    return {
        opens,
        blocks: () => [
            ui.color(say("Color"), one() ?? first, { id: "color", change: (color) => use(color, "color") }),
            blocks(),
        ],
    };
}
