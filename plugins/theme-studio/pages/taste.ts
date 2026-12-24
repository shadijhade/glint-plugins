// "This or that?": two looks stand side by side, and the person takes the one that they like better. After a few of these
// the studio knows their taste, also the next time, and makes looks for it.

import { type Content, format, looks, store, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import {
    answered,
    bestOf,
    refused,
    type Taste,
    tagsOf,
    type Traits,
    traitsOf,
    twoOf,
    UNKNOWN,
    usualOf,
} from "../making/taste.ts";
import { TAGS } from "../making/fits.ts";
import { say } from "../words.ts";
import { type Choice, windows } from "./of-theme.ts";
import type { Side, Studio } from "./studio.ts";
import { seenOf } from "./work.ts";

/** How many times somebody chooses, and after how many of these there can be looks for them already. */
const ROUNDS = 8;
const ENOUGH = 3;

/** How many answers there have to be before the taste is said in words. */
const SAYS = 2;

/** How many looks are thought up for a question, and how many are shown in the end. */
const MANY = 24;
const BEST = 6;

/** The key under which the taste is kept. */
const KEPT = "taste";

/** A look with what it is like. */
interface Look extends Choice {
    readonly traits: Traits;
}

export async function taste(studio: Studio): Promise<Side> {
    const { work } = studio;
    let taste = (await store.get<Taste>(KEPT)) ?? UNKNOWN;
    let round = 0;
    let isAsking = taste.answers === 0;
    /** The looks that weren't asked about, those that were taken, the two to choose from, and the best ones in the end. */
    let [others, liked, two, best]: Look[][] = [[], [], [], []];

    async function thinkUp(words = ""): Promise<Look[]> {
        const themes = await looks.ideas({ count: MANY, seed: newSeed(), words: words || undefined });
        // One of them is called just what it was asked for.
        const named = themes.filter(({ name }) => name.toLowerCase() !== words);
        const made = named.map(async (theme, nth) => {
            const isDark = theme.mode ? theme.mode === "dark" : nth % 2 === 1;
            const traits = traitsOf(theme, isDark, await seenOf(theme, isDark));
            return { theme, isDark, title: theme.name, traits };
        });
        return Promise.all(made);
    }

    const traitsIn = (all: readonly Look[]) => all.map(({ traits }) => traits);

    async function ask(): Promise<void> {
        const all = [...others, ...(await thinkUp())];
        two = twoOf(taste, traitsIn(all)).map((at) => all[at]);
        others = all.filter((look) => !two.includes(look));
    }

    /** Finds the looks that are most to the taste, among all that there were and new ones that are asked for by it. */
    async function findBest(): Promise<void> {
        const [some, more] = await Promise.all([thinkUp(), thinkUp(tagsOf(taste, TAGS).join(" "))]);
        const all = [...others, ...liked, ...some, ...more];
        best = bestOf(taste, traitsIn(all), BEST).map((at) => all[at]);
        others = all.filter((look) => !best.includes(look));
    }

    const wear = ({ title, theme, isDark }: Look) => work.change(title, () => theme, { isDark });

    async function finish(): Promise<void> {
        await findBest();
        isAsking = false;
        await wear(best[0]);
    }

    async function goOn(now: Taste): Promise<void> {
        taste = now;
        round += 1;
        await store.set(KEPT, taste);
        await (round < ROUNDS ? ask() : finish());
    }

    async function take(look: Look): Promise<void> {
        const other = two.find((one) => one !== look) ?? look;
        liked = [...liked, look];
        if (round + 1 < ROUNDS) await wear(look);
        await goOn(answered(taste, look.traits, other.traits));
    }

    const neither = () => goOn(refused(taste, traitsIn(two), usualOf(traitsIn([...others, ...two]))));

    async function choose(): Promise<void> {
        [round, isAsking] = [0, true];
        await ask();
    }

    async function forget(): Promise<void> {
        [taste, others, liked] = [UNKNOWN, [], []];
        await store.set(KEPT, null);
        await choose();
    }

    function known(): Content {
        const words = taste.answers < SAYS ? [] : tagsOf(taste, TAGS).map((tag) => say(tag));
        return words.length > 0 && ui.text(say("Your taste: {words}", { words: format.list(words) }));
    }

    const asking = (): Content => [
        ui.text(say("Take the one that you like better")),
        windows(work, "two", two, take, "large"),
        ui.button(say("Neither of them"), neither, { icon: "x" }),
        round >= ENOUGH && ui.button(say("That's enough"), finish, { icon: "check" }),
        ui.text(say("{n} of {count}", { n: round + 1, count: ROUNDS })),
        known(),
    ];

    const found = (): Content => [
        known(),
        ui.button(say("Six others"), findBest, { icon: "refresh-cw", main: true }),
        ui.button(say("Go on choosing"), choose, { icon: "scale" }),
        ui.button(say("Forget my taste"), forget, { icon: "eraser", small: true }),
        windows(work, "best", best),
    ];

    return {
        async opens() {
            if (isAsking && two.length === 0) await ask();
            if (!isAsking && best.length === 0) await findBest();
        },
        blocks: () => (isAsking ? asking() : found()),
    };
}
