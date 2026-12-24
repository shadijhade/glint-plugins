// The tools with which an agent looks at what there is: the window, the theme as its file has it, and one drawing.

import { styleOf, type Theme } from "../../theme.ts";
import { type Bench, headOn, type Sight } from "../bench.ts";
import type { Tool } from "../desk.ts";
import { shapesIn, sizeOf } from "../drawing.ts";
import { SIDES, troubles } from "../said.ts";
import type { View } from "../window/index.ts";
import { oneOf, takes, text, VIEWS } from "./schema.ts";

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/** A drawing in a few words, as it is too long to be read each time. */
function shortOf(svg: string): string {
    const [wide, high] = sizeOf(svg);
    return `SVG of ${wide} by ${high}, ${shapesIn(svg)} shapes, ${(bytesOf(svg) / 1024).toFixed(1)} KB`;
}

/** A theme as an agent reads it: each drawing in a few words. */
export function shortened(theme: Theme): Theme {
    const { drawings, ...style } = styleOf(theme);
    if (!drawings) return theme;
    const all = Object.entries<string>(drawings).map(([name, svg]) => [name, shortOf(svg)]);
    return { ...theme, style: { ...style, drawings: Object.fromEntries(all) } };
}

export const seeing = (bench: Bench): Tool => ({
    name: "see_theme",
    reads: true,
    about:
        "Gives pictures of Glint's window in the theme as it is now, true to what the person sees, with made-up " +
        "files. Look after each larger step, at the light and at the dark, before you go on: a theme that nobody " +
        "looked at is never good. Be strict: what is muddy, too loud, empty, cut off or hard to read? The text " +
        "beside the picture says what Glint shows otherwise than you wrote it, and what is hard to read.",
    takes: takes({
        side: oneOf("The side to look at. Without it, the one that the person sees now.", [...SIDES, "both"]),
        what: oneOf(
            '"window" is the whole window with a list of files (this is what you get without it). "tiles" is the ' +
                'same with large tiles. "head" is the header over the files, larger, in a small window and with a ' +
                'preview beside the files, where it is 480 pixels wide. "icons" are all folders, files and places on ' +
                "one sheet, large and in the small sizes that they mostly have.",
            VIEWS,
        ),
    }),
    async does({ side = bench.side, what = "window" }: { side?: string; what?: View }) {
        const sides = SIDES.filter((one) => side === "both" || side === one);
        const { work } = bench.desk;
        const what_ = sides.length > 1 ? "First the light side, then the dark one." : `The ${sides[0]} side.`;
        const sees = `The person sees the ${bench.side} side now.`;
        const sights = sides.flatMap((side): Sight[] => (what === "head" ? headOn(side) : [{ side, view: what }]));
        return await bench.shows(`${what_} ${sees}\n\n${troubles(work.theme, work.sides)}`, sights);
    },
});

export const picturing = (bench: Bench): Tool => ({
    name: "see_picture",
    reads: true,
    about:
        "Gives the pictures that the person shows you with their wish, and the colors that most of each has. Look at " +
        "them before you choose anything. Take what makes one what it is: its two or three colors, its light, its " +
        "shapes and its feeling. Then draw something of your own from that, as simple as a poster: a theme can't hold " +
        "the picture itself, and nobody's face, logo or words belong in one.",
    takes: takes({}),
    does() {
        const all = bench.desk.pictures();
        if (all.length === 0) return Promise.resolve({ text: "The person shows you no picture." });
        const said = all.map(({ name, colors }, nth) => {
            const most = colors.map(({ color, share }) => `${color} (${Math.round(share * 100)} %)`).join(", ");
            return `${nth + 1}. “${name}”${most && `, most of it in ${most}`}`;
        });
        const text = `What the person shows you, in the order of the pictures:\n${said.join("\n")}`;
        return Promise.resolve({ text, pictures: all.map(({ data }) => data) });
    },
});

export const reading = (bench: Bench): Tool => ({
    name: "get_theme",
    reads: true,
    about:
        "Gives the whole theme as it is now, as a theme's file has it, with each drawing in a few words " +
        "(`get_drawing` gives one whole). What isn't in it is as Glint comes. Behind it are all colors of both " +
        "sides as they are seen, also those that the theme doesn't name and Glint works out. Read it before you " +
        "change a theme that you haven't made yourself in this conversation.",
    takes: takes({}),
    does() {
        const { theme, sides } = bench.desk.work;
        const colors = SIDES.map((side) => {
            const all = Object.entries(sides[side]).map(([name, color]) => `${name} ${color}`);
            return `All colors as they are seen in the ${side}: ${all.join(", ")}`;
        });
        const parts = [JSON.stringify(shortened(theme), null, 1), ...colors, `The person sees the ${bench.side} side.`];
        return Promise.resolve({ text: parts.join("\n\n") });
    },
});

export const drawingOf = (bench: Bench): Tool => ({
    name: "get_drawing",
    reads: true,
    about:
        "Gives one drawing of the theme as SVG, to be changed and given back with `draw`. `get_theme` says which " +
        "there are.",
    takes: takes({ name: text('Its name in the theme, such as "scene", "folder" or one of your own.') }, "name"),
    does({ name }: { name: string }) {
        const all: Record<string, string> = styleOf(bench.desk.work.theme).drawings ?? {};
        const names = Object.keys(all).join(", ");
        const none = names ? `The theme has these drawings: ${names}` : "The theme has no drawings of its own yet";
        return Promise.resolve({ text: Object.hasOwn(all, name) ? all[name] : `There is no "${name}". ${none}.` });
    },
});
