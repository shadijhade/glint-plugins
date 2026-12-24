// Ways to have parts of the window made of glass, which shows what is behind it. Glint's own small windows show them, as
// nobody else can bend a picture as it does.

import { type Content, looks, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { dressed } from "../making/drawn/index.ts";
import { lights } from "../making/drawn/lights.ts";
import { sideOf, styleOf, type Theme } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Studio } from "./studio.ts";
import type { Kind } from "./ways.ts";

export const GLASS: Kind = {
    id: "glass-ways",
    of: ["glass", "glassKind", "glassTint"],
    ways: {
        "Drops of water": { glass: "floats", glassKind: "clear", glassTint: 5 },
        "Window panes": { glass: "panels", glassKind: "clear", glassTint: 20 },
        "Frosted glass": { glass: "panels", glassKind: "soft", glassTint: 30 },
        "Milk glass": { glass: "panels", glassKind: "thick", glassTint: 45 },
        "Like Windows' menus": { glass: "floats", glassKind: "acrylic", glassTint: 55 },
        "All of glass": { glass: "all", glassKind: "soft", glassTint: 25 },

        "No glass": {},
        Ice: { glass: "all", glassKind: "clear", glassTint: 15 },
        Fog: { glass: "all", glassKind: "acrylic", glassTint: 35 },
        "Bottle glass": { glass: "panels", glassKind: "soft", glassTint: 75 },
        "A thick pane": { glass: "all", glassKind: "thick", glassTint: 40 },
        "Barely there": { glass: "floats", glassKind: "soft", glassTint: 10 },
    },
    picture: (look, isDark) => looks.picture(look, { isDark }),
};

/** A light for behind the glass, as long as there is nothing to see through it. */
export function behindGlass({ work }: Studio): Content {
    const { theme, isDark } = work;
    if ((styleOf(theme).glass ?? "none") === "none" || hasScene(theme, isDark)) return [];
    const lit = (theme: Theme) => dressed(theme, "scene", lights.draw({ use: "scene", seed: newSeed(), values: {} }));
    return [
        ui.text(say("Glass shows what is behind it, and there is little to see yet")),
        ui.button(say("Put soft lights behind it"), () => work.change(say(lights.label), lit), { icon: "sun-dim" }),
    ];
}

/** Whether `theme` has a picture behind its window, and not in the head alone. */
function hasScene(theme: Theme, isDark: boolean): boolean {
    const { scene = "none", sceneStrength, headCover, drawings = {} } = styleOf(theme);
    const isInHead = headCover === "scene" && !Object.keys(drawings).some((name) => name.startsWith("head"));
    return (sideOf(theme, isDark).scene ?? scene) !== "none" && sceneStrength !== 0 && !isInHead;
}
