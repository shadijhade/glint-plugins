// The fields for the settings of "Resize and convert", and those that other pages have, too.

import { ui, type Content, type Item } from "glint";
import { FORMATS, canHaveSeveral, formatFor } from "../making/formats.ts";
import { ratioOf, type Recipe } from "../making/recipe.ts";
import { say } from "../words.ts";

/** Takes what the person changed. */
type Set = (change: Partial<Recipe>) => unknown;

const SHAPES = ["1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16"];

/** The most choices that a field can have. */
export const MOST_CHOICES = 1_000;

/** The field for which of the `items` is looked at, if there are several. */
export function pictureField(items: readonly Item[], looked: Item, change: (item: Item) => unknown): Content {
    if (items.length === 1) return undefined;
    const choices = items.slice(0, MOST_CHOICES).map(({ path, name }) => ({ value: path, label: name }));
    const choose = (chosen: string) => change(items.find(({ path }) => path === chosen) ?? looked);
    return ui.choice(say("Picture"), looked.path, choices, { change: choose });
}

/** Says that only the first of the `n` pictures in a file is in the new one, if there are several. */
export function firstOnly({ type }: Item, n: number): Content {
    if (n < 2 || !canHaveSeveral(type)) return undefined;
    return ui.note(say("Only the first of its {n} pictures is in the new file", { n }), "warn");
}

export function sizeFields(recipe: Recipe, set: Set): Content {
    const { size, pixels, percent, enlarges } = recipe;
    const sizes = [
        { value: "same", label: say("As it is") },
        { value: "longest", label: say("Longest side") },
        { value: "width", label: say("Width") },
        { value: "height", label: say("Height") },
        { value: "percent", label: say("Percent") },
    ] as const;
    const isBySide = size !== "same" && size !== "percent";
    return [
        ui.choice(say("Size"), size, sizes, { change: (size) => set({ size }) }),
        isBySide && [
            ui.number(say("Pixels"), pixels, {
                min: 1,
                max: 30_000,
                unit: "px",
                change: (pixels) => pixels && set({ pixels }),
            }),
            ui.switch(say("Enlarge small pictures"), enlarges, { change: (enlarges) => set({ enlarges }) }),
        ],
        size === "percent" &&
            ui.slider(say("Percent"), percent, {
                min: 1,
                max: 400,
                unit: "%",
                change: (percent) => set({ percent }),
            }),
    ];
}

export function shapeFields(recipe: Recipe, set: Set): Content {
    const { shape, otherShape, by, keep, ground } = recipe;
    const shapes = [
        { value: "same", label: say("As it is") },
        ...SHAPES,
        { value: "other", label: say("Another one") },
    ];
    const ways = [
        { value: "cut", label: say("Cut off the edges") },
        { value: "ground", label: say("Put it on a ground") },
    ] as const;
    const parts = [
        { value: "start", label: say("Top or left") },
        { value: "middle", label: say("Middle") },
        { value: "end", label: say("Bottom or right") },
    ] as const;
    const hint = ratioOf(otherShape) ? undefined : say("Write it as 5:4");
    return [
        ui.choice(say("Shape"), shape, shapes, { change: (shape) => set({ shape }) }),
        shape === "other" &&
            ui.input(say("Width to height"), otherShape, { hint, change: (otherShape) => set({ otherShape }) }),
        shape !== "same" && [
            ui.choice(say("To get there"), by, ways, { change: (by) => set({ by }) }),
            by === "cut" && ui.choice(say("What stays"), keep, parts, { change: (keep) => set({ keep }) }),
            by === "ground" && colorField(say("Color of the ground"), ground, (ground) => set({ ground })),
        ],
    ];
}

/** A field for a color such as "#1d4ed8". `change` only gets what is one. */
export function colorField(label: string, color: string, change: (color: string) => unknown): Content {
    const hint = say("As #ffffff for white, or #000000 for black");
    return ui.input(label, color, { hint, change: (typed) => /^#[\da-f]{6}$/i.test(typed) && change(typed) });
}

export function lookFields(recipe: Recipe, set: Set): Content {
    const { turn, flip, brightness, contrast, saturation, sharpness } = recipe;
    const turns = [
        { value: 0, label: say("No") },
        { value: 90, label: say("To the right") },
        { value: 180, label: say("Halfway round") },
        { value: 270, label: say("To the left") },
    ];
    const flips = [
        { value: "none", label: say("No") },
        { value: "sideways", label: say("Sideways") },
        { value: "upside down", label: say("Upside down") },
    ] as const;
    const slider = (label: string, value: number, change: (value: number) => unknown, min = -100) =>
        ui.slider(label, value, { min, max: 100, change });
    return [
        ui.choice(say("Turn"), turn, turns, { change: (turn) => set({ turn }) }),
        ui.choice(say("Flip"), flip, flips, { change: (flip) => set({ flip }) }),
        slider(say("Light"), brightness, (brightness) => set({ brightness })),
        slider(say("Contrast"), contrast, (contrast) => set({ contrast })),
        slider(say("Color"), saturation, (saturation) => set({ saturation })),
        slider(say("Sharpness"), sharpness, (sharpness) => set({ sharpness }), 0),
    ];
}

/** The fields for the format of pictures of these `types`. */
export function formatFields(recipe: Recipe, types: readonly string[], set: Set): Content {
    const formats = [
        { value: "same", label: say("As it is") },
        ...FORMATS.map(({ type, title }) => ({ value: type, label: title })),
    ];
    const hasQuality = types.some((type) => formatFor(type, recipe.format).hasQuality);
    return [
        ui.choice(say("Format"), recipe.format, formats, { change: (format) => set({ format }) }),
        hasQuality &&
            ui.slider(say("Quality"), recipe.quality, {
                min: 1,
                unit: "%",
                change: (quality) => set({ quality }),
            }),
    ];
}
