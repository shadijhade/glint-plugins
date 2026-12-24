// What is wrong with a drawing before Glint gets it. Glint takes nothing but shapes and leaves out the rest without a
// word, so here an agent hears what it has to write instead.

import { isColor } from "../color.ts";
import { nearest } from "./values.ts";

/** What is said of a drawing: what has to be another way before Glint takes it, and what is only good to know. */
export interface Checked {
    /** The drawing itself, without what stood round it. */
    readonly svg: string;
    readonly wrong: readonly string[];
    readonly notes: readonly string[];
}

/** The most bytes of one drawing, and of all in a theme, whose file can have 512 KB. */
export const [MOST_BYTES, MOST_IN_ALL] = [64 * 1024, 440 * 1024];

/** The names of the window's colors in a drawing: `@accent`. */
export const INKS = (
    "accent second text quiet folder window sheet panel red orange yellow green teal blue purple pink " +
    "color light dark"
).split(" ");

/** What Glint reads. */
const TAKEN = new Set(
    (
        "svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask " +
        "symbol use"
    ).split(" "),
);

/** What Glint leaves out, and what does the same. */
const LEFT_OUT: Readonly<Record<string, string>> = {
    filter: "there are no filters: for a soft shadow or a glow, use a gradient whose stops fade out (stop-opacity)",
    marker: "there are no markers: draw the ends of lines as shapes",
    style: "write colors at the shapes themselves (fill, stroke), so that nothing of them is lost",
};

/** What Glint takes no drawing with, and what to do instead. */
const REFUSED: Readonly<Record<string, string>> = {
    text: 'there can be no text in it. Draw the letters as paths, or put a sticker with "words:…" on the window',
    tspan: "there can be no text in it",
    image: "there can be no picture in it: draw it in shapes",
    pattern: 'there can be no <pattern> in it: repeat the shape with <use>, or draw the tile alone as "pattern"',
    foreignObject: "there can be nothing in it but shapes",
    animate: "nothing in it can move: weather does that",
    animateTransform: "nothing in it can move: weather does that",
    script: "there can be nothing in it but shapes",
};

