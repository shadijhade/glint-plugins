// The genes. Each says something about a child: about its colors, or about options that go together.

import { colorsOf, lchOf, middle, wayRound } from "../color.ts";
import { sidesOf } from "../modes.ts";
import { OPTIONS } from "../options.ts";
import { type Part, styleOf } from "../theme.ts";
import { type Bud, type Change, clamp, type Look, type Options, shown } from "./bud.ts";
import { isFar } from "./colors.ts";
import { isDrawn, valueOf } from "./options.ts";
import { type Character, CORE, SCENERIES, SHAPES, thrown } from "./together.ts";

/** One gene. */
export interface Gene {
    /** What it changes. It rests where all of these are locked. */
    parts: readonly Part[];
    /** How often it moves where nothing is wild, and where anything goes. */
    often: readonly [tame: number, wild: number];
    /** From how wild on it moves at all. */
    from?: number;
    /** Changes a child, by `much` from 0 to 1. */
    move(change: Change, much: number, bud: Bud): void;
}

/** From how much on a gene brings something new, and from how much on something altogether other. */
const SOME = 0.5;
const ALL = 0.72;

/** The genes, in the order in which they move. What one has said, the next ones leave as it is. */
export const GENES: Readonly<Record<string, Gene>> = {
    character: {
        parts: ["files", "shapes", "text"],
        often: [0, 0.8],
        from: 0.3,
        move(change, much, bud) {
            const { look, nth, throws } = bud;
            const isWhole = much > ALL;
            const all = charactersFor(bud, isWhole);
            const { options, colors, behind, isOfNight } = all[nth % all.length];
            const said = Object.entries(thrown(options, throws)).filter(([key]) => isWhole || CORE.includes(key));
            add(change, Object.fromEntries(said));
            if (!isWhole) return;
            change.isOther = true;
            change.isTurned = Boolean(isOfNight) && !sidesOf(look.theme).includes(true);
            change.colors = { ...change.colors, ...colors };
            setIn(change, throws.one(behind.split("|")), bud);
        },
    },
    scenery: {
        parts: ["background"],
        often: [0.15, 0.9],
        move(change, much, bud) {
            if (change.world) return;
            const { nth, orders, throws } = bud;
            const isNew = much > ALL || (much > SOME && throws.does(0.6));
            if (isNew) setIn(change, orders.sceneries[nth % orders.sceneries.length], bud);
            else add(change, otherLevels(bud, much));
        },
    },
    layout: {
        parts: ["bars"],
        often: [0, 0.3],
        from: 0.55,
        move(change, _, { nth, orders, throws }) {
            add(change, thrown(orders.layouts[nth % orders.layouts.length], throws));
        },
    },
    softness: {
        parts: ["shapes"],
        often: [0.15, 0.4],
        move(change, much, { look, throws }) {
            if ("corners" in change.options) return;
            const at = SHAPES.findIndex((shapes) => shapes.startsWith(`corners:${valueOf(look.theme, "corners")} `));
            const steps = (1 + Math.round(throws.next() * 3 * much)) * throws.one([-1, 1]);
            const to = SHAPES[at + steps] ? at + steps : clamp(at - steps, 0, SHAPES.length - 1);
            const { corners, depth, lines, ...more } = thrown(SHAPES[to], throws);
            add(change, { corners, depth, ...(much > SOME && { lines }), ...(much > ALL && more) });
        },
    },
    hue: {
        parts: ["colors"],
        often: [0.15, 0.9],
        move(change, much, { look, nth, orders }) {
            if (change.colors.turn !== 0) return;
            // The golden section spreads the children round the wheel, however many there are.
            const far = ((nth * 0.618034 + orders.turn) % 1) * 2 - 1;
            turnBy(change, Math.sign(far) * (0.45 + 0.55 * Math.abs(far)) * (8 + 172 * much ** 2), look);
        },
    },
    partner: {
        parts: ["colors"],
        often: [0.1, 0.45],
        move({ colors }, much, { throws }) {
            const steps = [20, 30, 45, 60, 90, 120, 150, 180];
            const near = steps.filter((step) => step >= 60 * much ** 2 && step <= 22 + 170 * much ** 2);
            colors.apart += throws.one(near) * throws.one([-1, 1]);
        },
    },
    warmth: {
        parts: ["colors"],
        often: [0.12, 0.35],
        move({ colors }, much, { throws }) {
            colors.warmth += throws.one([-1, 1]) * (0.8 + much);
        },
    },
    light: {
        parts: ["colors"],
        often: [0.12, 0.5],
        move(change, much, bud) {
            const { throws } = bud;
            if (much > ALL && canTurn(bud) && throws.does(0.5)) change.isTurned = true;
            change.colors.light += throws.one([-1, 1]) * (0.9 + 0.4 * much);
        },
    },
    strength: {
        parts: ["colors"],
        often: [0.1, 0.4],
        move({ colors }, much, { throws }) {
            const more = throws.one([-1, 1, 1]) * (0.5 + much);
            colors.tint += more;
            colors.strength += 0.4 * more;
        },
    },
    contrast: {
        parts: ["colors"],
        often: [0.08, 0.3],
        move({ colors }, much, { throws }) {
            colors.contrast += throws.one([-1, 1]) * (0.8 + 0.4 * much);
        },
    },
    blend: {
        parts: ["colors"],
        often: [0.12, 0.4],
        move(change, much, { look, throws }) {
            if (colorsOf(shown(look).window).length > 1 && throws.does(0.35)) {
                change.blend = "none";
                return;
            }
            change.blend = {
                by: throws.one([-1, 1]) * throws.between(25, 40 + 60 * much),
                light: throws.one([-1, 1]) * throws.between(0.03, 0.05 + 0.05 * much),
                at: throws.one([180, 180, 135, 160, 90, 225, 200]),
            };
        },
    },
};

