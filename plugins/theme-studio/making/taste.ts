// What somebody likes, as it comes out of the looks that they take and of those that they leave. It is known by the tags
// that themes are found by, and by some things beside them that need no word.

import { lchOf, middle } from "./color.ts";
import { tagsFor } from "./fits.ts";
import { OPTIONS } from "./options.ts";
import { type Seen, sideOf, styleOf, type Theme } from "./theme.ts";

/** How much there is of each trait, by its name. */
export type Traits = Readonly<Record<string, number>>;

/** What is known of a taste. */
export interface Taste {
    /** How much each trait is liked. What is less than 0 isn't. */
    readonly likes: Traits;
    /** How much was asked about each. */
    readonly asked: Traits;
    /** How many answers it comes from. */
    readonly answers: number;
}

/** The taste of somebody who has said nothing yet. */
export const UNKNOWN: Taste = { likes: {}, asked: {}, answers: 0 };

/** Where on the wheel the colors are that somebody can like, and how strong a color is all of itself. */
const HUES = { red: 25, yellow: 90, green: 150, blue: 250, purple: 310 };
const STRONG = 0.12;

/** The choices that go from less to more. */
const LEVELS: Readonly<Record<string, readonly string[]>> = {
    corners: ["square", "slight", "soft", "round", "full"],
    head: ["hidden", "small", "regular", "large", "huge", "poster"],
};

/** How much one answer says. */
const LEARNS = 1;

/** From how many answers on a pair is asked for what is liked as much as for what isn't known. */
const SURE = 4;

/** How much a look loses for being like one that was chosen before it. */
const ALIKE = 0.8;

/** From how much on somebody is said to like something, and how many words there are for a taste at most. */
const LIKED = 0.25;
const WORDS = 4;

/** What a side of `theme` is like, from 0 to 1 for each trait. All its colors are `seen`. */
export function traitsOf(theme: Theme, isDark: boolean, seen: Seen): Traits {
    const style: Record<string, any> = { ...styleOf(theme), ...sideOf(theme, isDark) };
    const { c, h } = lchOf(middle(seen.accent));
    const tags = tagsFor(theme, isDark, seen).map(({ tag, points }) => [tag, Math.min(1, points)]);
    const colors = Object.entries(HUES).map(([name, hue]) => {
        const near = Math.max(0, Math.cos(((h - hue) * Math.PI) / 180));
        return [name, near * Math.min(1, c / STRONG)];
    });
    const levels = Object.entries(LEVELS).map(([key, all]) => {
        return [key, Math.max(0, all.indexOf(style[key] ?? OPTIONS[key].usual)) / (all.length - 1)];
    });
    return Object.fromEntries([...tags, ...colors, ...levels]);
}

/** How much what has these traits is to a taste. */
export const liking = ({ likes }: Taste, traits: Traits): number =>
    Object.entries(traits).reduce((sum, [trait, much]) => sum + (likes[trait] ?? 0) * much, 0);

/** The taste after `one` was taken and `other` was left. The less that was to be expected, the more it says. */
export function answered(taste: Taste, one: Traits, other: Traits): Taste {
    const surprise = 1 / (1 + Math.exp(liking(taste, one) - liking(taste, other)));
    const [likes, asked]: Record<string, number>[] = [{ ...taste.likes }, { ...taste.asked }];
    for (const trait of Object.keys(one)) {
        const apart = one[trait] - other[trait];
        likes[trait] = (likes[trait] ?? 0) + LEARNS * surprise * apart;
        asked[trait] = (asked[trait] ?? 0) + Math.abs(apart);
    }
    return { likes, asked, answers: taste.answers + 1 };
}

/** The taste after all of `left` were left, where looks are `usual` otherwise. */
export function refused(taste: Taste, left: readonly Traits[], usual: Traits): Taste {
    const after = left.reduce((taste, traits) => answered(taste, usual, traits), taste);
    return { ...after, answers: taste.answers + 1 };
}

/** What `all` are like in the middle. */
export function usualOf(all: readonly Traits[]): Traits {
    const traits = Object.keys(all[0] ?? {});
    return Object.fromEntries(
        traits.map((trait) => [trait, all.reduce((sum, one) => sum + one[trait], 0) / all.length]),
    );
}

/** How far two are from each other, with each trait as much as `weigh` says. */
const apart = (one: Traits, other: Traits, weigh: (trait: string) => number): number =>
    Object.keys(one).reduce((sum, trait) => sum + weigh(trait) * Math.abs(one[trait] - other[trait]), 0);

/**
 * The places of the two of `all` to ask about: they differ most in what isn't known of the taste, and the more is known,
 * the more they are both to it.
 */
export function twoOf(taste: Taste, all: readonly Traits[]): [number, number] {
    const likings = all.map((traits) => liking(taste, traits));
    const sure = Math.min(1, taste.answers / SURE);
    const isNew = (trait: string) => 1 / (1 + (taste.asked[trait] ?? 0));
    let [two, most]: [[number, number], number] = [[0, 1], -Infinity];
    for (const [first, one] of all.entries()) {
        for (let second = first + 1; second < all.length; second += 1) {
            const says = apart(one, all[second], isNew) + sure * (likings[first] + likings[second]);
            if (says > most) [two, most] = [[first, second], says];
        }
    }
    return two;
}

/** The places of the `count` of `all` that are most to a taste, the best first. They aren't all alike. */
export function bestOf(taste: Taste, all: readonly Traits[], count: number): number[] {
    const left = new Set(all.keys());
    const best: number[] = [];
    const likeness = (one: Traits, other: Traits) => Math.max(0, 1 - apart(one, other, () => 1) / 4);
    const worth = (at: number) =>
        liking(taste, all[at]) - ALIKE * Math.max(0, ...best.map((other) => likeness(all[at], all[other])));
    while (best.length < count && left.size > 0) {
        const next = [...left].map((at) => ({ at, worth: worth(at) })).reduce((a, b) => (b.worth > a.worth ? b : a));
        best.push(next.at);
        left.delete(next.at);
    }
    return best;
}

/** The tags for what somebody likes, the most liked first. */
export function tagsOf({ likes }: Taste, tags: readonly string[]): string[] {
    return tags
        .filter((tag) => (likes[tag] ?? 0) >= LIKED)
        .sort((one, other) => likes[other] - likes[one])
        .slice(0, WORDS);
}
