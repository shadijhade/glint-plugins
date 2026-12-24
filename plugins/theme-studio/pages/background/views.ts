// How the ways of a part are seen: in a small window of Glint, from close by where that would be too small, and as words.

import { looks, type Seen as Picture } from "glint";
import { eachOf, isDark as isDarkColor, mixed } from "../../making/color.ts";
import { inkOf, type Look } from "../../making/poster/look.ts";
import { plain, type Theme, withStyle } from "../../making/theme.ts";
import { type Says, withKeys } from "../ways.ts";
import { asSvg, lookAt } from "./near.ts";
import { NOTHING } from "./small.ts";

/** A look in a small window that `shows` these. Options that would only hide what it is about are as `pose` has them. */
export const small =
    (shows: "list" | "tiles" | "cover", pose: Says = {}) =>
    (look: Theme, isDark: boolean): Picture =>
        looks.picture(withKeys(look, pose), { isDark, shows });

/** A part of the window from close by, which `draws` it. `corner` says the color that there is where its first corner is. */
export const near =
    (draws: (look: Look) => string, corner: (look: Look) => string) =>
    async (theme: Theme, isDark: boolean): Promise<Picture> => {
        const seen = await looks.colors(theme, isDark);
        const look = lookAt(theme, seen);
        const drawing = asSvg(look, draws(look));
        const ground = corner(look);
        return looks.picture(covered(drawing, ground, inkOf(look, ground), isDark), { isDark, shows: "cover" });
    };

/**
 * A look with nothing but `drawing` to be seen. So a tile has it as large as it has a small window, and Glint turns it
 * round where one reads from the right.
 */
function covered(drawing: string, window: string, text: string, isDark: boolean): Theme {
    // Of a color in the middle between light and dark, Glint would take light text for dark text.
    const end = isDarkColor(text) ? "#ffffff" : "#000000";
    const ground = eachOf(window, (color) => mixed(color, end, 0.06));
    return withStyle(plain(), {
        scene: "own",
        sceneStrength: 100,
        glowStrength: 0,
        stickers: [NOTHING],
        drawings: { scene: drawing },
        [isDark ? "dark" : "light"]: { window: ground, text, quiet: text },
    });
}
