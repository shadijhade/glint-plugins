// "Mixing": two looks and what lies between them. The colors go as far from the one to the other as the slider says,
// and each other part comes from either of them. Where a second look is chosen, here and in the garden, is in this
// file too.

import { type Drawn, looks, type Sign, type Theme, ui } from "glint";
import { newSeed } from "../making/chance.ts";
import { blended, joined } from "../making/mix.ts";
import { differs, type Part } from "../making/theme.ts";
import { say } from "../words.ts";
import { nameOfPart } from "./parts.ts";
import type { Side, Studio } from "./studio.ts";
import { type Sides, sidesOf, type Work } from "./work.ts";

/** A look with all colors that are seen of it. */
export interface Look {
    readonly theme: Theme;
    readonly sides: Sides;
}

/** `theme` as a small window, in the light or in the dark if it is only for that. */
export const windowOf = (theme: Theme, { isDark }: Work): Drawn =>
    looks.picture(theme, { isDark: theme.mode === "dark" || (theme.mode !== "light" && isDark) });

/** How many looks are thought up at once. */
const MANY = 8;

/** Looks of one kind to choose a second one from. */
interface Group {
    readonly value: string;
    readonly label: string;
    readonly icon: Sign;
    readonly themes: readonly Theme[];
}

/** How often one was chosen. The tiles are others then: Glint would show them as they were left, with the tick. */
let times = 0;

/** Looks to choose a second one from: those `near`, the person's own, those of others and new ones. `takes` gets it. */
export function second(work: Work, near: readonly Theme[], takes: (look: Look) => Promise<void>): Side {
    let groups: Group[] = [];
    let open = "";

    const think = () => looks.ideas({ count: MANY, seed: newSeed() });

    async function others(): Promise<void> {
        const themes = await think();
        groups = groups.map((group) => (group.value === "new" ? { ...group, themes } : group));
    }

    return {
        async opens() {
            const [own, shared, ideas] = await Promise.all([looks.saved(), looks.shared(), think()]);
            const each: Group[] = [
                { value: "near", label: say("From here"), icon: "sprout", themes: near },
                { value: "own", label: say("Yours"), icon: "bookmark", themes: own },
                { value: "shared", label: say("From others"), icon: "users", themes: shared },
                { value: "new", label: say("New ones"), icon: "sparkles", themes: ideas },
            ];
            groups = each.filter(({ themes }) => themes.length > 0);
            if (!groups.some(({ value }) => value === open)) open = groups[0].value;
        },
        blocks() {
            const { themes } = groups.find(({ value }) => value === open) ?? groups[0];
            return [
                ui.tabs(open, groups, (value) => void (open = value)),
                open === "new" && ui.button(say("Others"), others, { icon: "dices" }),
                ui.tiles(themes, {
                    id: `second ${open} ${times}`,
                    size: "medium",
                    pick: "one",
                    picture: (theme) => windowOf(theme, work),
                    title: ({ name }) => name,
                    change: async ([theme]) => {
                        if (!theme) return;
                        times += 1;
                        await takes({ theme, sides: await sidesOf(theme) });
                    },
                }),
            ];
        },
    };
}

/** Two looks, and what there is of each in the one that is on. */
interface Mixed {
    readonly one: Look;
    readonly other: Look;
    /** How far the colors are on their way to the second look, from 0 to 100. */
    readonly colors: number;
    /** What the second look gives beside them. */
    readonly given: readonly Part[];
    /** The first look with each of the parts that the second one has otherwise. */
    readonly parts: readonly { part: Part; theme: Theme }[];
}

/** The first look with nothing yet of the second one. */
function beside(one: Look, other: Look): Mixed {
    const parts = differs(one.theme, other.theme).filter((part) => part !== "colors");
    return {
        one,
        other,
        colors: 0,
        given: [],
        parts: parts.map((part) => ({ part, theme: joined(one.theme, other.theme, [part]) })),
    };
}

export function mixing(studio: Studio, near: readonly Theme[]): Side {
    const { work } = studio;
    let mixed: Mixed | undefined;
    /** What the looks were mixed of that the window had on this page. */
    const known = new WeakMap<Theme, Mixed>();
    const here = (): Look => ({ theme: work.theme, sides: work.sides });
    /** The side that was seen before a look for one side alone was on. */
    let side: boolean | undefined;

    async function mix(more: Partial<Mixed>, label: string, joins?: string): Promise<void> {
        if (!mixed) return;
        const { one, other, colors, given, ...rest } = { ...mixed, ...more };
        const parts = Object.fromEntries(given.map((part) => [part, "other" as const]));
        const seen = (theme: Theme, isDark: boolean) => {
            const { sides } = theme === other.theme ? other : one;
            return isDark ? sides.dark : sides.light;
        };
        const made = blended(one.theme, other.theme, { colors, parts }, seen);
        const isOne = made.mode === "light" || made.mode === "dark";
        if (isOne) side ??= work.isDark;
        await work.change(label, () => made, { joins, isDark: isOne ? made.mode === "dark" : side });
        if (!isOne) side = undefined;
        mixed = { one, other, colors, given, ...rest };
        known.set(work.theme, mixed);
    }

    /** Where the second look is chosen. For as long as there is none it stands here, and after that over this page. */
    const choice = second(work, near, async (other) => {
        const isOver = mixed !== undefined;
        mixed = beside(mixed?.one ?? here(), other);
        await mix({ colors: 50 }, say("Mixed"));
        if (isOver) await studio.back();
    });

    const choose = () => studio.over(say("Mix with another look"), choice);

    const nameOf = ({ theme }: Look, name: string) => theme.name || name;

    return {
        async opens() {
            const other = mixed?.other;
            mixed = known.get(work.theme) ?? (other && beside(here(), other));
            if (!mixed) await choice.opens?.();
        },
        blocks() {
            if (!mixed) return choice.blocks();
            const { one, other, colors, given, parts } = mixed;
            const all = parts.map(({ part }) => part);
            const whole = [
                { look: one, title: nameOf(one, say("This one")), colors: 0, given: [] },
                { look: other, title: nameOf(other, say("The other one")), colors: 100, given: all },
            ];
            return [
                ui.tiles(whole, {
                    id: "both",
                    size: "medium",
                    pick: "one",
                    picked: whole.filter((end) => end.colors === colors && end.given.length === given.length),
                    picture: ({ look }) => windowOf(look.theme, work),
                    title: ({ title }) => title,
                    change: ([end]) => end && mix({ colors: end.colors, given: end.given }, end.title),
                }),
                ui.slider(say("Colors"), colors, {
                    unit: "%",
                    change: (colors) => mix({ colors }, say("Mixed"), "mixed"),
                }),
                ui.button(say("Mix with another look"), choose, { icon: "images" }),
                ui.text(`### ${say("From the second look")}`),
                ui.tiles(parts, {
                    id: "parts",
                    size: "medium",
                    pick: "many",
                    picked: parts.filter(({ part }) => given.includes(part)),
                    picture: ({ theme }) => windowOf(theme, work),
                    title: ({ part }) => nameOfPart(part),
                    change: (picked) => mix({ given: picked.map(({ part }) => part) }, say("Mixed")),
                }),
            ];
        },
    };
}
