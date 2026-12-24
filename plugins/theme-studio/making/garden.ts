// The garden: children of the looks that a person likes. Each is changed by a few genes, and a gene moves all that goes
// together, so that every child looks as if somebody had made it on purpose.

import { type Dice, dice } from "./chance.ts";
import { lchOf, middle, wayRound } from "./color.ts";
import { type Bud, type Change, clamp, type Look, lookOf, type Orders, type Shift } from "./garden/bud.ts";
import { drawingsTurned, recolored } from "./garden/colors.ts";
import { type Gene, GENES } from "./garden/genes.ts";
import { alike } from "./garden/likeness.ts";
import { dressed, settled } from "./garden/options.ts";
import { CHARACTERS, LAYOUTS, SCENERIES } from "./garden/together.ts";
import { blended, joined } from "./mix.ts";
import { legible, otherSide, sidesOf, underFiles } from "./modes.ts";
import { type Part, PARTS, type Seen, sideOf, styleOf, taken, type Theme, withColors, withStyle } from "./theme.ts";

export { likeness } from "./garden/likeness.ts";

/** What children the parents get. */
export interface How {
    count: number;
    /** The same one gives the same children. */
    seed: number;
    /** From 0, where a child is hardly changed, to 100, where anything goes. */
    wild: number;
    /** What stays as the first parent has it. */
    locked: readonly Part[];
    /** All colors of one side of a parent, as Glint shows them. */
    seen(theme: Theme, isDark: boolean): Seen;
}

/** How often each child is made. The best of these stays. */
const TRIES = 4;

/** What a child has from one parent or the other: letters with shapes and icons, a head with what is stuck on it. */
const GROUPS: readonly (readonly Part[])[] = [
    ["background"],
    ["colors"],
    ["shapes", "files", "text"],
    ["bars", "stickers"],
];

/** All ways to have some of these groups from one parent and some from the other. */
const WAYS = Array.from({ length: 2 ** GROUPS.length - 2 }, (_, nth) =>
    GROUPS.map((_, at) => ((nth + 1) >> at) % 2 === 1),
);

/** The children of these looks: of one, changed copies, and of several, each something of two of them. */
export function children(parents: readonly Theme[], how: How): Theme[] {
    if (parents.length === 0) return [];
    const orders = ordersOf(dice(how.seed));
    const free = PARTS.filter((part) => !how.locked.includes(part));
    const looks = parents.map((theme) => lookOf(theme, how.seen));
    const wild = clamp(how.wild / 100, 0, 1) * (looks.length > 1 ? 0.35 : 1);
    const made: Look[] = [];
    for (let nth = 0; nth < how.count; nth += 1) {
        const [one, other] = pairOf(looks, nth);
        const tries = Array.from({ length: TRIES }, (_, at) => {
            const throws = dice(`${how.seed} ${nth} ${at}`);
            const both = other && crossed(one, other, orders.ways[nth % orders.ways.length], throws);
            const look = both ? lookOf(withLocked(both, parents[0], how.locked)) : one;
            const from = other ? [one.theme, other.theme] : [one.theme];
            const child = grown({ look, parents: from, nth, wild, free, throws, orders });
            const { author, about, tags, ...theme } = withLocked(child, parents[0], how.locked);
            return lookOf({ ...theme, name: "" });
        });
        made.push(rightlyFar(tries, [...looks, ...made], 0.93 - 0.6 * wild));
    }
    return made.map(({ theme }) => theme);
}

/** The looks that a child comes from: the only one, or two of several, and other ones for the next child. */
function pairOf(looks: readonly Look[], nth: number): [Look, Look?] {
    if (looks.length === 1) return [looks[0]];
    const step = 1 + (Math.floor(nth / looks.length) % (looks.length - 1));
    const [one, other] = [nth, nth + step].map((at) => at % looks.length).sort((a, b) => a - b);
    return [looks[one], looks[other]];
}

const ordersOf = (throws: Dice): Orders => ({
    genes: throws.mixed(Object.keys(GENES)),
    characters: throws.mixed(CHARACTERS),
    sceneries: throws.mixed(Object.keys(SCENERIES)),
    layouts: throws.mixed(LAYOUTS),
    ways: throws.mixed(WAYS),
    turn: throws.next(),
});

/** The one of these looks whose nearest neighbor is as much like it as it should be. */
function rightlyFar(looks: readonly Look[], neighbors: readonly Look[], likeness: number): Look {
    const off = looks.map((look) => Math.abs(Math.max(...neighbors.map((other) => alike(look, other))) - likeness));
    return looks[off.indexOf(Math.min(...off))];
}

