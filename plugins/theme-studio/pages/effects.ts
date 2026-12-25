// The tab "Effects": filters for the whole window, as a photo has them. Each is seen first as a small window of the
// look with that effect on it, and those that are on have a slider each.

import { type Content, looks, type Sign, ui } from "glint";
import { applied, type Effect, EFFECTS, GROUPS } from "../making/effects.ts";
import type { Theme } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Side, Studio } from "./studio.ts";
import { type Sides, sidesOf } from "./work.ts";

/** An effect that is on, and how much of it there is. */
interface On {
    readonly effect: Effect;
    readonly strength: number;
}

/** What a look is made of: one without effects, and those that are on it, in the order in which they were put on. */
interface Layers {
    readonly base: Theme;
    readonly sides: Sides;
    readonly on: readonly On[];
    /** The base with each effect alone, for those that were in sight. */
    readonly alone: Map<Effect, Theme>;
}

/** How much of an effect there is once it is put on. */
const FULL = 100;

/** The signs of the groups. With them all have room in one line. */
const ICONS: Readonly<Record<Effect["group"], Sign>> = {
    light: "sun",
    mood: "heart",
    print: "newspaper",
    screen: "monitor",
    time: "calendar",
    life: "bird",
};

export function effects({ work }: Studio): Side {
    let group = GROUPS[0].id;
    /** What each look is made of that the window had here. So "Undo" brings back the sliders too. */
    const known = new WeakMap<Theme, Layers>();

    /** The look that there is as a new one, with no effects on it. */
    function keep(): Layers {
        const layers = { base: work.theme, sides: work.sides, on: [], alone: new Map() };
        known.set(work.theme, layers);
        return layers;
    }

    const layers = () => known.get(work.theme) ?? keep();

    async function put(on: readonly On[], label: string, joins?: string): Promise<void> {
        const { base, sides, alone } = layers();
        const each = on.map(({ effect, strength }) => ({ id: effect.id, strength }));
        const theme = await applied(base, each, (theme) => (theme === base ? sides : sidesOf(theme)));
        // A look that was saved with its effects goes on as that theme. Without any it is again what it was before them.
        const words = ({ name, author, about, tags }: Theme) => (on.length > 0 ? { name, author, about, tags } : {});
        await work.change(label, (now) => ({ ...theme, ...words(now) }), { joins });
        known.set(work.theme, { base, sides, on, alone });
    }

    const tune = (effect: Effect, strength: number) =>
        put(
            layers().on.map((one) => (one.effect === effect ? { effect, strength } : one)),
            say(effect.label),
            `effect ${effect.id}`,
        );

    const takeOff = (gone: readonly Effect[]) =>
        put(
            layers().on.filter(({ effect }) => !gone.includes(effect)),
            say("{effect} taken off", { effect: say(gone[0].label) }),
        );

    const isOn = (effect: Effect) => layers().on.some((one) => one.effect === effect);

    /** Puts on those of `shown` that are `picked`, and takes off the others. */
    async function choose(shown: readonly Effect[], picked: readonly Effect[]): Promise<void> {
        const gone = shown.filter((effect) => isOn(effect) && !picked.includes(effect));
        if (gone.length > 0) await takeOff(gone);
        const more = picked.filter((effect) => !isOn(effect)).map((effect) => ({ effect, strength: FULL }));
        if (more.length > 0) await put([...layers().on, ...more], say(more[0].effect.label));
    }

    /** The look that is seen on the small window of `effect`. */
    function alone(effect: Effect): Theme {
        const { base, sides, alone } = layers();
        const made = alone.get(effect) ?? effect.make(base, FULL, sides);
        alone.set(effect, made);
        return made;
    }

    /** What stands above the small windows: as high with no effect as with one, so that they stay in place. */
    function controls(on: readonly On[]): Content {
        const hint = on.length < 2 ? say("Several effects go together") : undefined;
        if (on.length === 0) {
            return [
                ui.slider(say("Strength"), 0, { unit: "%", off: true, hint }),
                ui.button(say("No effects"), () => {}, { off: true }),
            ];
        }
        const sliders = on.map(({ effect, strength }) =>
            ui.slider(say(effect.label), strength, {
                id: effect.id,
                unit: "%",
                hint,
                change: (strength) => tune(effect, strength),
            }),
        );
        return [
            sliders,
            on.map(({ effect }) => ui.button(say(effect.label), () => takeOff([effect]), { icon: "x" })),
            on.length > 1 &&
                ui.button(say("Take all off"), () => put([], say("No effects")), { icon: "eraser", small: true }),
            ui.button(say("Keep it like this"), () => void keep(), { icon: "check", small: true }),
        ];
    }

    return {
        async shows(id) {
            const effect = EFFECTS.find((one) => one.id === id);
            if (!effect) return;
            group = effect.group;
            await choose([effect], [effect]);
        },
        blocks() {
            const { isDark } = work;
            const shown = EFFECTS.filter((effect) => effect.group === group);
            const { on } = layers();
            return [
                controls(on),
                ui.tabs(
                    group,
                    GROUPS.map(({ id, label }) => ({ value: id, label: say(label), icon: ICONS[id] })),
                    (value) => void (group = value),
                ),
                ui.tiles(shown, {
                    id: "effects",
                    size: "medium",
                    pick: "many",
                    picked: shown.filter(isOn),
                    picture: (effect) => looks.picture(alone(effect), { isDark }),
                    title: ({ label }) => say(label),
                    change: (picked) => choose(shown, picked),
                }),
                on.length > 0 && ui.text(say(on[on.length - 1].effect.detail)),
            ];
        },
    };
}
