// The light behind the window, what falls through it, and what lies over all of it like a film.

import type { Kind } from "../ways.ts";
import { bare } from "./small.ts";
import { small } from "./views.ts";

/** A pattern would lie over all light and all weather in a tile so small. */
const cover = small("cover", { pattern: "none" });

export const LIGHTS: Kind = {
    id: "light-ways",
    of: ["glowFrom", "glowShape", "glowStrength", "weather", "weatherStrength", "film"],
    ways: {
        "Under a lamp": { glowShape: "lamp", glowStrength: 85 },
        "Rainy evening": { glowShape: "lamp", glowStrength: 40, weather: "rain", weatherStrength: 80 },
        "Sun on the horizon": { glowShape: "horizon", glowStrength: 90 },
        Snowfall: { glowShape: "horizon", glowStrength: 35, weather: "snow", weatherStrength: 80 },
        "All aglow": { glowShape: "whole", glowStrength: 80 },
        "Under water": { glowShape: "corners", glowStrength: 60, weather: "bubbles", weatherStrength: 75 },

        "By the fire": { glowShape: "horizon", glowStrength: 75, weather: "embers", weatherStrength: 85 },
        "Clear night": { glowStrength: 25, weather: "stars", weatherStrength: 80 },
        "From two corners": { glowShape: "corners", glowStrength: 85 },
        "Falling petals": { glowStrength: 60, weather: "petals", weatherStrength: 80 },
        "Old screen": { glowStrength: 20, weather: "code", weatherStrength: 70, film: "scan" },
        "Dark edges": { glowShape: "lamp", glowStrength: 55, film: "vignette" },

        Fireflies: { glowShape: "horizon", glowStrength: 30, weather: "fireflies", weatherStrength: 90 },
        "No light": { glowStrength: 0 },
        "Falling leaves": { glowShape: "lamp", glowStrength: 55, weather: "leaves", weatherStrength: 80 },
        "Old film": { glowShape: "corners", glowStrength: 45, film: "grain" },
        "From one corner": { glowStrength: 95 },
        "Silent snow": { glowStrength: 0, weather: "snow", weatherStrength: 50, film: "vignette" },
    },
    picture: (look, isDark) => cover(bare(look), isDark),
};
