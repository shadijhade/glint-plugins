// Puts a drawing into a theme so that it is seen. Some options are the same for the light and the dark: where only one
// of them gets a drawing, the other is told to stay as it was.

import { sideOf, styleOf, type Theme, withColors, withStyle } from "../theme.ts";
import type { Use } from "./maker.ts";

type Side = "light" | "dark";

const SIDES: readonly Side[] = ["light", "dark"];

/** Nothing that can be seen, for the head of a side without a drawing there: or else it would have the scene. */
const NOTHING = "<svg viewBox='0 0 20 1'><path d='M0 0h20v1z' fill='@sheet' fill-opacity='.01'/></svg>";

/**
 * `theme` with the drawing `svg` behind its window, all over it, or behind the folder's name: in the light and in the
 * dark, or on one `side` alone. What would hide the drawing is taken out of the theme.
 */
export function dressed(theme: Theme, use: Use, svg: string, side?: Side): Theme {
    const drawings: Record<string, string> = { ...styleOf(theme).drawings, [side ? `${use}-${side}` : use]: svg };
    // One for a side alone goes before the one for both.
    if (!side) for (const one of SIDES) delete drawings[`${use}-${one}`];
    if (use === "head") return withHead(theme, drawings, side);
    const drawn = use === "scene" ? withoutCover(theme, drawings, side) : withStyle(theme, { drawings });
    return withGround(drawn, use, side);
}

/** `theme` with its `drawings` behind the head. */
function withHead(theme: Theme, drawings: Record<string, string>, side?: Side): Theme {
    const { head, headCover } = styleOf(theme);
    if (side && headCover !== "scene") {
        delete drawings.head;
        drawings[side === "dark" ? "head-light" : "head-dark"] = NOTHING;
    }
    return withStyle(theme, { drawings, headCover: "scene", head: head === "hidden" ? undefined : head });
}

/** `theme` with its own scene or pattern, on both sides or on one. */
function withGround(theme: Theme, use: "scene" | "pattern", side?: Side): Theme {
    const [style, strength] = [styleOf(theme), `${use}Strength`];
    const isHidden = style[strength] === 0;
    const shown = withStyle(theme, {
        [use]: side ? style[use] : "own",
        [strength]: isHidden ? undefined : style[strength],
    });
    const ofSide = (one: Side): string | undefined => {
        if (!side) return undefined;
        if (one === side) return "own";
        return isHidden ? "none" : sideOf(theme, one === "dark")[use];
    };
    return SIDES.reduce((theme, one) => withColors(theme, one === "dark", { [use]: ofSide(one) }), shown);
}

/** `theme` with its `drawings`, and with a scene that stays behind the window, where the head would have taken it. */
function withoutCover(theme: Theme, drawings: Record<string, string>, side?: Side): Theme {
    if (styleOf(theme).headCover !== "scene" || drawings.head) return withStyle(theme, { drawings });
    const bare = (side ? [side] : SIDES).filter((one) => !drawings[`head-${one}`]);
    if (bare.length === SIDES.length) return withStyle(theme, { drawings, headCover: undefined });
    for (const one of bare) drawings[`head-${one}`] = NOTHING;
    return withStyle(theme, { drawings });
}
