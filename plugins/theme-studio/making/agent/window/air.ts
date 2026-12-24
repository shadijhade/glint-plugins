// What moves in the air behind a window, as it is at one moment, and what lies over all of it as on a film.

import { dice } from "../../chance.ts";
import { box, disc, filled, lined, n, path } from "../../poster/look.ts";
import { say } from "../../poster/words.ts";
import type { Frame } from "./frame.ts";
import { BLACK, type Tone, toward, WHITE } from "./tones.ts";

/** How many of each there are in a room of a million pixels. */
const MANY: Readonly<Record<string, number>> = {
    snow: 110,
    rain: 150,
    petals: 34,
    leaves: 34,
    fireflies: 30,
    bubbles: 32,
    embers: 80,
    stars: 120,
};

/** What some of them are drawn as, on a ground of 24 by 24. */
const SHAPES: Readonly<Record<string, string>> = {
    petals: "M12 2C17 5 20 11 17 17C15.5 20.5 13.5 21 12 18.6C10.5 21 8.5 20.5 7 17C4 11 7 5 12 2Z",
    leaves: "M12 1.5C17.8 6 19.6 12.4 15.2 18L12.6 19.4V23H11.4V19.4L8.8 18C4.4 12.4 6.2 6 12 1.5Z",
    stars: "M12 1.5L13.7 10.3L22.5 12L13.7 13.7L12 22.5L10.3 13.7L1.5 12L10.3 10.3Z",
};

/** The three colors that they have: the theme's own with two lighter ones, or what goes with each. */
function tints({ look }: Frame, weather: string, tone: Tone): readonly [string, string, string] {
    const { seen, theme, isDark } = look;
    const own = theme.style?.[isDark ? "dark" : "light"]?.weatherColor;
    const lighter = (color: string, share: number) => toward(color, WHITE, share);
    if (own) return [own, lighter(own, 0.3), lighter(own, 0.55)];
    const { pink, orange, red, yellow } = seen;
    switch (weather) {
        case "petals":
            return [pink, lighter(pink, 0.35), lighter(pink, 0.6)];
        case "leaves":
            return [orange, red, yellow];
        case "fireflies":
            return [yellow, lighter(yellow, 0.3), yellow];
        case "bubbles":
            return [tone.accent, lighter(tone.accent, 0.3), seen.folder];
        case "embers":
            return [orange, yellow, red];
        case "code":
            return [tone.accent, lighter(tone.accent, 0.55), tone.accent];
    }
    // White is seen on what is dark. In the light it is a shade of the sky instead.
    const color = tone.isDark ? tone.text : toward(tone.round, tone.accent, 0.62);
    return [color, color, color];
}

/** The weather all over the window, with `share` of its strength. On each part of it the same is in the same places. */
export function weatherIn(frame: Frame, tone: Tone, share: number): string {
    const { style } = frame.look;
    const { weather } = style;
    const amount = style.weatherStrength / 100;
    if (weather === "none" || amount === 0 || share <= 0) return "";
    const id = `air-${tone.id}`;
    const colors = tints(frame, weather, tone);
    const drawn =
        weather === "rain"
            ? rain(frame, amount, colors[0])
            : weather === "code"
              ? code(frame, amount, colors)
              : flakes(frame, weather, amount, colors);
    frame.look.defs.set(id, `<g id="${id}">${drawn}</g>`);
    return `<use href="#${id}"${share < 1 ? ` opacity="${n(share)}"` : ""}/>`;
}

const manyOf = ({ wide, high }: Frame, usual: number, amount: number): number =>
    Math.min(900, Math.round(((wide * high) / 1e6) * usual * (0.3 + 1.4 * amount)));

/** Those that are a picture or a disk each. What is further back is smaller and paler. */
function flakes(frame: Frame, weather: string, amount: number, colors: readonly string[]): string {
    const throws = dice(`${weather} in the air`);
    const all = Array.from({ length: manyOf(frame, MANY[weather], amount) }, (_, nth) => {
        const near = (nth % 3) / 2;
        const [x, y] = [throws.next() * frame.wide, throws.next() * frame.high];
        const [some, tinted, turn] = [throws.next(), throws.next(), throws.whole(0, 359)];
        const color = colors[Number(tinted > 0.45) + Number(tinted > 0.8)];
        const shape = (size: number, much: number, narrow = 1) => {
            const at = `translate(${n(x)} ${n(y)}) rotate(${turn}) scale(${n((size / 24) * narrow)} ${n(size / 24)})`;
            return path(SHAPES[weather], `transform="${at} translate(-12 -12)" ${filled(color, much)}`);
        };
        const disk = (size: number, much: number) => disc(x, y, size / 2, filled(color, much));
        switch (weather) {
            case "petals":
            case "leaves":
                return shape((weather === "leaves" ? 13 : 9) + 5 * near, 0.45 + 0.4 * near, 0.35 + 0.65 * some);
            case "stars": {
                const much = 0.25 + 0.6 * some;
                if (nth % 9 > 0) return disk(1.4 + 1.4 * some, much);
                const large = n((9 + 5 * some) / 24);
                const there = `translate(${n(x)} ${n(y)}) scale(${large}) translate(-12 -12)`;
                return path(SHAPES.stars, `transform="${there}" ${filled(color, much)}`);
            }
            case "bubbles": {
                const size = 5 + 11 * near + 9 * some;
                const much = 0.3 + 0.3 * near;
                return (
                    disc(
                        x,
                        y,
                        size / 2,
                        `${filled(color, much * 0.16)} stroke="${color}" stroke-opacity="${n(much)}"`,
                    ) + disc(x - size * 0.2, y - size * 0.2, size * 0.1, filled(color, much))
                );
            }
            case "fireflies":
            case "embers": {
                const isEmber = weather === "embers";
                const size = isEmber ? 1.8 + 1.8 * near : 3 + 1.4 * near;
                // An ember goes out on its way up.
                const much = isEmber ? (y / frame.high) * (0.4 + 0.5 * some) : some ** 2;
                return disk(size * 5, much * 0.1) + disk(size * 2.6, much * 0.2) + disk(size, much);
            }
        }
        return disk(2.2 + 3 * near + some, 0.35 + 0.45 * near);
    });
    return all.join("");
}