/** `child` with all that is locked as `parent` has it. */
function withLocked(child: Theme, parent: Theme, locked: readonly Part[]): Theme {
    if (locked.length === 0) return child;
    const made = joined(child, parent, locked);
    if (!locked.includes("stickers")) return made;
    // All drawings that signs can show are locked with them. A sign of another parent has to go without its own.
    const strict = taken(made, parent, locked);
    const { emblem, folderSign, drawings = {} } = styleOf(strict);
    const isGone = (sign?: string) => sign?.startsWith("own:") && !drawings[sign.slice(4)];
    return withStyle(strict, {
        emblem: isGone(emblem) ? undefined : emblem,
        folderSign: isGone(folderSign) ? undefined : folderSign,
    });
}

/** A theme with something of two looks. `way` says for each group whether it is from the second one. */
function crossed(one: Look, other: Look, way: readonly boolean[], throws: Dice): Theme {
    const parts = GROUPS.flatMap((group, at) => group.map((part) => [part, way[at] ? "other" : "one"]));
    const isBetween = throws.does(0.5) && canMeet(one, other);
    const colors = isBetween ? throws.whole(30, 70) : way[1] ? 100 : 0;
    const seen: How["seen"] = (theme, isDarkSide) => (theme === one.theme ? one : other).seen[Number(isDarkSide)];
    const made = blended(one.theme, other.theme, { colors, parts: Object.fromEntries(parts) }, seen);
    // The color of a head was chosen for what is drawn on it, and those of the signs for the files that they are on.
    const { theme } = way[3] ? other : one;
    return [false, true].reduce((made, isDarkSide) => {
        const painted = withColors(made, isDarkSide, { head: sideOf(theme, isDarkSide).head });
        return way[1] === way[2] ? painted : legible(painted, isDarkSide);
    }, made);
}

/** The grounds and blocks that are large enough to be seen before all else. */
const LARGE = ["window", "sheet", "title", "sidebar", "toolbar"];

/**
 * Whether there is something good between the colors of two looks. Between black and white there is only gray, and
 * between two hues that are far from each other a third one that nobody chose.
 */
function canMeet(one: Look, other: Look): boolean {
    const sides = sidesOf(one.theme).filter((side) => sidesOf(other.theme).includes(side));
    return sides.map(Number).every((side) =>
        LARGE.every((key) => {
            const [from, to] = [one, other].map(({ seen }) => lchOf(middle(seen[side][key])));
            const isNear = Math.abs(wayRound(from.h, to.h)) < 110 || Math.min(from.c, to.c) < 0.04;
            return isNear && (Math.abs(from.l - to.l) < 0.3 || from.c + to.c > 0.16);
        }),
    );
}

/** The child that comes of a bud. One gene moves more than the others, for each child another one. */
function grown(bud: Bud): Theme {
    const { look, parents, nth, wild, free, throws, orders } = bud;
    const named = orders.genes.filter((name) => GENES[name].parts.some((part) => free.includes(part)));
    const tame = named.filter((name) => wild >= (GENES[name].from ?? 0));
    // Where only what is for wild ones may change, that moves in the tame ones too, but less.
    const able = tame.length > 0 ? tame : named;
    if (able.length === 0) return look.theme;
    const first = able[nth % able.length];
    const much = 0.12 + 0.88 * Math.sqrt(wild);
    const change: Change = { colors: { ...STILL }, isTurned: false, isOther: false, options: {} };
    for (const [name, { often, move }] of Object.entries(GENES)) {
        const [tame, most] = often;
        if (name === first) move(change, much, bud);
        else if (able.includes(name) && throws.does(tame + (most - tame) * wild)) move(change, 0.8 * much, bud);
    }
    if (!free.includes("colors")) return settled(dressed(look.theme, change, free), parents, free);
    const colored = recolored(change.isTurned ? turnedOver(look) : look, change.colors, change.blend);
    const child = settled(dressed(drawingsTurned(colored, change.colors.turn, free), change, free), parents, free);
    // The signs of files were chosen for what these lie on in the parents.
    const isMoved = parents.some((parent) => String(underFiles(parent)) !== String(underFiles(child)));
    return isMoved ? [false, true].reduce(legible, child) : child;
}

const STILL: Shift = { turn: 0, apart: 0, warmth: 0, light: 0, tint: 0, strength: 0, contrast: 0 };

/** `look` for the dark where it was for the light, and the other way round. */
function turnedOver({ theme, seen }: Look): Look {
    const [isDarkSide] = sidesOf(theme);
    const made = otherSide(theme, isDarkSide, seen[Number(isDarkSide)]);
    // Nobody sees the side any more that it was made from.
    const alone = withStyle(made, { [isDarkSide ? "dark" : "light"]: undefined });
    return lookOf({ ...alone, mode: isDarkSide ? "light" : "dark" });
}
