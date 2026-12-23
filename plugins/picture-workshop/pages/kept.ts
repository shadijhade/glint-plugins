// The settings of "Resize and convert" that are there the next time: the last ones, and those with a name.

import { store } from "glint";
import type { Recipe } from "../making/recipe.ts";
import { say } from "../words.ts";

const KEY = "recipes";

/** The settings as they are the first time: photos for the web. */
function first(): Recipe {
    return {
        size: "longest",
        pixels: 1920,
        percent: 50,
        enlarges: false,
        shape: "same",
        otherShape: "5:4",
        by: "cut",
        keep: "middle",
        ground: "#ffffff",
        turn: 0,
        flip: "none",
        brightness: 0,
        contrast: 0,
        saturation: 0,
        sharpness: 0,
        format: "same",
        quality: 85,
        names: say("{name} small"),
    };
}

export interface Recipes {
    last: Recipe;
    named: Record<string, Recipe>;
}

/** All settings that are kept. What an earlier version of the plugin didn't keep is as it is the first time. */
export async function readRecipes(): Promise<Recipes> {
    const { last = {}, named = {} } = (await store.get(KEY)) ?? {};
    return { last: { ...first(), ...last }, named };
}

export function keepRecipes(recipes: Recipes): Promise<void> {
    return store.set(KEY, recipes);
}
