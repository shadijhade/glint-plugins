// Palettes that people know by heart, for the light and the dark, in the very colors that their makers have written down:
// Nord by Sven Greb, Dracula by Zeno Rocha, Gruvbox by Pavel Pertsev, Solarized by Ethan Schoonover, Catppuccin and Rosé Pine
// by their communities, Everforest by Sainnhe Park, One Dark by the makers of Atom, Kanagawa by Tommaso Laurenzi, Tokyo Night
// by enkia, Night Owl by Sarah Drasner, and Ayu by Ike Ku.

import { readOn } from "./check.ts";
import { repainted, sidesOf, wholeOf, withScene } from "./modes.ts";
import { type Palette, paletteOf, SIGNS, type Theme } from "./theme.ts";

/** One of them. */
export interface Famous {
    readonly name: string;
    readonly light: Palette;
    readonly dark: Palette;
}

/** What the first colors of a side are for. Those after them are for {@link SIGNS}. */
const WINDOW = ["window", "sheet", "panel", "line", "text", "quiet", "accent", "folder"];

const side = (window: string, signs: string): Palette => {
    const colors = `${window} ${signs}`.split(" ");
    return Object.fromEntries([...WINDOW, ...SIGNS].map((key, at) => [key, colors[at]]));
};

export const FAMOUS: readonly Famous[] = [
    {
        name: "Nord",
        light: side(
            "#e5e9f0 #eceff4 #eceff4 #d8dee9 #2e3440 #4c566a #5e81ac #81a1c1",
            "#bf616a #d08770 #ebcb8b #a3be8c #8fbcbb #5e81ac #b48ead #b48ead",
        ),
        dark: side(
            "#3b4252 #2e3440 #3b4252 #4c566a #eceff4 #d8dee9 #88c0d0 #81a1c1",
            "#bf616a #d08770 #ebcb8b #a3be8c #8fbcbb #81a1c1 #b48ead #b48ead",
        ),
    },
    {
        name: "Dracula",
        light: side(
            "#ece9df #fffbeb #fffbeb #dedccf #1f1f1f #6c664b #a3144d #644ac9",
            "#cb3a2a #a34d14 #846e15 #14710a #036a96 #036a96 #644ac9 #a3144d",
        ),
        dark: side(
            "#21222c #282a36 #343746 #44475a #f8f8f2 #6272a4 #ff79c6 #bd93f9",
            "#ff5555 #ffb86c #f1fa8c #50fa7b #8be9fd #6272a4 #bd93f9 #ff79c6",
        ),
    },
    {
        name: "Catppuccin",
        light: side(
            "#e6e9ef #eff1f5 #eff1f5 #ccd0da #4c4f69 #5c5f77 #8839ef #1e66f5",
            "#d20f39 #fe640b #df8e1d #40a02b #179299 #1e66f5 #8839ef #ea76cb",
        ),
        dark: side(
            "#181825 #1e1e2e #313244 #45475a #cdd6f4 #a6adc8 #cba6f7 #89b4fa",
            "#f38ba8 #fab387 #f9e2af #a6e3a1 #94e2d5 #89b4fa #cba6f7 #f5c2e7",
        ),
    },
    {
        name: "Gruvbox",
        light: side(
            "#f2e5bc #fbf1c7 #f9f5d7 #d5c4a1 #3c3836 #665c54 #af3a03 #d79921",
            "#9d0006 #af3a03 #b57614 #79740e #427b58 #076678 #8f3f71 #8f3f71",
        ),
        dark: side(
            "#1d2021 #282828 #3c3836 #504945 #ebdbb2 #a89984 #fe8019 #fabd2f",
            "#fb4934 #fe8019 #fabd2f #b8bb26 #8ec07c #83a598 #d3869b #d3869b",
        ),
    },
    {
        name: "Tokyo Night",
        light: side(
            "#d6d8df #e6e7ed #e6e7ed #c1c2c7 #343b58 #6c6e75 #7b43ba #2959aa",
            "#8c4351 #965027 #8f5e15 #385f0d #33635c #2959aa #7b43ba #8c4351",
        ),
        dark: side(
            "#16161e #1a1b26 #24283b #24283b #c0caf5 #787c99 #bb9af7 #7aa2f7",
            "#f7768e #ff9e64 #e0af68 #9ece6a #73daca #7aa2f7 #bb9af7 #f7768e",
        ),
    },
    {
        name: "Solarized",
        light: side(
            "#eee8d5 #fdf6e3 #fdf6e3 #eee8d5 #073642 #586e75 #268bd2 #b58900",
            "#dc322f #cb4b16 #b58900 #859900 #2aa198 #268bd2 #6c71c4 #d33682",
        ),
        dark: side(
            "#073642 #002b36 #073642 #073642 #eee8d5 #93a1a1 #268bd2 #b58900",
            "#dc322f #cb4b16 #b58900 #859900 #2aa198 #268bd2 #6c71c4 #d33682",
        ),
    },
    {
        name: "Rosé Pine",
        light: side(
            "#faf4ed #fffaf3 #f2e9e1 #dfdad9 #464261 #797593 #d7827e #907aa9",
            "#b4637a #ea9d34 #ea9d34 #286983 #56949f #56949f #907aa9 #d7827e",
        ),
        dark: side(
            "#191724 #1f1d2e #26233a #403d52 #e0def4 #908caa #ebbcba #c4a7e7",
            "#eb6f92 #f6c177 #f6c177 #31748f #9ccfd8 #9ccfd8 #c4a7e7 #ebbcba",
        ),
    },
    {
        name: "Everforest",
        light: side(
            "#efebd4 #fdf6e3 #f4f0d9 #e0dcc7 #5c6a72 #829181 #8da101 #35a77c",
            "#f85552 #f57d26 #dfa000 #8da101 #35a77c #3a94c5 #df69ba #df69ba",
        ),
        dark: side(
            "#232a2e #2d353b #343f44 #475258 #d3c6aa #9da9a0 #a7c080 #83c092",
            "#e67e80 #e69875 #dbbc7f #a7c080 #83c092 #7fbbb3 #d699b6 #d699b6",
        ),
    },
    {
        name: "One Dark",
        light: side(
            "#eaeaeb #fafafa #fafafa #dbdbdc #383a42 #696c77 #4078f2 #c18401",
            "#e45649 #986801 #c18401 #50a14f #0184bc #4078f2 #a626a4 #ca1243",
        ),
        dark: side(
            "#21252b #282c34 #2c313a #3e4451 #d7dae0 #abb2bf #61afef #e5c07b",
            "#e06c75 #d19a66 #e5c07b #98c379 #56b6c2 #61afef #c678dd #e06c75",
        ),
    },
    {
        name: "Kanagawa",
        light: side(
            "#e5ddb0 #f2ecbc #f2ecbc #d5cea3 #545464 #716e61 #4d699b #de9800",
            "#c84053 #cc6d00 #de9800 #6f894e #4e8ca2 #4d699b #624c83 #b35b79",
        ),
        dark: side(
            "#16161d #1f1f28 #2a2a37 #363646 #dcd7ba #c8c093 #7e9cd8 #e6c384",
            "#e46876 #ffa066 #e6c384 #98bb6c #7aa89f #7e9cd8 #957fb8 #d27e99",
        ),
    },
    {
        name: "Night Owl",
        light: side(
            "#f0f0f0 #fbfbfb #fbfbfb #d9d9d9 #403f53 #5f7e97 #2aa298 #4876d6",
            "#de3d3b #c96765 #e0af02 #08916a #0c969b #4876d6 #994cc3 #d6438a",
        ),
        dark: side(
            "#01111d #011627 #0b2942 #122d42 #d6deeb #89a4bb #7fdbca #82aaff",
            "#ef5350 #f78c6c #ecc48d #c5e478 #7fdbca #82aaff #c792ea #ff5874",
        ),
    },
    {
        name: "Ayu",
        light: side(
            "#f8f9fa #fcfcfc #fcfcfc #e7eaed #5c6166 #828e9f #f29718 #55b4d4",
            "#f07171 #fa8532 #eba400 #86b300 #4cbf99 #22a4e6 #a37acc #f2a191",
        ),
        dark: side(
            "#0d1017 #10141c #161a24 #1b1f29 #bfbdb6 #5a6673 #e6b450 #59c2ff",
            "#f07178 #ff8f40 #ffb454 #aad94c #95e6cb #59c2ff #d2a6ff #f29668",
        ),
    },
];

/**
 * `theme` in the colors of a palette, for the light and the dark. What can't be read on the grounds that the theme's files
 * lie on gets as much lighter or darker as it takes.
 */
export function inFamous(theme: Theme, colors: Famous): Theme {
    const [good, ...others] = sidesOf(theme);
    const made = [false, true].reduce<Theme>(
        (made, isDark) => readOn(repainted(made, isDark, isDark ? colors.dark : colors.light), isDark),
        { ...theme, mode: undefined },
    );
    // One that was for one side alone may have a picture that was drawn for that.
    return others.length > 0 ? made : withScene(made, !good, good, wholeOf(paletteOf(theme, good), good).window);
}

/** `text` as names are compared: small letters without marks, and one space round each word. */
const folded = (text: string): string =>
    ` ${text
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .join(" ")} `;

/** The palette that `words` name: "a harbor in Tokyo Night". */
export const famousIn = (words: string): Famous | undefined =>
    FAMOUS.find(({ name }) => folded(words).includes(folded(name)));
