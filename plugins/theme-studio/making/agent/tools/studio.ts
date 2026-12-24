// The tools that have the Studio itself make something: whole looks to begin with, a scene or a pattern, an effect over
// everything, and the other side of a look.

import { newSeed } from "../../chance.ts";
import { mended } from "../../check.ts";
import { dressed, type Maker, MAKERS, type Use, usual } from "../../drawn/index.ts";
import { applied, EFFECTS } from "../../effects.ts";
import { otherSide } from "../../modes.ts";
import type { Theme } from "../../theme.ts";
import type { Bench } from "../bench.ts";
import type { Answer, Tool } from "../desk.ts";
import { GROUNDS } from "../names.ts";
import { SIDES, type SideName, together, troubles } from "../said.ts";
import { flag, list, number, oneOf, STEP, takes, text } from "./schema.ts";

/** How many looks there are to choose from. */
const MANY = 4;

/** Seeds that are thought up here are less than this: an agent has to write them again. */
const SHORT = 10_000;

interface Beginning {
    readonly words?: string;
    readonly colors?: string[];
    readonly side?: SideName;
    readonly take?: number;
    readonly step?: string;
}

export function beginning(bench: Bench): Tool {
    let ideas: readonly Theme[] = [];
    return {
        name: "begin_with",
        about:
            "Has Glint itself think up four whole looks to begin with, for a few words or for colors, and gives a " +
            "picture of them with their numbers. Nothing changes until you call it again with `take`, the number of " +
            "the one to put on. They are plain and safe: good colors and shapes that go together, no drawings. Use " +
            "it for a quick start, or for a person who wants something simple, and then make it special. You don't " +
            "need it when you have an idea of your own, which is better.",
        takes: takes({
            words: text('What the looks are to be like, in a few words: "quiet harbor in the morning".', {
                maxLength: 200,
            }),
            colors: list('Colors that they are to have, such as "#1b2430".', { type: "string" }, 1, 6),
            side: oneOf("The side that they are thought up for. Without it, the one that the person sees.", SIDES),
            take: number(
                "Puts on the look with this number from your last call. Then nothing else is needed but `step`.",
                1,
                4,
            ),
            step: STEP,
        }),
        async does({ words, colors, side = bench.side, take, step }: Beginning): Promise<Answer> {
            if (take !== undefined) return await puts(ideas[take - 1], step);
            const isDark = side === "dark";
            ideas = (await bench.desk.ideas({ count: MANY, seed: newSeed(), isDark, words, colors })).slice(0, MANY);
            if (ideas.length === 0)
                return { text: "Glint has no idea for that. Say it with other words, or begin yourself." };
            const names = ideas.map(({ name }, at) => `${at + 1} “${name}”`).join(", ");
            const text =
                `Four looks for the ${side}: ${names}. Nothing is changed yet: call this again with \`take\` to put ` +
                "one on, or go on with an idea of your own.";
            return await bench.compares(text, ideas, isDark);
        },
    };

    async function puts(idea: Theme | undefined, step?: string): Promise<Answer> {
        if (!idea) return { text: "There is no look with that number. Call this with `words` or `colors` first." };
        const { backdrop } = bench.desk.work.theme;
        const isDark = idea.mode === undefined ? undefined : idea.mode === "dark";
        // It gets a name and a line of its own at the end.
        const look = { ...idea, name: "", about: undefined, tags: undefined, backdrop: idea.backdrop ?? backdrop };
        await bench.change(step || idea.name, () => look, isDark);
        const { theme, sides } = bench.desk.work;
        const next =
            `“${idea.name}” is on. It is a beginning: give it an idea of its own, a head and folders. If it has ` +
            "colors for one side only, `make_other_side` makes the other.";
        return await bench.shows(together(next, troubles(theme, sides)), [{ side: bench.side, view: "window" }]);
    }
}

/** What the Studio says of something, as a part of another sentence. */
const inside = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** What a maker's sliders are, and how far each goes. */
const slidersOf = (maker: Maker, values: Readonly<Record<string, number>>): string =>
    maker.sliders
        .map(({ id, label, least, most }) => `${id} ${least}-${most} (${label}, now ${values[id]})`)
        .join(", ");

interface Making {
    readonly maker: string;
    readonly what?: Use;
    readonly seed?: number;
    readonly sliders?: Record<string, number>;
    readonly side?: SideName;
    readonly step: string;
}