const TAG = /<(\/?)([A-Za-z_][\w.:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const SAID = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** What says a color, as an attribute or in a style. */
const PAINT = /(?:^|[\s;"'])(fill|stroke|stop-color)\s*(?:=\s*["']|:)\s*([^"';]+)/g;

const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/** What is wrong with a color in a drawing. */
function wrongIn(paint: string): string | undefined {
    const color = paint.trim();
    if (!color.startsWith("@"))
        return color.startsWith("#") && !/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color)
            ? `"${color}" is no color: write "#rrggbb"`
            : undefined;
    const [, name, much] = /^@([a-z]+)(?:-(\d{1,2}))?$/i.exec(color) ?? [];
    if (name && INKS.includes(name.toLowerCase()) && Number(much ?? 1) > 0) return undefined;
    const near = nearest(name ?? color, INKS);
    return `there is no color "${color}"${near ? `, the nearest is "@${near}"` : ""}. There are @${INKS.join(" @")}`;
}

/** The drawing in what an agent wrote, which can have words or a fence round it. */
function svgIn(text: string): string {
    const [from, to] = [text.search(/<svg[\s>]/), text.lastIndexOf("</svg>")];
    return from >= 0 && to > from ? text.slice(from, to + "</svg>".length) : text.trim();
}

/** Looks at a drawing as Glint does. */
export function checked(text: string): Checked {
    const svg = svgIn(text).replace(/<!--[\s\S]*?-->/g, "");
    const [wrong, notes, ids, named] = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
    const size = bytesOf(svg);
    if (size > MOST_BYTES)
        wrong.add(`it has ${Math.ceil(size / 1024)} KB, and there can be 64: fewer points and shapes`);
    if (!svg.startsWith("<svg") || !svg.endsWith("</svg>")) {
        wrong.add("it isn't a whole SVG: it begins with <svg viewBox='…'> and ends with </svg>");
    }
    const open: string[] = [];
    const [, stray] = /<([^]{0,40})/.exec(svg.replace(TAG, "")) ?? [];
    if (stray !== undefined)
        wrong.add(`there is a "<" that begins no whole tag, at "<${stray}": look at the quotes there`);
    for (const [, isEnd, name, says, isEmpty] of svg.matchAll(TAG)) {
        if (isEnd) {
            if (open.pop() !== name) wrong.add(`</${name}> ends something that wasn't begun there`);
            continue;
        }
        if (open.length === 0) {
            if (!/\bviewBox\s*=/.test(says) && !(/\bwidth\s*=/.test(says) && /\bheight\s*=/.test(says))) {
                wrong.add("it doesn't say how large it is: write <svg viewBox='0 0 48 48'>");
            }
        } else if (name === "svg") wrong.add("there is an <svg> in it: write <g> there");
        if (!isEmpty) open.push(name);
        const rest = says.replace(SAID, "").trim();
        if (rest) wrong.add(`at <${name}> there is ${rest.slice(0, 40)}: write each attribute as name='value'`);
        if (REFUSED[name]) wrong.add(REFUSED[name]);
        else if (LEFT_OUT[name]) notes.add(LEFT_OUT[name]);
        else if (!TAKEN.has(name) && !/^(?:title|desc|metadata)$/.test(name) && !name.includes(":")) {
            if (!open.slice(0, isEmpty ? undefined : -1).some((one) => LEFT_OUT[one])) {
                wrong.add(`there can be no <${name}> in it`);
            }
        }
        for (const [, key, one, other] of says.matchAll(SAID)) {
            const value = one ?? other;
            if (key === "id") ids.add(value);
            if (/^on/i.test(key)) wrong.add(`there can be no "${key}" in it`);
            if (/(?:^|:)href$/.test(key)) {
                if (value.startsWith("#")) named.add(value.slice(1));
                else wrong.add("there can be no link in it");
            }
            if (key === "filter") notes.add(LEFT_OUT.filter);
        }
        for (const [, , paint] of ` ${says}`.matchAll(PAINT)) {
            const why = paint.includes("url(") ? undefined : wrongIn(paint);
            if (why) wrong.add(why);
        }
    }
    if (open.length > 0 && wrong.size === 0) wrong.add(`<${open.at(-1)}> is never ended`);
    for (const [, id] of svg.matchAll(/url\(\s*["']?#([^"')]+)["']?\s*\)/g)) named.add(id);
    for (const id of named) if (!ids.has(id)) wrong.add(`it names "#${id}", and nothing in it has that id`);
    if (!/<(?:path|rect|circle|ellipse|line|polyline|polygon|use)\b/.test(svg)) wrong.add("there is no shape in it");
    return { svg, wrong: [...wrong], notes: [...notes] };
}

/** The size that a drawing says it has. */
export function sizeOf(svg: string): readonly [wide: number, high: number] {
    const [, box] = /viewBox\s*=\s*["']([^"']+)["']/.exec(svg) ?? [];
    const [, , wide, high] = (box ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
    if (wide > 0 && high > 0) return [wide, high];
    const side = (name: string) =>
        Number.parseFloat(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)`).exec(svg)?.[1] ?? "");
    return [side("width") || 1, side("height") || 1];
}

/** How many shapes there are in a drawing. */
export const shapesIn = (svg: string): number =>
    svg.match(/<(?:path|rect|circle|ellipse|line|polyline|polygon|use)\b/g)?.length ?? 0;

/** Whether all colors of a drawing are its own: those stay as they are when the theme goes to its other side. */
export const isFixed = (svg: string): boolean =>
    !/@[a-z]/i.test(svg) && [...svg.matchAll(PAINT)].some(([, , paint]) => isColor(paint.trim()));
