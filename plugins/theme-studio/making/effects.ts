// Effects that change a whole look at once, as a filter does a photo, each as far as one wants. They start from the
// colors as they are seen, so that they change a theme that names none too. Those of the last group leave the colors as
// they are: they have something live on the window.

import { ALIVE } from "./effects/alive/index.ts";
import { type Recipe, filtered } from "./effects/filter.ts";
import { LIGHT } from "./effects/light.ts";
import { type Alive, enlivened } from "./effects/living.ts";
import { MOOD } from "./effects/mood.ts";
import { PRINT } from "./effects/print.ts";
import { SCREEN } from "./effects/screen.ts";
import { TIME } from "./effects/time.ts";
import type { Seen, Theme } from "./theme.ts";

/** One effect. */
export interface Effect {
    id: string;
    /** What it is called. */
    label: string;
    /** What it does, in a few words. */
    detail: string;
    group: "light" | "mood" | "print" | "screen" | "time" | "life";
    /** `theme` with so much of the effect on it, from 0 to 100. `seen` is what the theme looks like. */
    make(theme: Theme, strength: number, seen: { light: Seen; dark: Seen }): Theme;
}

/** What the effects are sorted into, in the order in which they are shown. */
export const GROUPS: readonly { id: Effect["group"]; label: string }[] = [
    { id: "light", label: "Light" },
    { id: "mood", label: "Mood" },
    { id: "print", label: "Printed and drawn" },
    { id: "screen", label: "Screens" },
    { id: "time", label: "Seasons and years" },
    { id: "life", label: "Alive" },
];

const of = (group: Effect["group"], recipes: readonly Recipe[]): Effect[] =>
    recipes.map((recipe) => ({
        id: recipe.id,
        label: recipe.label,
        detail: recipe.detail,
        group,
        make: (theme, strength, seen) => filtered(theme, recipe, strength, seen),
    }));

const living = (alive: Alive): Effect => ({
    id: alive.id,
    label: alive.label,
    detail: alive.detail,
    group: "life",
    make: (theme, strength) => enlivened(theme, alive, strength),
});

/** All effects, group by group. */
export const EFFECTS: readonly Effect[] = [
    ...of("light", LIGHT),
    ...of("mood", MOOD),
    ...of("print", PRINT),
    ...of("screen", SCREEN),
    ...of("time", TIME),
    ...ALIVE.map(living),
];

/**
 * `theme` with these effects on it, one after another. `seen` says what a theme looks like, and is asked anew for each.
 * An effect that isn't known is left out.
 */
export async function applied(
    theme: Theme,
    effects: readonly { id: string; strength: number }[],
    seen: (theme: Theme) => { light: Seen; dark: Seen } | Promise<{ light: Seen; dark: Seen }>,
): Promise<Theme> {
    let made = theme;
    for (const { id, strength } of effects) {
        const effect = strength > 0 ? EFFECTS.find((one) => one.id === id) : undefined;
        if (effect) made = effect.make(made, strength, await seen(made));
    }
    return made;
}