export const making = (bench: Bench): Tool => ({
    name: "make_drawing",
    about:
        "Has one of the Studio's makers draw a scene behind the window, a pattern all over it or a picture for the " +
        "header, in the theme's own colors, so that it goes with both sides and with any change of colors. It is " +
        "quick and always neat: good for a ground on which your own drawings stand. The answer says its `seed` and " +
        "its sliders: call it again with the same seed and other sliders to change it, or with another seed for " +
        "another drawing of the same kind.",
    takes: takes(
        {
            maker: oneOf(
                `What it draws: ${MAKERS.map(({ id, detail, uses }) => {
                    const not = GROUNDS.filter((use) => !uses.includes(use));
                    return `${id} (${inside(detail)}${not.length > 0 ? `; no ${not.join(" or ")}` : ""})`;
                }).join(", ")}.`,
                MAKERS.map(({ id }) => id),
            ),
            what: oneOf("What it is for. Without it, a scene.", GROUNDS),
            seed: number("Which one of all that there are. Without it, by chance.", 0, 2 ** 32 - 1),
            sliders: {
                type: "object",
                description: "How much there is of something, as the answer names them. What isn't here is as usual.",
                additionalProperties: { type: "number" },
            },
            side: oneOf("Only for this side. Without it, for both.", SIDES),
            step: STEP,
        },
        "maker",
        "step",
    ),
    async does({
        maker: id,
        what: use = "scene",
        seed = newSeed() % SHORT,
        sliders = {},
        side,
        step,
    }: Making): Promise<Answer> {
        const maker = MAKERS.find((one) => one.id === id);
        if (!maker?.uses.includes(use)) {
            const all = MAKERS.filter(({ uses }) => uses.includes(use)).map(({ id }) => id);
            return { text: `“${id}” draws no ${use}. These do: ${all.join(", ")}.` };
        }
        const values = { ...usual(maker), ...sliders };
        const svg = maker.draw({ use, seed, values });
        await bench.change(step, (theme) => dressed(theme, use, svg, side));
        const text =
            `The ${use} is drawn, with seed ${seed}. Its sliders: ${slidersOf(maker, values)}. ` +
            `How plain it is: ${use === "head" ? "always all of it" : `\`${use}Strength\` in \`change_theme\``}.`;
        return await bench.shows(text, [{ side: side ?? bench.side, view: "window" }]);
    },
});

export const adding = (bench: Bench): Tool => ({
    name: "add_effect",
    about:
        "Lays an effect over the whole theme, as a filter does over a photo: it changes the colors of both sides " +
        "and sometimes fonts, corners and what is behind the window. Good to pull a look together at the end, or to " +
        "turn it in another direction at once. From `fireflies` on they leave the colors as they are: they have " +
        "something live on the window, with stickers that move by themselves. Look at both sides afterwards, and take " +
        "it back with `undo` if it isn't better.",
    takes: takes(
        {
            effect: oneOf(
                `${EFFECTS.map(({ id, detail }) => `${id}: ${inside(detail)}`).join("; ")}.`,
                EFFECTS.map(({ id }) => id),
            ),
            strength: number("How much of it. Without it, 60.", 5, 100),
            step: STEP,
        },
        "effect",
        "step",
    ),
    async does({ effect, strength = 60, step }: { effect: string; strength?: number; step: string }): Promise<Answer> {
        const { desk } = bench;
        const made = await applied(desk.work.theme, [{ id: effect, strength }], (theme) => desk.sidesOf(theme));
        const isOther = await bench.change(step, () => made);
        const text = isOther ? `The effect is on, ${strength} of 100.` : "That changes nothing here.";
        return await bench.shows(together(text, troubles(desk.work.theme, desk.work.sides)), [
            { side: bench.side, view: "window" },
        ]);
    },
});

export const mirroring = (bench: Bench): Tool => ({
    name: "make_other_side",
    about:
        "Makes the colors of the light side from those of the dark one, or the other way round, so that all can be " +
        "read and the idea stays the same. A quick start for the second side: look at it afterwards, and give it a " +
        "character of its own with `change_theme`. The colors that the side had are gone (`undo` brings them back).",
    takes: takes(
        {
            from: oneOf("The side that is good already.", SIDES),
            step: STEP,
            show: flag("Whether the person sees the new side from now on. Without it, not."),
        },
        "from",
        "step",
    ),
    async does({ from, step, show }: { from: SideName; step: string; show?: boolean }): Promise<Answer> {
        const { desk } = bench;
        const isDark = from === "dark";
        const made = otherSide(desk.work.theme, isDark, desk.work.sides[from]);
        const seen = await desk.sidesOf(made);
        const read = mended(made, !isDark, isDark ? seen.light : seen.dark);
        await bench.change(step, () => read, show ? !isDark : undefined);
        const [side] = SIDES.filter((one) => one !== from);
        const text = together(
            `The ${side} side is made from the ${from} one.`,
            troubles(desk.work.theme, desk.work.sides),
        );
        return await bench.shows(text, [{ side, view: "window" }]);
    },
});
