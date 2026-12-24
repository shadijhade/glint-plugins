// The coat of arms of a house, for a name that somebody types, and the windows that belong to it.

import { ui } from "glint";
import { armsOf, bannerOf, nameOf, themeOf } from "../making/arms.ts";
import type { Theme } from "../making/theme.ts";
import { say } from "../words.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";

/** How many houses there are at once. */
const MANY = 6;

/** How many letters of a name are in that of the theme, which others only get with 40 at the most. */
const LONGEST = 30;

/** A coat of arms and its window. */
interface House extends Omit<Choice, "isDark"> {
    /** What the theme is called once it is on. As a small window it has the name alone, for which there is room. */
    called: string;
    /** The arms, as a picture. */
    banner: string;
}

/** What there is to see: the houses for what was typed, after so many turns, and the one that is seen large. */
interface Shown {
    typed: string;
    turn: number;
    houses: readonly House[];
    large: House;
}

/** The house with the coat of arms number `nth` of a name. Without a `title` it is called by its charge. */
function houseOf(name: string, nth: number, title?: string): House {
    const arms = armsOf(name, nth);
    const short = [...name].slice(0, LONGEST).join("").trim();
    return {
        theme: themeOf(arms, short),
        title: title ?? say(nameOf(arms)),
        called: say("House of {name}", { name: short }),
        banner: bannerOf(arms),
    };
}

/**
 * The houses for what somebody `typed`, other ones at each `turn`. As long as that is nothing, each house has a name of
 * its own.
 */
function housesFor(typed: string, turn = 0): Shown {
    const name = typed.trim();
    const houses = name
        ? Array.from({ length: MANY }, (_, nth) => houseOf(name, turn * MANY + nth))
        : say("Olive Milo Zoe Otto Lily Theo")
              .split(" ")
              .map((one) => houseOf(one, turn, one));
    return { typed, turn, houses, large: houses[0] };
}

/** Coats of arms for a name. A press on one has the window of that house. */
export function arms({ work }: Studio): Side {
    /** What the page showed for each look that the window had from here. So "Undo" brings that back too. */
    const known = new WeakMap<Theme, Shown>();
    let shown = housesFor("");

    async function wear(house: House): Promise<void> {
        await work.change(house.called, () => ({ ...house.theme, name: house.called }));
        shown = { ...shown, large: house };
        known.set(work.theme, shown);
    }

    return {
        async opens() {
            shown = known.get(work.theme) ?? shown;
        },
        blocks() {
            const { typed, turn, houses, large } = shown;
            const { isDark } = work;
            return [
                ui.input(say("A name"), typed, {
                    placeholder: say("Yours, or that of your team"),
                    change: (typed) => void (shown = housesFor(typed)),
                }),
                ui.picture(new TextEncoder().encode(large.banner), large.called, { id: "arms" }),
                ui.button(say("Six others"), () => void (shown = housesFor(typed, turn + 1)), { icon: "refresh-cw" }),
                windows(
                    work,
                    "houses",
                    houses.map((house) => ({ ...house, isDark })),
                    wear,
                ),
            ];
        },
    };
}
