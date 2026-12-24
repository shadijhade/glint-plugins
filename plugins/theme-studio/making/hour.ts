// A theme for a moment of the day and of the year, by the light that there is then: the window is the sky, and one
// looks at the same place while the hours go by.

import type { Theme } from "glint";
import { type Dice, dice } from "./chance.ts";
import { changed, colorOf, lchOf, mixed, readable, textOf, wayRound } from "./color.ts";
import { type Palette, SIGNS } from "./theme.ts";

/** A moment of a day in the middle of a month. */
export interface Moment {
    /** From 0 to 24, with parts of an hour. */
    hour: number;
    /** From 0 for January to 11 for December. */
    month: number;
}

/** The sky from the top to the horizon, and the color of what is in it: the sun, or the moon by night. */
export interface Sky {
    from: string;
    to: string;
    sun: string;
    /** Whether it is so dark that lamps are lit. */
    isDark: boolean;
}

const clamp = (value: number, least = 0, most = 1): number => Math.min(most, Math.max(least, value));

/** How far `value` is on the way from `from` to `to`: 0 before it, and 1 after it. */
const way = (value: number, from: number, to: number): number => clamp((value - from) / (to - from));

const percent = (share: number): number => Math.round(share * 100);

// ----------------------------------------------------------------------------------------------------------- The light

/** The hour at which the sun is highest: the clocks have summer time from April to October. */
const noonOf = (month: number): number => (month > 2 && month < 10 ? 13 : 12);

const isMorning = ({ hour, month }: Moment): boolean => hour < noonOf(month);

/** How high the sun is when the window gets light, when it gets dark, and when the stars come out. */
const [DAWN, DUSK, NIGHTFALL] = [-2.5, 1.5, -4];

/** How high the sun is over the horizon in degrees, seen from 45 degrees north. */
function heightOf({ hour, month }: Moment): number {
    const degree = Math.PI / 180;
    const tilt = -23.4 * degree * Math.cos((month + 0.83) * 30 * degree);
    const turn = (hour - noonOf(month)) * 15 * degree;
    const north = 45 * degree;
    return Math.asin(Math.sin(north) * Math.sin(tilt) + Math.cos(north) * Math.cos(tilt) * Math.cos(turn)) / degree;
}

/** The colors of a moment: the sky, and what is lit by it. */
interface Light {
    from: string;
    to: string;
    sun: string;
    accent: string;
    folder: string;
    /** What the ground, the trees and the words are in. */
    ink: string;
}

/** The light while the sun is so high. */
type Step = readonly [height: number, light: Light];

/** A high sun leaves the accent and the folders to the month, so they are only said for a low one. */
const step = (height: number, from: string, to: string, sun: string, accent = "#b8481c", folder = "#f28c2c"): Step => [
    height,
    { from, to, sun, accent, folder, ink: mixed(from, accent, 0.5) },
];

/** As dark as it gets. */
const NIGHT = step(-18, "#070c1d", "#16213f", "#dfe6f7", "#a9c1f0", "#e8c06a");
/** As high as the sun gets. */
const NOON = step(60, "#4a9ae8", "#bbe0f8", "#fff8dc");

/** The evening, from the night up to noon. */
const EVENING: readonly Step[] = [
    NIGHT,
    step(-12, "#0c1433", "#2b3666", "#dde2f5", "#a9b8f2", "#f0bd62"),
    step(-6, "#1f2a62", "#7a4f86", "#ffd9b0", "#d0a8f0", "#f7b95c"),
    step(-2, "#453a80", "#d85e62", "#ff9468", "#ff9d86", "#ffb55e"),
    step(1, "#7a68b2", "#f98d58", "#ff7f45", "#ff9460", "#fb9a3e"),
    step(6, "#bcacda", "#ffba62", "#ffab34"),
    step(15, "#b6c0ec", "#ffd88c", "#ffc24a"),
    step(35, "#76b4ea", "#f4eccc", "#ffe39a"),
    NOON,
];

/** The morning, which is paler and has more pink. */
const MORNING: readonly Step[] = [
    NIGHT,
    step(-12, "#0d1638", "#33406f", "#e4e2f2", "#b0b8f0", "#e6bb7a"),
    step(-6, "#223468", "#8c7398", "#ffd6cc", "#d4b2ee", "#f0b48c"),
    step(-2, "#5068a8", "#e8a09c", "#ffb39c", "#f6a8ae", "#f7b98e"),
    step(1, "#a2a2d8", "#fcbcac", "#ffa878", "#c0465c", "#f09a70"),
    step(6, "#b0bce8", "#fed8c0", "#ffc67a", "#b8523c", "#f0a45c"),
    step(15, "#9cc6ee", "#f8f0e4", "#ffe08e"),
    step(35, "#62aeec", "#dcf0f6", "#fff0b8"),
    NOON,
];

