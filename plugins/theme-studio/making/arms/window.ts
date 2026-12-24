// A theme for the whole window from a coat of arms.

import type { Theme } from "glint";
import { dice } from "../chance.ts";
import type { Arms } from "./blazon.ts";
import { dayOf, deep, liveryOf, nightOf } from "./colors.ts";
import { chargeOf, shieldOf } from "./draw.ts";
import { MANNERS } from "./manners.ts";

/** The fonts for a folder's name. Windows has all of them since its version 10. */
const FONTS = [
    { headFont: "Constantia", headWeight: "regular" },
    { headFont: "Cambria", headWeight: "semibold" },
    { headFont: "Georgia", headWeight: "regular" },
    { headFont: "Palatino Linotype", headWeight: "regular" },
    { headFont: "Sitka Heading", headWeight: "semibold" },
];

/** A theme for both the light and the dark in the colors of a house, with its shield, its charge and its field. */
export function themeOf(arms: Arms, name = "A coat of arms"): Theme {
    const livery = liveryOf(arms);
    // One after another, the arms of a name have other windows and other fonts too.
    const first = dice(`${arms.name} window`);
    const turnOf = <Of>(all: readonly Of[]): Of => first.mixed(all)[arms.nth % all.length];
    const { isDeep = false, style, day, night, drawings, stickers } = turnOf(MANNERS)(arms, livery);
    const { headFont, headWeight } = turnOf(FONTS);
    // The sign on a folder is white, unless that would be on gold or on nothing.
    const onFolder = style.icons === "line" ? "@accent" : livery.isGold ? deep(livery.colour, 0.42) : "@color";
    return {
        glint: "theme",
        version: 1,
        name,
        headFont,
        style: {
            light: { ...dayOf(livery, isDeep), ...day },
            dark: { ...nightOf(livery, isDeep), ...night },
            headWeight,
            // The name has the head for itself and the shield.
            headPicture: false,
            headChips: false,
            headBand: false,
            glowFrom: "own",
            glowStrength: 28,
            ...style,
            emblem: "own:charge",
            folderSign: "own:sign",
            stickers,
            drawings: { shield: shieldOf(arms), charge: chargeOf(arms), sign: chargeOf(arms, onFolder), ...drawings },
        },
    };
}
