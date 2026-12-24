// A drawing that the studio has made: its sliders, and others of the same kind.

import { looks, type Seen as Picture, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { say } from "../words.ts";
import { calm } from "./background/calm.ts";
import type { Easel, Made } from "./background/made.ts";
import { bare } from "./background/small.ts";
import type { Side, Studio } from "./studio.ts";

/** How many others there are at once. */
const MANY = 6;

/** The page of the drawing that was made as `first` says, and that is on. */
export function drawn({ work, given }: Studio, easel: Easel, first: Made): Side {
    const seeds = Array.from({ length: MANY }, newSeed);
    let made = first;
    let others: readonly { readonly seed: number; readonly picture: Picture }[] = [];

    /** Has the others be drawn as the sliders say now. */
    async function drawOthers(): Promise<void> {
        const { theme, isDark } = work;
        others = seeds.map((seed) => {
            const look = bare(easel.put(theme, { ...made, seed }), made.use);
            return { seed, picture: looks.picture(look, { isDark, shows: "cover" }) };
        });
        await easel.learns(work, made.use);
    }
    const drawCalmly = calm(given, drawOthers);

    async function put(next: Made, joins?: string): Promise<void> {
        made = next;
        await work.change(say(made.maker.label), (theme) => easel.put(theme, made), { joins });
    }

    async function another(seed: number): Promise<void> {
        await put({ ...made, seed });
        await easel.learns(work, made.use);
    }

    async function tune(id: string, value: number): Promise<void> {
        await put({ ...made, values: { ...made.values, [id]: value } }, `drawing ${made.maker.id}`);
        await drawCalmly();
    }

    return {
        async opens() {
            // After "Undo" there can be a drawing of another maker, and the page is called after this one.
            const on = easel.in(work.theme, made.use, work.isDark);
            if (on?.maker === made.maker) made = on;
            await drawCalmly();
        },
        blocks: () => [
            ui.button(say("Another one"), () => another(newSeed()), { icon: "dices", main: true }),
            made.maker.sliders.map(({ id, label, least, most, step }) =>
                ui.slider(say(label), made.values[id], {
                    id,
                    min: least,
                    max: most,
                    step,
                    change: (value) => tune(id, value),
                }),
            ),
            made.use !== "head" && looks.rows([`${made.use}-strength`]),
            ui.tiles(others, {
                id: "others",
                size: "medium",
                pick: "one",
                picked: others.filter(({ seed }) => seed === made.seed),
                picture: ({ picture }) => picture,
                change: ([other]) => other && another(other.seed),
            }),
        ],
    };
}