/** `one` and `other` mixed on the way round the wheel: between blue and gold it is pink then, and not gray. */
function across(one: string, other: string, far: number): string {
    const [from, to] = [lchOf(one), lchOf(other)];
    return colorOf({
        l: from.l + (to.l - from.l) * far,
        c: from.c + (to.c - from.c) * far,
        h: from.h + wayRound(from.h, to.h) * far,
    });
}

const between = (one: Light, other: Light, far: number): Light => ({
    from: mixed(one.from, other.from, far),
    to: mixed(one.to, other.to, far),
    sun: mixed(one.sun, other.sun, far),
    accent: across(one.accent, other.accent, far),
    folder: across(one.folder, other.folder, far),
    ink: across(one.ink, other.ink, far),
});

/** The light of one half of the day while the sun is so high. */
function lightOf(steps: readonly Step[], height: number): Light {
    const next = steps.findIndex(([over]) => over > height);
    const at = next < 0 ? steps.length - 1 : Math.max(1, next);
    const [[low, one], [high, other]] = [steps[at - 1], steps[at]];
    return between(one, other, way(height, low, high));
}

// ------------------------------------------------------------------------------------------------------------ The year

/** What a month does to the light, and what there is to see in it. */
interface Month {
    /** What the top and the foot of the sky are tinted with by day, and both by night. */
    sky: string;
    haze: string;
    night: string;
    /** What the accent, the folders and the ground are by day, and the accent by night. */
    accent: string;
    folder: string;
    ink: string;
    moon: string;
    /** The scenes that one can look at. */
    places: readonly string[];
    /** The weather by day and by night. */
    days: readonly string[];
    nights: readonly string[];
}

const YEAR: readonly Month[] = [
    {
        sky: "#8fb6e8",
        haze: "#f3f7ff",
        night: "#123c6e",
        accent: "#2b64a8",
        folder: "#86aeea",
        ink: "#1f4278",
        moon: "#a8ccff",
        places: ["rooftops", "forest"],
        days: ["snow"],
        nights: ["snow", "stars"],
    },
    {
        sky: "#a9abee",
        haze: "#fbeef8",
        night: "#2b2c74",
        accent: "#5a4fb8",
        folder: "#a19fe6",
        ink: "#37307a",
        moon: "#c0b8ff",
        places: ["city", "rooftops"],
        days: ["snow", "none"],
        nights: ["stars"],
    },
    {
        sky: "#88c6de",
        haze: "#e6f7dc",
        night: "#0f4656",
        accent: "#1f7a62",
        folder: "#7cc49a",
        ink: "#14504e",
        moon: "#9fd8d0",
        places: ["forest", "clouds", "sea"],
        days: ["rain", "none"],
        nights: ["stars", "rain"],
    },
    {
        sky: "#aab6f2",
        haze: "#ffe0ec",
        night: "#4a2a66",
        accent: "#c2186b",
        folder: "#f58fb0",
        ink: "#5c2a5e",
        moon: "#f4b0d4",
        places: ["blossom", "meadow"],
        days: ["petals"],
        nights: ["petals", "stars"],
    },
    {
        sky: "#84ceee",
        haze: "#e6f8c0",
        night: "#0f4e46",
        accent: "#2f7d3a",
        folder: "#96ca54",
        ink: "#1c4e34",
        moon: "#b8e08c",
        places: ["meadow", "clouds"],
        days: ["none", "petals"],
        nights: ["stars", "fireflies"],
    },
    {
        sky: "#78c8f0",
        haze: "#f8f49c",
        night: "#0b5250",
        accent: "#4a7d10",
        folder: "#f6a21e",
        ink: "#37501a",
        moon: "#d4ec74",
        places: ["meadow", "forest"],
        days: ["none"],
        nights: ["fireflies"],
    },
    {
        sky: "#5cb8f6",
        haze: "#e2f6fa",
        night: "#0e4a7c",
        accent: "#0a6cba",
        folder: "#ffae2c",
        ink: "#0f4478",
        moon: "#84d2f4",
        places: ["sea", "reef", "clouds"],
        days: ["none"],
        nights: ["stars"],
    },
    {
        sky: "#cfe4e4",
        haze: "#ffd684",
        night: "#22348a",
        accent: "#c04a0a",
        folder: "#f2a02c",
        ink: "#6a3a1a",
        moon: "#ffc878",
        places: ["dunes", "peaks", "meadow"],
        days: ["none"],
        nights: ["stars"],
    },
    {
        sky: "#dcd8f0",
        haze: "#ffdc9c",
        night: "#44305e",
        accent: "#9d3b4e",
        folder: "#eaa03a",
        ink: "#5a2c44",
        moon: "#f0b0b8",
        places: ["clouds", "peaks", "rooftops"],
        days: ["none", "leaves"],
        nights: ["stars", "embers"],
    },
    {
        sky: "#ecd9d2",
        haze: "#ffc46e",
        night: "#552840",
        accent: "#b4480e",
        folder: "#ee8630",
        ink: "#643214",
        moon: "#ffa766",
        places: ["forest", "peaks", "rooftops"],
        days: ["leaves"],
        nights: ["leaves", "stars"],
    },
    {
        sky: "#b9bfd8",
        haze: "#f0dce4",
        night: "#363050",
        accent: "#7a4468",
        folder: "#c08c84",
        ink: "#40304e",
        moon: "#cdb4e8",
        places: ["city", "forest", "rooftops"],
        days: ["rain", "leaves"],
        nights: ["rain", "stars"],
    },
    {
        sky: "#a6c6e4",
        haze: "#f6f8f4",
        night: "#123a64",
        accent: "#1c6b58",
        folder: "#dc6a5e",
        ink: "#16463e",
        moon: "#8fe8cc",
        places: ["forest", "rooftops"],
        days: ["snow"],
        nights: ["snow", "stars"],
    },
];

