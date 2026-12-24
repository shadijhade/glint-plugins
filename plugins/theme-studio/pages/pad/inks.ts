// The paint box of the pad: what one can draw in, and what color each of those has in the look that there is.

import { colorsOf, distance, fillOf, isDark, middle, mixed, readable } from "../../making/color.ts";
import type { Ink, Pad } from "../../making/pixels.ts";
import { paletteOf } from "../../making/theme.ts";
import type { Work } from "../work.ts";
import { freeBeside, onDrawn, onPicture, WIDE } from "./beside.ts";

/** What always stands in the paint box. What has a "@" is a color of the look, and changes with it. */
const INKS: readonly { ink: Ink; label: string }[] = [
    { ink: "@accent", label: "Accent" },
    { ink: "@red", label: "Red" },
    { ink: "@orange", label: "Orange" },
    { ink: "@yellow", label: "Yellow" },
    { ink: "@green", label: "Green" },
    { ink: "@teal", label: "Teal" },
    { ink: "@blue", label: "Blue" },
    { ink: "@purple", label: "Purple" },
    { ink: "@pink", label: "Pink" },
    { ink: "@second", label: "Second color" },
    { ink: "@text", label: "Text" },
    { ink: "@quiet", label: "Quiet text" },
    { ink: "#1e1a2b", label: "Ink" },
    { ink: "#ffffff", label: "White" },
    { ink: "#c9cbe6", label: "Silver" },
    { ink: "#f6cfa8", label: "Cream" },
    { ink: "#8a5a3c", label: "Brown" },
];

/** What a drawing by chance has its outline and its eyes in. */
const OUTLINE: Ink = "#1e1a2b";

/** How many stand side by side. */
export const ACROSS = 9;

/** How large the place of one is in the drawing of the paint box, and how much of that is free around it. */
const PLACE = 70;
const FREE = 5;

/** Which of the inks in the paint box is the person's own. The others that are on the pad stand behind it. */
export const OWN = INKS.length;

/** What is in the paint box: what always is, the person's `own` color, what else is on the pad, and what is `chosen`. */
export function inksFor(pad: Pad, own: Ink, chosen: Ink): { ink: Ink; label: string }[] {
    const known = new Set([...INKS.map(({ ink }) => ink), own]);
    const others = new Set([...pad.cells, chosen].filter((ink) => ink && !known.has(ink)) as Ink[]);
    return [
        ...INKS,
        { ink: own, label: "Your own color" },
        ...[...others].sort().map((ink) => ({ ink, label: "A color on the pad" })),
    ];
}

/** What color Glint gives each ink where the window has the look of `work`. */
export function inkColors({
    theme,
    isDark: isDarkSide,
    seen,
}: Pick<Work, "theme" | "isDark" | "seen">): (ink: Ink) => string {
    const own = paletteOf(theme, isDarkSide);
    const [accent, glow] = [fillOf(seen.accent), fillOf(own.glow ?? "")];
    // The highlight is read on all grounds, where the look names one of them or a highlight.
    const isTurned = isDark(middle(seen.window)) !== isDark(seen.sheet);
    const grounds = [...(isTurned ? [] : colorsOf(seen.window)), seen.sheet, seen.panel];
    const isOwn = ["accent", "window", "sheet", "panel", "text", "quiet"].some((key) => own[key]);
    const all: Readonly<Record<string, string>> = {
        ...seen,
        accent: isOwn ? readable(accent.from, grounds) : accent.from,
        second: accent.to ?? glow.to ?? own.glow ?? seen.folder,
    };
    return (ink) => {
        if (!ink.startsWith("@")) return ink;
        const [role, part] = ink.slice(1).split("-");
        const color = middle(all[role] ?? seen.text);
        return part ? mixed(middle(seen.window), color, Number(part) / 100) : color;
    };
}

/** The inks of the look that can be told apart in one drawing, for one by chance. */
export function inksByChance(colors: (ink: Ink) => string): Ink[] {
    const apart: Ink[] = [];
    for (const { ink } of INKS) {
        const isNew = [OUTLINE, ...apart].every((other) => distance(colors(ink), colors(other)) > 0.12);
        if (ink.startsWith("@") && isNew) apart.push(ink);
    }
    return [OUTLINE, ...apart];
}

const rowsFor = (count: number): number => Math.ceil(count / ACROSS);

/** Where the ink with this `number` stands among so many, from 0 to 1. */
export function placeOf(number: number, count: number): { across: number; down: number; step: number } {
    const [column, row] = [number % ACROSS, Math.floor(number / ACROSS)];
    return { across: onPicture((column + 0.5) / ACROSS), down: (row + 0.5) / rowsFor(count), step: 1 / ACROSS };
}

/** The number of the ink among so many that stands at a place, or nearest to it. */
export function numberAt(across: number, down: number, count: number): number {
    const at = (part: number, of: number) => Math.min(of - 1, Math.floor(part * of));
    return Math.min(count - 1, at(down, rowsFor(count)) * ACROSS + at(onDrawn(across), ACROSS));
}

/** The number of the ink where the handle goes `from` one. A key moves it by a column, which is less than a row is high. */
export function numberFrom(from: number, across: number, down: number, count: number): number {
    const here = placeOf(from, count);
    const steps = Math.abs(down - here.down) / here.step;
    const isKey =
        across === here.across && (down === 0 || down === 1 || [1, 5].some((far) => Math.abs(steps - far) < 1e-6));
    const next = from + Math.sign(down - here.down) * ACROSS;
    return isKey && next >= 0 && next < count ? next : numberAt(across, down, count);
}

/** The picture of the paint box. What changes with the look is round in it, and what stays as it is has corners. */
export function boxOf(inks: readonly Ink[], colors: (ink: Ink) => string): Uint8Array<ArrayBuffer> {
    const side = PLACE - 2 * FREE;
    const each = inks.map((ink, number) => {
        const [x, y] = [(number % ACROSS) * PLACE + FREE, Math.floor(number / ACROSS) * PLACE + FREE];
        const [color, round] = [colors(ink), ink.startsWith("@") ? side / 2 : side / 5];
        const line = isDark(color) ? "#ffffff" : "#000000";
        const paint = `<rect x="${x}" y="${y}" width="${side}" height="${side}" rx="${round}" fill="${color}"`;
        const edge = `${paint} stroke="${line}" stroke-opacity=".22" stroke-width="2"/>`;
        if (number !== OWN) return edge;
        const [middleX, middleY] = [x + side / 2, y + side / 2];
        const plus = `M${middleX - 12} ${middleY}h24M${middleX} ${middleY - 12}v24`;
        return `${edge}<path d="${plus}" stroke="${line}" stroke-width="5" stroke-linecap="round"/>`;
    });
    const [wide, high] = [ACROSS * PLACE + freeBeside(ACROSS * PLACE), rowsFor(inks.length) * PLACE];
    const scale = (WIDE + freeBeside(WIDE)) / wide;
    const frame = `width="${wide * scale}" height="${high * scale}" viewBox="0 0 ${wide} ${high}"`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${frame}>${each.join("")}</svg>`;
    return new TextEncoder().encode(svg);
}
