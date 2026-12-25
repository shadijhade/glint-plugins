// The tab "Garden": looks are bred. The window has the look of one of the children, that one gets children of its own,
// and each generation stays there to go back to.

import { ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { children } from "../making/garden.ts";
import { type Part, PARTS, paletteOf, type Theme } from "../making/theme.ts";
import { say } from "../words.ts";
import { alone } from "./alone.ts";
import { type Look, mixing, second, windowOf } from "./mixing.ts";
import { named } from "./names.ts";
import { nameOfPart } from "./parts.ts";
import type { Side, Studio } from "./studio.ts";

/** How many children there are at once, and how many parents have room in one line. */
const MANY = 6;
const IN_LINE = 5;

/** How long the slider rests before there are children for where it is. */
const RESTS = 300;

/** One look or two, and their children. */
interface Nest {
    readonly parents: readonly Look[];
    /** Another one gives other children. */
    readonly seed: number;
    readonly children: readonly Theme[];
}

/** All nests from the first on. */
interface Line {
    readonly nests: readonly Nest[];
    /** The number of the one that is seen. */
    readonly at: number;
    /** The parent or the child that the window looks like. */
    readonly on: Theme;
}

export function garden(studio: Studio): Side {
    const { work, given } = studio;
    let wild = 60;
    let locked: readonly Part[] = [];
    let line: Line = { nests: [], at: -1, on: work.theme };
    /** What there was in the garden for each look that the window had here. So "Undo" brings back the children too. */
    const known = new WeakMap<Theme, Line>();
    let rests: ReturnType<typeof setTimeout> | undefined;

    const nest = () => line.nests[line.at];
    /** Whether the window has a parent of the nest that is seen, and so none of its children. */
    const isParentOn = () => nest()?.parents.some(({ theme }) => theme === line.on) ?? false;
    const here = (): Look => ({ theme: line.on, sides: work.sides });

    function show(now: Line): void {
        line = now;
        known.set(work.theme, line);
    }

    async function bred(parents: readonly Look[], seed = newSeed()): Promise<Nest> {
        const seen = (theme: Theme, isDark: boolean) => {
            const { sides } = parents.find((parent) => parent.theme === theme) ?? parents[0];
            return isDark ? sides.dark : sides.light;
        };
        const themes = parents.map(({ theme }) => theme);
        const made = children(themes, { count: MANY, seed, wild, locked, seen });
        return { parents, seed, children: await named(made, work.isDark, seed) };
    }

    /** The children of `parents` are the next generation, or replace this one while the window has its parent. */
    async function breed(parents: readonly Look[]): Promise<void> {
        const before = line.nests.slice(0, isParentOn() ? line.at : line.at + 1);
        const nest = await bred(parents);
        show({ nests: [...before, nest], at: before.length, on: parents[0].theme });
    }

    /** Breeds the nest that is seen anew. Its own `seed` gives the same children, but as wild as they are to be now. */
    async function again(seed?: number): Promise<void> {
        const { at } = line;
        const other = await bred(nest().parents, seed);
        show({ ...line, nests: line.nests.with(at, other) });
    }

    function tame(value: number): void {
        wild = value;
        clearTimeout(rests);
        rests = setTimeout(async () => {
            await again(nest().seed);
            given.show();
        }, RESTS);
    }

    async function wear(theme: Theme, at: number, generation: number): Promise<void> {
        // A look that has colors for one side only is seen on that one, also after a child that is for the other.
        const [isDark, ...other] = [false, true].filter((isDark) => Object.keys(paletteOf(theme, isDark)).length > 0);
        const how = other.length > 0 ? {} : { isDark };
        if (theme !== line.on) await work.change(say("Generation {n}", { n: generation }), () => theme, how);
        show({ ...line, at, on: theme });
    }

    /** What there is to cross the look with that is on, or to mix it with. */
    const near = () => {
        const parents = line.nests.flatMap(({ parents }) => parents.map(({ theme }) => theme));
        const all = new Set([...nest().children, ...parents.toReversed()]);
        all.delete(line.on);
        return [...all];
    };

    const cross = () =>
        studio.over(
            say("A second parent"),
            second(work, near(), async (other) => {
                await breed([here(), other]);
                await studio.go("garden");
            }),
        );

    const mix = () => studio.over(say("Mix with another look"), mixing(studio, near()));

    /** The parents of all nests, as many as there is room for around the one that is seen. */
    function parentsInLine(): { theme: Theme; at: number }[] {
        const all = line.nests.flatMap(({ parents }, at) => parents.map(({ theme }) => ({ theme, at })));
        const here = all.findLastIndex(({ at }) => at === line.at);
        const first = Math.max(0, Math.min(here - 2, all.length - IN_LINE));
        return all.slice(first, first + IN_LINE);
    }

    /** What a right click offers. The look that it makes belongs to nobody here, and can have children of its own. */
    const parts = <Of>(lookOf: (one: Of) => Theme) => alone(work, lookOf, () => show({ ...line, on: work.theme }));

    return {
        async opens() {
            const before = known.get(work.theme);
            if (before) line = before;
            else await breed([{ theme: work.theme, sides: work.sides }]);
        },
        blocks() {
            const parents = parentsInLine();
            const next = () => (isParentOn() ? again() : breed([here()]));
            return [
                ui.tiles(parents, {
                    id: "parents",
                    size: "small",
                    pick: "one",
                    picked: parents.filter(({ theme, at }) => at === line.at && theme === line.on),
                    picture: ({ theme }) => windowOf(theme, work),
                    title: ({ at }) => say("Generation {n}", { n: at + 1 }),
                    change: ([one]) => one && wear(one.theme, one.at, one.at + 1),
                    menu: parts(({ theme }) => theme),
                }),
                isParentOn()
                    ? ui.button(say("Other children"), next, { icon: "dices", main: true })
                    : ui.button(say("Breed this one"), next, { icon: "sprout", main: true }),
                ui.button(say("A second parent"), cross),
                ui.button(say("Mix with another look"), mix, { icon: "blend", small: true }),
                ui.tiles(nest().children, {
                    id: "children",
                    size: "medium",
                    pick: "one",
                    picked: [line.on],
                    picture: (theme) => windowOf(theme, work),
                    title: ({ name }) => name,
                    change: ([child]) => (child ? wear(child, line.at, line.at + 2) : next()),
                    menu: parts((theme) => theme),
                }),
                ui.slider(say("How wild they are"), wild, { unit: "%", change: tame }),
                ui.table([{ title: say("What stays as it is"), value: nameOfPart }], PARTS, {
                    id: "locked",
                    pick: "many",
                    picked: locked,
                    change(picked) {
                        locked = picked;
                        return again(nest().seed);
                    },
                }),
            ];
        },
    };
}