/** The light of a moment in its own month. */
function lightIn(moment: Moment): Light {
    const { hour, month } = moment;
    const { sky, haze, night, accent, folder, ink, moon } = YEAR[month];
    const [height, noon] = [heightOf(moment), noonOf(month)];
    // About noon, the light of the morning becomes that of the evening.
    const light = between(lightOf(MORNING, height), lightOf(EVENING, height), way(hour - noon, -2, 2));
    // A month is seen best at its noon and in the middle of the night: a low sun colors everything.
    const top = heightOf({ hour: noon, month });
    const day = way(height, NIGHTFALL, top);
    const high = way(height, 7, 7 + 0.3 * (top - 7));
    const dark = way(height, NIGHTFALL, -16);
    return {
        from: mixed(mixed(light.from, sky, 0.8 * day), night, 0.3 * dark),
        to: mixed(mixed(light.to, haze, 0.9 * day), night, 0.75 * dark),
        sun: light.sun,
        accent: across(across(light.accent, accent, high), moon, 0.8 * dark),
        folder: across(light.folder, folder, high),
        ink: across(light.ink, ink, high),
    };
}

/** The colors of the sky at a moment. In summer the days are longer. */
export function skyAt(moment: Moment): Sky {
    const { from, to, sun } = lightIn(moment);
    return { from, to, sun, isDark: heightOf(moment) < (isMorning(moment) ? DAWN : DUSK) };
}

// ----------------------------------------------------------------------------------------------------------- The names

/** What the seasons call their nights, their mornings and their days. */
const SEASONS = [
    ["Winter night", "Frosty morning", "Short winter day"],
    ["Spring night", "Spring morning", "Spring afternoon"],
    ["Summer night", "Summer morning", "Long summer day"],
    ["Autumn night", "Misty autumn morning", "Golden autumn day"],
] as const;

/** All names that a moment can have. */
export const NAMES: readonly string[] = [
    "First light",
    "Sunrise",
    ...SEASONS.flat(),
    "Late summer afternoon",
    "Late autumn day",
    "Golden hour",
    "Sunset",
    "Blue hour",
];

/** What a moment is called: one of {@link NAMES}. */
export function nameOf(moment: Moment): string {
    const { hour, month } = moment;
    const height = heightOf(moment);
    const [night, morning, day] = SEASONS[Math.floor(((month + 1) % 12) / 3)];
    if (height < -11) return night;
    if (isMorning(moment)) {
        if (height < DAWN) return "First light";
        if (height < 5) return "Sunrise";
        return hour < 12 ? morning : day;
    }
    if (height < -5) return "Blue hour";
    if (height < DUSK) return "Sunset";
    if (height < 9) return "Golden hour";
    if (month === 10) return "Late autumn day";
    return (month === 7 || month === 8) && hour > 14.5 ? "Late summer afternoon" : day;
}

// ----------------------------------------------------------------------------------------------------------- The theme

/** Where each sign's color is on the wheel. */
const HUES = { red: 25, orange: 52, yellow: 88, green: 150, teal: 190, blue: 258, purple: 300, pink: 350 };

/** How the name of the folder can be written. */
const HEADS = [
    { headWeight: "thin" },
    { headFont: "Candara", headWeight: "thin" },
    { headFont: "Georgia", headWeight: "regular" },
    { headFont: "Sitka Heading", headWeight: "regular" },
];

/** What one sees of a place by night or by day: there are no kites by night, but planets. */
const sceneOf = (place: string, isNight: boolean): string => (place === "clouds" && isNight ? "planets" : place);

/** The weather that a place can have: a reef has only bubbles, and fireflies are over the grass. */
function weatherOf(place: string, weather: string): string {
    if (place === "reef") return "bubbles";
    return weather === "fireflies" && !["meadow", "forest"].includes(place) ? "stars" : weather;
}

