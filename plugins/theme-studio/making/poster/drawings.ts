// A theme's own drawings on a poster: only the shapes in them, in the theme's colors, drawn once and used in any size.

import { colorsOf, middle, mixed } from "../color.ts";
import { type Look, lined, n, type Room } from "./look.ts";

/** What there is in a drawing that is drawn, and what is said about it. All else is left out. */
const SHAPES = new Set(
    (
        "g path rect circle ellipse line polyline polygon defs use symbol clipPath mask " +
        "linearGradient radialGradient stop"
    ).split(" "),
);
const SAID = new Set(
    (
        "id x y width height rx ry cx cy r x1 y1 x2 y2 fx fy fr offset opacity fill-opacity stroke-opacity " +
        "stop-opacity stroke-width stroke-miterlimit stroke-dashoffset stroke-dasharray points d transform " +
        "gradientTransform fill-rule clip-rule stroke-linecap stroke-linejoin gradientUnits clipPathUnits maskUnits " +
        "maskContentUnits spreadMethod mask-type viewBox preserveAspectRatio fill stroke stop-color clip-path mask " +
        "href shape-rendering"
    ).split(" "),
);

/** The drawing that a theme has for `name`, on the side of it that is drawn. */
export function drawingFor({ style, isDark }: Look, name: string): string | undefined {
    const all: Record<string, string> = style.drawings ?? {};
    return all[`${name}-${isDark ? "dark" : "light"}`] ?? all[name];
}

/** How wide and how high a drawing is. */
export function sizeOf(drawing: string): [wide: number, high: number] {
    const [, , wide = 48, high = 48] = viewBoxOf(drawing)
        .split(/[\s,]+/)
        .map(Number);
    return [wide, high];
}

const viewBoxOf = (drawing: string): string => /viewBox=['"]([-\d.\s,]+)['"]/.exec(drawing)?.[1].trim() ?? "0 0 48 48";

/** How a drawing is used. */
interface Use {
    name: string;
    /** What the drawing calls its own color. */
    color: string;
    /** The strokes of a sign on a ground of 24 by 24, for the place that the drawing has for one. */
    sign?: string;
    /** How it fits into a room of another shape, as SVG says that. */
    fit?: string;
}

/**
 * `drawing` in a room, in the colors of the theme. One that fits by being larger than the room goes over its edges, and
 * any other ends where its own ground does, as Glint draws it.
 */
export function placed(look: Look, drawing: string, { x, y, wide, high }: Room, use: Use): string {
    const { name, color, sign = "", fit } = use;
    const id = `${name}-${color.slice(1)}`.replace(/[^\w-]/g, "");
    if (!look.defs.has(id)) look.defs.set(id, symbolOf(look, drawing, id, color, sign, fit));
    return `<use href="#${id}" x="${n(x)}" y="${n(y)}" width="${n(wide)}" height="${n(high)}"/>`;
}

function symbolOf(look: Look, drawing: string, id: string, color: string, sign: string, fit?: string): string {
    const [, root = ""] = /^[^<]*<svg\b([^>]*)>/.exec(drawing) ?? [];
    const all = attributesOf(look, root, id, color).filter(([key]) => /^(fill|stroke|opacity)/.test(key));
    const tags = drawing.matchAll(/<(\/?)([a-z]+)((?:\s+[\w:-]+\s*=\s*(?:'[^']*'|"[^"]*"))*)\s*(\/?)>/gi);
    const inside = [...tags].map(([, end, name, says, isAlone]) => {
        if (!SHAPES.has(name)) return "";
        if (end) return `</${name}>`;
        const said = attributesOf(look, says, id, color);
        return says.includes("mark") && isMark(said, id)
            ? markIn(said, sign)
            : `<${name}${written(said)}${isAlone && "/"}>`;
    });
    const says = `id="${id}" viewBox="${viewBoxOf(drawing)}"`;
    const fits = fit ? ` preserveAspectRatio="${fit}" overflow="visible"` : "";
    return `<symbol ${says}${fits}><g${written(all)}>${inside.join("")}</g></symbol>`;
}

type Said = readonly (readonly [key: string, value: string])[];

const written = (said: Said): string => said.map(([key, value]) => ` ${key}="${value}"`).join("");

/** Whether this is the place for a sign, which itself is never seen. */
const isMark = (said: Said, id: string): boolean => said.some(([key, value]) => key === "id" && value === `${id}-mark`);

function markIn(said: Said, sign: string): string {
    if (!sign) return "";
    const { x = "0", y = "0", width = "24", fill = "#ffffff" } = Object.fromEntries(said);
    const at = `transform="translate(${x} ${y}) scale(${Number(width) / 24})"`;
    return `<path d="${sign}" ${at} ${lined(fill, 2.2)} stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** What a tag says, as far as it is known, with names that no other drawing has and with the theme's colors. */
function attributesOf(look: Look, says: string, id: string, own: string): Said {
    return [...says.matchAll(/([\w:-]+)\s*=\s*(?:'([^']*)'|"([^"]*)")/g)].flatMap(([, name, one, other]) => {
        const [key, value] = [name === "xlink:href" ? "href" : name, one ?? other];
        if (!SAID.has(key) || /["<>&]/.test(value)) return [];
        if (key === "id") return [[key, `${id}-${value}`]];
        if (key === "href") return value.startsWith("#") ? [[key, `#${id}-${value.slice(1)}`]] : [];
        if (value.includes("url(")) return /^url\(#[\w-]+\)$/.test(value) ? [[key, value.replace("#", `#${id}-`)]] : [];
        return [[key, value.startsWith("@") ? colorIn(look, value.slice(1), own) : value]];
    });
}

/** The color that a drawing calls `name`: "accent", "color" for its own, or "line-40" for 40 % of it on the window. */
function colorIn({ seen }: Look, name: string, own: string): string {
    const [key, much] = name.split("-");
    const [accent, second = colorsOf(seen.glow)[1] ?? seen.folder] = colorsOf(seen.accent);
    const others: Record<string, string> = {
        accent,
        second,
        color: own,
        light: mixed(own, "#ffffff", 0.35),
        dark: mixed(own, "#000000", 0.35),
    };
    const color = others[key] ?? middle(seen[key] ?? own);
    return much ? mixed(middle(seen.window), color, Number(much) / 100) : color;
}
