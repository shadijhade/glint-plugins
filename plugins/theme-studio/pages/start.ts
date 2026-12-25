// Where somebody begins who doesn't know yet what they want: whole looks by chance or by a word, and the ways to begin with
// something of one's own.

import { looks, type Sign, type Theme, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { famousIn, inFamous } from "../making/famous.ts";
import { children } from "../making/garden.ts";
import { differs, type Part, PARTS } from "../making/theme.ts";
import { say } from "../words.ts";
import { takes } from "./alone.ts";
import { BEGINNINGS } from "./beginnings.ts";
import { named } from "./names.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";
import { sidesOf } from "./work.ts";

/** How many ideas there are at once. */
const MANY = 6;

/** How many looks are thought up for a part of one: some have nothing else there than the look that is on. */
const TRIES = 4;

/** What else a press can have by chance, where the rest stays. */
const SOME: readonly { icon: Sign; parts: readonly Part[]; label(): string }[] = [
    { icon: "palette", parts: ["colors"], label: () => say("Other colors") },
    { icon: "app-window", parts: PARTS.filter((part) => part !== "colors"), label: () => say("All but the colors") },
    { icon: "mountain-snow", parts: ["background"], label: () => say("Another background") },
    { icon: "shapes", parts: ["shapes", "text"], label: () => say("Other shapes and letters") },
    { icon: "folder-open", parts: ["files"], label: () => say("Other folders and files") },
    { icon: "panel-top", parts: ["bars"], label: () => say("Other header and bars") },
];

export function start(studio: Studio): Side {
    const { work } = studio;
    let words = "";
    let seed = newSeed();
    let ideas: Choice[] = [];

    const choiceOf = (theme: Theme): Choice => ({
        theme,
        isDark: theme.mode ? theme.mode === "dark" : work.isDark,
        title: theme.name,
    });

    /**
     * Looks for the words that were typed. If those name a palette that people know, they are in its colors, for both sides:
     * one that was meant for the night is still seen in the dark.
     */
    async function thinkUp(count: number, seed: number, isDark?: boolean): Promise<Choice[]> {
        const ideas = await looks.ideas({ count, seed, isDark, words: words.trim() || undefined });
        const colors = famousIn(words);
        return ideas.map((idea) => ({ ...choiceOf(idea), theme: colors ? inFamous(idea, colors) : idea }));
    }

    async function think(): Promise<void> {
        ideas = await thinkUp(MANY, seed);
    }

    async function others(): Promise<void> {
        seed = newSeed();
        await think();
    }

    async function alike(): Promise<void> {
        const seen = (_: Theme, isDark: boolean) => (isDark ? work.sides.dark : work.sides.light);
        const made = children([work.theme], { count: MANY, seed: newSeed(), wild: 30, locked: [], seen });
        ideas = (await named(made, work.isDark, seed)).map(choiceOf);
    }

    async function surprise(): Promise<void> {
        const [{ title, theme }] = await thinkUp(1, newSeed(), work.isDark);
        await work.change(title, () => theme);
    }

    async function change(parts: readonly Part[], label: string): Promise<void> {
        const thought = await looks.ideas({ count: TRIES, seed: newSeed(), isDark: work.isDark });
        const isOther = (idea: Theme) => differs(work.theme, idea).some((part) => parts.includes(part));
        await takes(work, thought.find(isOther) ?? thought[0], parts, label);
    }

    const ways = BEGINNINGS.map(({ icon, label, opens }) => ui.button(label(), () => opens(studio), { icon }));

    return {
        async opens() {
            if (ideas.length === 0) await think();
        },
        blocks: () => [
            ui.button(say("Surprise me"), surprise, { icon: "dices", main: true }),
            SOME.map(({ icon, parts, label }) =>
                ui.button(label(), () => change(parts, label()), { icon, small: true }),
            ),
            ui.input(say("A word or a mood"), words, {
                placeholder: say("Rainy night, candy, old maps…"),
                change: async (typed) => {
                    words = typed;
                    await think();
                },
            }),
            windows(work, "ideas", ideas),
            ui.text(say("Right-click a look to take only its colors, or another part of it")),
            ui.button(say("Six others"), others, { icon: "refresh-cw" }),
            ui.button(say("More like this"), alike, { icon: "copy" }),
            ui.text(`### ${say("Or begin with")}`),
            ui.columns(ways),
        ],
    };
}
