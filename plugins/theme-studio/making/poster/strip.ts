// The colors at the foot of a poster, side by side and each with its name.

import { colorsOf, distance, light, middle } from "../color.ts";
import { paletteOf, SIGNS } from "../theme.ts";
import { toned } from "./folders.ts";
import { box, inkOf, type Look, painted, type Room } from "./look.ts";
import { say } from "./words.ts";

/** A color to name, and how much room it has beside the others. */
type Chip = readonly [color: string, much: number];

/** The colors in their room, on one row or on two, and the small line `made` at their end. */
export function stripOf(look: Look, room: Room, made: string): string {
    const { seen, theme } = look;
    const { x, y, wide, high } = room;
    const { bright, plain } = chipsOf(look);
    const rest = seen.window;
    const line = say(made, x + wide - 22, y + high - 17, {
        size: 15,
        color: inkOf(look, rest),
        font: theme.font,
        at: "right",
    });
    if (wide > 1200) {
        const end = { ...room, x: x + wide - 300, wide: 300 };
        const all = [...bright, ...plain];
        return row(look, all, { ...room, wide: wide - 300 }) + box(end.x, y, 300, high, 0, painted(look, rest)) + line;
    }
    const upper = { ...room, high: high * 0.58 };
    const lower = { ...room, y: y + upper.high, high: high - upper.high };
    const isNew = plain.every(([color]) => distance(color, colorsOf(rest)[0]) > 0.03);
    const end: Chip[] = [[rest, 4]];
    return row(look, bright, upper) + row(look, [...plain, ...end], lower, isNew ? 3 : 2) + line;
}

/** Colors side by side. The first `count` of them have their names on them. */
function row(look: Look, chips: readonly Chip[], { x, y, wide, high }: Room, count = chips.length): string {
    const sum = chips.reduce((sum, [, much]) => sum + much, 0);
    let at = x;
    const all = chips.map(([fill, much], nth) => {
        const [start, across] = [at, (wide * much) / sum];
        const color = colorsOf(fill)[0];
        at += across;
        const name = say(color.toUpperCase(), start + 15, y + high - 17, {
            size: 16,
            color: inkOf(look, color),
            font: "Consolas",
        });
        return box(start, y, across + 1, high, 0, painted(look, fill)) + (nth < count ? name : "");
    });
    return all.join("");
}

/** The colors to name: up to eight that are apart from each other and from all grounds, then the text and the sheet. */
function chipsOf(look: Look): { bright: Chip[]; plain: Chip[] } {
    const { seen, theme, isDark } = look;
    const own = paletteOf(theme, isDark);
    const named = (keys: readonly string[]) => keys.filter((key) => key in own);
    const all: Chip[] = [
        ...colorsOf(seen.accent).map((color): Chip => [color, 2]),
        [seen.folder, 1.7],
        ...named(["title", "sidebar", "head", "toolbar"]).map((key): Chip => [middle(seen[key]), 1.2]),
        ...named(SIGNS).map((key): Chip => [toned(look, key), 1]),
    ];
    const grounds = [seen.text, seen.sheet, middle(seen.window)];
    const bright = all.filter(([color], at) => {
        const others = [...all.slice(0, at).map(([other]) => other), ...grounds];
        return others.every((other) => isApart(color, other));
    });
    return {
        bright: bright.length > 0 ? bright.slice(0, 8) : all.slice(0, 1),
        plain: [
            [seen.text, 1.4],
            [seen.sheet, 1.8],
        ],
    };
}

/** Whether one tells two colors apart where they are side by side. Of all that are nearly black, one is enough. */
const isApart = (one: string, other: string): boolean =>
    distance(one, other) > 0.07 && Math.max(light(one), light(other)) > 0.008;
