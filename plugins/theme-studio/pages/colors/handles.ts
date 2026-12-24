// The five handles of the wheel, and what a look becomes by them: where they are when it is opened, where they are once one
// is dragged or another rule is chosen, and which colors the window has then.

import { dice } from "../../making/chance.ts";
import type { Lch } from "../../making/color.ts";
import {
    arranged,
    HARMONIES,
    type Harmony,
    moved,
    nearest,
    standing,
    strengthOf,
    withStrength,
} from "../../making/harmony.ts";
import { repainted } from "../../making/modes.ts";
import { fiveOf, type Kind, paletteFrom, USUAL, type Wish, wishOf } from "../../making/palette.ts";
import { type Seen, sideOf, styleOf, type Theme, withStyle } from "../../making/theme.ts";
import { colorAt } from "../../making/wheel.ts";
import { carried, type Five, type Own, ownOf } from "./own.ts";

/** Where the handles are, and what is made of them. */
export interface Handles extends Five {
    /** Where they were when the one that was moved last was taken. How the others go with it is reckoned from there. */
    readonly from: readonly Lch[];
    /** The one that was moved last. */
    readonly held: number;
    /** How the others go with that. */
    readonly harmony: Harmony;
    /** The colors that the look has of its own, which go along with the five. Where all is made of the five, there are none. */
    readonly own?: Own;
}

/** The numbers of some of the five. */
const [GROUND, ACCENT, SECOND, THIRD] = [0, 1, 3, 4];

/** With less of its color than this, nothing is seen of what becomes of the ground. */
const FAINT = 25;

/** The rules by which some handle goes with another. */
const RULES = HARMONIES.filter(({ turns }) => turns.length > 0);

/** The handles for a look that is `seen` so on this side of it: each is where something in it has its color. */
export function handlesOf(theme: Theme, isDark: boolean, seen: Seen): Handles {
    const [five, wish] = [fiveOf(seen), wishOf(seen, isDark)];
    return withOwn({ five, from: five, wish, held: ACCENT, harmony: nearest(five) }, theme);
}

/** The same handles, with the colors that `theme` has of its own. */
export const withOwn = (handles: Handles, theme: Theme): Handles => ({ ...handles, own: ownOf(theme, handles) });

/**
 * `theme` in the colors that the handles say. Where nothing else in it goes with the second or the third color, those are
 * in the light behind the window as soon as they are moved.
 */
export function painted(theme: Theme, { own, five, wish, held }: Handles): Theme {
    const made = paletteFrom(five, wish);
    const style = { ...styleOf(theme), ...sideOf(theme, wish.isDark) };
    const isIdle = (which: number) => {
        const goesAlong = (key: string) => own?.leaders[key].includes(which) && isShown(key, style);
        return five[which] !== own?.five[which] && !Object.keys(own?.named ?? {}).some(goesAlong);
    };
    const colors = own ? carried(own, { five, wish }) : made;
    if (![SECOND, THIRD].some(isIdle)) return repainted(theme, wish.isDark, colors);
    const isOff = style.glowStrength === 0 && [SECOND, THIRD].includes(held);
    const light = { glowFrom: "own", ...(isOff ? { glowStrength: 30 } : {}) };
    return withStyle(repainted(theme, wish.isDark, { ...colors, glow: made.glow }), light);
}

/** Whether something in a look of this `style` has the color `key`: that of the weather is only seen where there is some. */
function isShown(key: string, { glowFrom, pattern = "none", weather = "none" }: Record<string, unknown>): boolean {
    if (key === "glow") return glowFrom === "own";
    if (key === "patternColor") return pattern !== "none";
    return key !== "weatherColor" || weather !== "none";
}

/** The handles once the one at `which` is dragged to this place on the wheel. */
export function dragged(handles: Handles, which: number, across: number, down: number): Handles {
    const points = which === handles.held ? handles.from : handles.five;
    const l = Math.min(0.97, Math.max(0.05, points[which].l));
    const from = points.with(which, { ...points[which], l });
    const five = moved(from, which, colorAt(across, down, l), handles.harmony);
    return { ...handles, five, from, held: which, wish: which === GROUND ? tinted(handles.wish) : handles.wish };
}

/** `wish` with so much of the ground's color that it is seen. */
const tinted = (wish: Wish): Wish => (wish.tint < FAINT ? { ...wish, tint: USUAL.tint } : wish);

/** The handles where the one that was moved last is so light, from 0 to 1. It stays where it is on the wheel. */
export function relit(handles: Handles, l: number): Handles {
    const { five, held } = handles;
    return withFive(handles, five.with(held, withStrength(l, five[held].h, strengthOf(five[held]))));
}

/** The handles by another rule. The one that was moved last stays where it is. */
export function ruled(handles: Handles, harmony: Harmony): Handles {
    return { ...withFive(handles, standing(handles.five, handles.held, harmony)), harmony };
}

/** The handles where chance has them, by the rule that is chosen. Where each moves by itself, chance has the rule too. */
export function thrown(handles: Handles, seed: number): Handles {
    const { between, one } = dice(seed);
    const { five, harmony } = handles;
    if (harmony.id === "together") {
        const by = between(30, 330);
        return withFive(
            handles,
            five.map((color) => withStrength(color.l, color.h + by, strengthOf(color))),
        );
    }
    const rule = harmony.turns.length > 0 ? harmony : one(RULES);
    const ground = withStrength(between(0.5, 0.8), between(0, 360), between(0.5, 1));
    const next = withFive(handles, arranged(ground, rule));
    const { window, sheet } = handles.own?.named ?? {};
    // Where the look has no grounds of its own, there would be little to see of the new ones.
    return window || sheet ? next : { ...next, own: undefined, wish: tinted(next.wish) };
}

/** The handles as they are, with all of the window made of them in the manner of a kind. */
export const inKind = (handles: Handles, kind: Kind): Handles => ({
    ...handles,
    wish: { ...handles.wish, ...kind.wish },
    own: undefined,
});

const withFive = (handles: Handles, five: readonly Lch[]): Handles => ({ ...handles, five, from: five });
