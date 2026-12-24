// The tab "Background": drawings that the studio makes for behind the window, for the files' sheet and for the head, and
// the light behind all that.

import { type Content, looks, type Seen as Picture, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { MAKERS, type Use, usual } from "../making/drawn/index.ts";
import { say } from "../words.ts";
import { calm } from "./background/calm.ts";
import { LIGHTS } from "./background/light.ts";
import { Easel, type Made } from "./background/made.ts";
import { bare } from "./background/small.ts";
import { drawn } from "./drawn.ts";
import type { Side, Studio } from "./studio.ts";
import { ways } from "./ways.ts";

/** How many kinds of drawings are seen before the person asks for all of them. */
const FEW = 6;

/** What Glint itself has for each of what a drawing can be for. */
const OWN: Readonly<Record<Use, () => Content>> = {
    scene: () => looks.section("scene"),
    pattern: () => looks.section("pattern"),
    head: () => looks.rows(["head-cover", "head-size"]),
};

/** A drawing as it is seen in the look that is on. */
interface Hung {
    readonly made: Made;
    readonly picture: Picture;
}

export function background(studio: Studio): Side {
    const { work, given } = studio;
    const easel = new Easel();
    const lights = ways(studio, LIGHTS);
    let open: Use | "light" = "scene";
    let seed = newSeed();
    let hasAll = false;
    let wall: readonly Hung[] = [];

    const sliders = (made: Made) => studio.over(say(made.maker.label), drawn(studio, easel, made));

    /** How often one of the wall was put on. The wall is another one then: Glint would show it as it was left, with the tick. */
    let times = 0;

    async function put(made: Made): Promise<void> {
        times += 1;
        await work.change(say(made.maker.label), (theme) => easel.put(theme, made));
        await sliders(made);
    }

    /** A drawing of each kind that there is for `use`. Of the kind that is on it is that very drawing. */
    function drawnFor(use: Use): readonly Hung[] {
        const { theme, isDark } = work;
        const on = easel.in(theme, use, isDark);
        const makers = MAKERS.filter(({ uses }) => uses.includes(use)).slice(0, hasAll ? undefined : FEW);
        return makers.map((maker) => {
            const made = on?.maker === maker ? on : { maker, use, seed, values: usual(maker) };
            return { made, picture: looks.picture(bare(easel.put(theme, made), use), { isDark, shows: "cover" }) };
        });
    }

    /** Has all that is seen here be of the look that is on now. */
    async function hang(): Promise<void> {
        if (open === "light") await lights.opens();
        else wall = drawnFor(open);
    }

    function drawings(use: Use): Content {
        const on = easel.in(work.theme, use, work.isDark);
        return [
            on && ui.button(say("Adjust the drawing"), () => sliders(on), { icon: "sliders-horizontal" }),
            ui.tiles(wall, {
                id: `makers-${use} ${times}`,
                size: "medium",
                pick: "one",
                picked: wall.filter(({ made }) => made.maker === on?.maker),
                picture: ({ picture }) => picture,
                title: ({ made }) => say(made.maker.label),
                change: ([one]) => one && put(one.made),
                open: ({ made }) => (made.maker === on?.maker ? sliders(on) : put(made)),
            }),
            ui.button(hasAll ? say("Show fewer") : say("Show all"), () => ((hasAll = !hasAll), hang()), {
                icon: hasAll ? "chevron-up" : "chevron-down",
            }),
            ui.button(say("Draw them again"), () => ((seed = newSeed()), hang()), { icon: "dices" }),
            OWN[use](),
        ];
    }

    return {
        opens: calm(given, hang),
        async shows(id) {
            const maker = MAKERS.find((one) => one.id === id);
            if (!maker) return;
            open = maker.uses[0];
            await put({ maker, use: open, seed, values: usual(maker) });
        },
        blocks: () => [
            ui.tabs(
                open,
                [
                    { value: "scene", label: say("Window") },
                    { value: "pattern", label: say("Pattern") },
                    { value: "head", label: say("Header") },
                    { value: "light", label: say("Light") },
                ],
                (value) => ((open = value), hang()),
            ),
            open === "light" ? [lights.blocks(), looks.section("glow"), looks.section("weather")] : drawings(open),
        ],
    };
}