/** Says something about options that nobody has said anything about yet. */
function add(change: Change, options: Options): void {
    change.options = { ...options, ...change.options };
}

/** Turns all colors. Gray grounds get a color with it, as the turn could not be seen on them. */
function turnBy({ colors }: Change, turn: number, look: Look): void {
    colors.turn = turn;
    if (lchOf(middle(shown(look).window)).c < 0.01 && isFar(turn)) colors.tint = Math.max(colors.tint, 1.2);
}

/** Whether a theme for the light can have children for the dark, or the other way round. */
function canTurn({ look: { theme }, free }: Bud): boolean {
    const isFree = free.includes("background") || !isDrawn("background", styleOf(theme).drawings);
    return isFree && free.includes("colors") && sidesOf(theme).length === 1;
}

/** The characters that a child can have. Where much of its parent stays, they are those that are more like it. */
function charactersFor(bud: Bud, isWhole: boolean): readonly Character[] {
    const { look, free, orders } = bud;
    const { theme } = look;
    const canBeDark = sidesOf(theme).includes(true) || (isWhole && canTurn(bud));
    const all = orders.characters.filter(({ isOfNight }) => !isOfNight || canBeDark);
    if (isWhole && GENES.character.parts.every((part) => free.includes(part))) return all;
    const inCommon = ({ options }: Character) => {
        const said = options.split(" ").map((option) => option.split(":"));
        return said.filter(([key, values]) => values.split("|").includes(String(valueOf(theme, key)))).length;
    };
    return all.sort((one, other) => inCommon(other) - inCommon(one)).slice(0, all.length / 2);
}

/** Puts a child into a scenery, with the light, the weather and the colors that it has there. */
function setIn(change: Change, name: string, { throws, look, free, wild }: Bud): void {
    if (!free.includes("background")) return;
    const { day = "none", night = "none", hue, guest, patternStrength, ...options } = thrown(SCENERIES[name], throws);
    const isScene = Boolean(options.scene);
    // Where the files lie on the window itself, all that is behind it is behind their names too.
    const calm = (change.options.sheet ?? valueOf(look.theme, "sheet")) === "open" ? 0.65 : 1;
    add(change, {
        scene: "none",
        pattern: "none",
        sceneStrength: isScene ? Math.round(calm * throws.whole(65, 90)) : "",
        patternStrength: patternStrength ? Math.round(calm * patternStrength) : "",
        seeThrough: isScene ? throws.whole(50, 80) : throws.whole(30, 60),
        weatherStrength: throws.whole(10, 30),
        glowFrom: "own",
        glowStrength: throws.whole(35, 65),
        ...options,
    });
    const hasGuest = guest && wild > 0.6 && throws.does(0.4);
    change.world = { day, night, glow: throws.one([0, 25, 40, -25, -40]), guest: hasGuest ? guest : undefined };
    if (isScene) change.isOther = true;
    if (!hue || wild < 0.45 || throws.does(0.3)) return;
    const { window, accent } = shown(look);
    const [ground, light] = [lchOf(middle(window)), lchOf(middle(accent))];
    turnBy(change, wayRound(ground.c > 0.02 ? ground.h : light.h, hue) + throws.between(-8, 8), look);
}

/** The light, the pattern, the scene and the weather that there are, somewhat stronger or weaker. */
function otherLevels({ look: { theme }, throws }: Bud, much: number): Options {
    const isThere = (key: string) => (key === "glow" ? valueOf(theme, "glowStrength") : valueOf(theme, key) !== "none");
    const there = ["glow", "scene", "pattern", "weather"].filter(isThere);
    const isPainted = there.includes("scene");
    const levels = [...there.map((key) => `${key}Strength`), ...(isPainted ? ["seeThrough"] : [])].map((key) => {
        const now = Number(valueOf(theme, key));
        const by = throws.one([-1, 1]) * throws.whole(15, Math.round(22 + 40 * much));
        return [key, clamp(now + by > 100 || now + by < 8 ? now - by : now + by, 5, 100)];
    });
    const shapes = (OPTIONS.glowShape.of ?? []).filter((shape) => shape !== valueOf(theme, "glowShape"));
    return { ...Object.fromEntries(levels), ...(there.includes("glow") && { glowShape: throws.one(shapes) }) };
}