/** The weather in a theme. The stars and the fireflies come out as it gets dark. */
function weatherIn(weather: string, height: number): { weather?: string; weatherStrength?: number } {
    if (weather === "none") return {};
    return { weather, weatherStrength: percent(height < NIGHTFALL ? 0.15 + 0.4 * way(height, NIGHTFALL, -14) : 0.5) };
}

/** A color of the sky as a ground that words can be read on. An orange that gets dark goes to red and not to brown. */
function groundOf(color: string, isDark: boolean): string {
    return changed(color, ({ l, c, h }) => {
        if (!isDark) return { l: clamp(0.84 + (l - 0.75) * 0.6, 0.82, 0.965) };
        const ember = h > 25 && h < 80 ? 0.6 * way(l, 0.4, 0.75) : 0;
        return { l: clamp(0.15 + (l - 0.15) * 0.42, 0.15, 0.39), c: c * 1.05, h: h + (20 - h) * ember };
    });
}

/** The light behind the window. A scene has its lamps and its moon from the second color. */
function glowOf({ to, sun, accent, folder }: Light, isDark: boolean): string {
    if (isDark) return textOf({ from: accent, to: mixed(sun, folder, 0.4), at: 90 });
    return textOf({ from: mixed(sun, to, 0.5), to: sun });
}

/** Where the light behind the window is: along the horizon while the sun is near it, and over the window later. */
function shineOf(height: number): { glowShape: string; glowStrength: number } {
    const low = way(height, 14, 7) * way(height, -9, -5);
    if (low > 0) return { glowShape: "horizon", glowStrength: percent(low) };
    return { glowShape: "lamp", glowStrength: percent(0.5 * Math.max(way(height, 14, 22), way(height, -9, -18))) };
}

/** The colors of the window under this sky. */
function paletteOf(light: Light, isDark: boolean): Palette {
    const [from, to] = [groundOf(light.from, isDark), groundOf(light.to, isDark)];
    const sheet = mixed(from, to, 0.5);
    const panel = changed(sheet, ({ l, c }) => (isDark ? { l: Math.min(l + 0.05, 0.38) } : { l: 0.982, c: c * 0.3 }));
    const grounds = [from, to, sheet, panel];
    const { h } = lchOf(isDark ? from : light.ink);
    const text = readable(colorOf(isDark ? { l: 0.965, c: 0.014, h } : { l: 0.26, c: 0.08, h }), grounds, 7);
    const signs = SIGNS.map((name) => {
        const own = colorOf({ l: (isDark ? 0.78 : 0.56) + (name === "yellow" ? 0.04 : 0), c: 0.13, h: HUES[name] });
        return [name, readable(mixed(own, light.sun, isDark ? 0.2 : 0.1), grounds, 3.1)];
    });
    return {
        window: textOf({ from, to }),
        sheet,
        panel,
        text,
        quiet: readable(mixed(text, sheet, 0.32), grounds, 4.6),
        accent: readable(light.accent, grounds, 4.5),
        folder: readable(light.folder, [sheet], isDark ? 3 : 1.55),
        ...Object.fromEntries(signs),
        glow: glowOf(light, isDark),
    };
}

/** A theme in the light of a moment. A seed has its own place for each month, and the same one the whole day. */
export function themeAt(moment: Moment, seed: number): Theme {
    const month = YEAR[moment.month];
    const light = lightIn(moment);
    const height = heightOf(moment);
    const isNight = height < NIGHTFALL;
    const { isDark } = skyAt(moment);
    const throws = (what: string): Dice => dice(`${seed} ${what} ${moment.month}`);
    const { headFont, headWeight } = throws("head").one(HEADS);
    const place = throws("place").one(month.places);
    const weather = weatherOf(place, throws("weather").one(isNight ? month.nights : month.days));
    const palette = paletteOf(light, isDark);
    // Snow in the light is a shade of the accent if nothing is said, but this sky is deep enough for white.
    const side = weather === "snow" && !isDark ? { ...palette, weatherColor: "#ffffff" } : palette;
    return {
        glint: "theme",
        version: 1,
        name: nameOf(moment),
        mode: isDark ? "dark" : "light",
        ...(headFont ? { headFont } : {}),
        style: {
            [isDark ? "dark" : "light"]: side,
            sheet: "open",
            seeThrough: 100,
            scene: sceneOf(place, isNight),
            sceneStrength: 90,
            ...weatherIn(weather, height),
            glowFrom: "own",
            ...shineOf(height),
            corners: "round",
            lines: "none",
            motion: isNight ? "slow" : "usual",
            head: "huge",
            headWeight,
            headChips: false,
            headBand: false,
            address: "pill",
        },
    };
}
