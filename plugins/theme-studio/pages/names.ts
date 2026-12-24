// Names for a look, as Glint gives them to themes that it thinks up: by the color of the look, and by what is seen in it.

import { looks } from "glint";
import { newSeed } from "../making/chance.ts";
import { lchOf, middle } from "../making/color.ts";
import { paletteOf, type Seen, sideOf, styleOf, type Theme } from "../making/theme.ts";
import { wholeOf } from "../making/modes.ts";
import type { Work } from "./work.ts";

/** How many are thought up at once. */
const MANY = 12;

/** How many are thought up for one of several looks, so that no two of these are called the same. */
const FEW = 4;

/** Where on the wheel each color ends that Glint knows by its word. */
const HUES: readonly (readonly [end: number, word: string])[] = [
    [10, "pink"],
    [40, "red"],
    [74, "orange"],
    [112, "yellow"],
    [163, "green"],
    [232, "teal"],
    [285, "blue"],
    [322, "purple"],
    [360, "pink"],
];

/** From how strong on a color is one, and not a gray that leans to it. */
const COLORED = 0.04;

/** What Glint knows by another word than the option has, and what says nothing about a place. */
const SIGHTS: Readonly<Record<string, string>> = {
    none: "",
    own: "",
    rays: "",
    shapes: "",
    ribbons: "",
    bubbles: "reef",
    fireflies: "forest",
};

/** The word for the color that a look is known by: that of its accent, or else of its window. */
function colorIn(seen: Seen): string {
    const known = [seen.accent, seen.window].map((fill) => lchOf(middle(fill))).find(({ c }) => c >= COLORED);
    return known ? HUES.find(([end]) => known.h <= end)![1] : "gray";
}

/** So many names that go with a look, each of them once. The same `seed` gives the same ones. */
async function thoughtUp(theme: Theme, isDark: boolean, seen: Seen, count: number, seed: number): Promise<string[]> {
    const { scene = "", weather = "" } = { ...styleOf(theme), ...sideOf(theme, isDark) };
    const [sight = ""] = [scene, weather].map((one) => SIGHTS[one] ?? one).filter(Boolean);
    const words = `${colorIn(seen)} ${sight}`.trim();
    const ideas = await looks.ideas({ count, seed, isDark, words });
    // One of them is called just what it was asked for.
    const names = ideas.map(({ name }) => name).filter((name) => name.toLowerCase() !== words);
    return [...new Set(names)];
}

/** Names that go with the look that there is. */
export const namesFor = ({ theme, isDark, seen }: Work): Promise<string[]> =>
    thoughtUp(theme, isDark, seen, MANY, newSeed());

/** `themes`, each with a name of its own that goes with it. */
export async function named(themes: readonly Theme[], isDark: boolean, seed: number): Promise<Theme[]> {
    const all = await Promise.all(
        themes.map((theme, nth) => {
            const isDarkOne = theme.mode ? theme.mode === "dark" : isDark;
            return thoughtUp(theme, isDarkOne, wholeOf(paletteOf(theme, isDarkOne), isDarkOne), FEW, seed + nth);
        }),
    );
    const taken = new Set<string>();
    return themes.map((theme, nth) => {
        const name = all[nth].find((name) => !taken.has(name)) ?? theme.name;
        taken.add(name);
        return { ...theme, name };
    });
}