/** Lines, a little aslant. */
function rain(frame: Frame, amount: number, color: string): string {
    const throws = dice("rain in the air");
    const slant = 0.16;
    const each = Math.ceil(manyOf(frame, MANY.rain, amount) / 3);
    const depths = [0, 0.5, 1].map((near) => {
        const lines = Array.from({ length: each }, () => {
            const long = 9 + 11 * near + 5 * throws.next();
            const y = throws.next() * (frame.high + 60) - 30;
            const x = throws.next() * (frame.wide + slant * frame.high) - slant * y;
            return `M${n(x)} ${n(y)}l${n(-long * slant)} ${n(long)}`;
        });
        return path(lines.join(""), lined(color, 0.8 + 0.5 * near, 0.16 + 0.24 * near));
    });
    return depths.join("");
}

/** Letters that fall in columns, the lowest of each the brightest. */
function code(frame: Frame, amount: number, colors: readonly string[]): string {
    const throws = dice("code in the air");
    const letters = [..."0123456789ABCDEF<>/{}=+*;:"];
    const [across, down] = [15, 17];
    const all = Array.from({ length: Math.ceil(frame.wide / across) }, (_, column) => {
        const isThere = throws.does(0.25 + 0.7 * amount);
        const long = throws.whole(7, 19);
        const foot = throws.whole(0, Math.ceil(frame.high / down) + long);
        return Array.from({ length: long }, (_, nth) => {
            const letter = throws.one(letters);
            const y = (foot - nth) * down;
            if (!isThere || y < 0 || y > frame.high + down) return "";
            const much = nth === 0 ? 0.8 : 0.5 * (1 - nth / long);
            const color = `${filled(colors[nth === 0 ? 1 : 0], Math.round(much * 20) / 20)}`;
            return say(letter, column * across, y, { size: 13, paint: color, font: "Cascadia Mono" });
        }).join("");
    });
    return all.join("");
}

// ----------------------------------------------------------------------------------------------------------- Film

/** What lies over all of the window. */
export function filmIn(frame: Frame): string {
    const { look, wide, high } = frame;
    const { style, isDark } = look;
    const over = (id: string, much: number) =>
        `<g opacity="${much}">${box(0, 0, wide, high, 0, `fill="url(#${id})"`)}</g>`;
    const tiled = (id: string, across: number, down: number, inside: string) =>
        look.defs.set(
            id,
            `<pattern id="${id}" width="${across}" height="${down}" patternUnits="userSpaceOnUse">${inside}</pattern>`,
        );
    const edges = (much: number) => {
        const stops = Array.from({ length: 13 }, (_, step) => {
            const at = step / 12;
            return `<stop offset="${n(0.438 + at * 0.562)}" stop-opacity="${n(at * at * (3 - 2 * at))}"/>`;
        });
        look.defs.set("edges", `<radialGradient id="edges" r=".707">${stops.join("")}</radialGradient>`);
        return over("edges", much);
    };
    switch (style.film) {
        case "vignette":
            return edges(isDark ? 0.55 : 0.2);
        case "scan":
            tiled("scan", 40, 2.5, box(0, 0, 40, 0.83, 0, "") + box(0, 0.83, 40, 0.83, 0, filled(BLACK, 0.35)));
            return over("scan", isDark ? 0.2 : 0.055) + edges(isDark ? 0.32 : 0.08);
        case "grain": {
            const throws = dice("grain");
            const [side, dots] = [180, 7000];
            const ways = [BLACK, WHITE].map((color) => {
                const some = Array.from({ length: dots }, () => {
                    return `M${throws.whole(0, side - 1)} ${throws.whole(0, side - 1)}h1v1h-1z`;
                });
                return path(some.join(""), filled(color));
            });
            tiled("grain", side, side, ways.join(""));
            return over("grain", isDark ? 0.09 : 0.07);
        }
    }
    return "";
}
