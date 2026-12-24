// The charges that a coat of arms can have, what they are called, and how large each has to be drawn.

import { beasts } from "./beasts.ts";
import { plants } from "./plants.ts";
import { things } from "./things.ts";

/** The silhouettes. Their order counts: with another one, each name would have other arms. */
const PATHS = { ...plants, ...beasts, ...things };

/** A charge, by its name here. */
export type Charge = keyof typeof PATHS;

/** All charges. */
export const CHARGES = Object.keys(PATHS) as readonly Charge[];

/** The silhouette of a charge, as a path in a square of 100. */
export const pathOf = (charge: Charge): string => PATHS[charge];

const CALLED: Readonly<Record<Charge, string>> = {
    acorn: "Acorn",
    clover: "Clover",
    grapes: "Grapes",
    lily: "Fleur-de-lis",
    oakLeaf: "Oak leaf",
    rose: "Rose",
    thistle: "Thistle",
    tree: "Tree",
    tulip: "Tulip",
    wheat: "Wheat",
    bee: "Bee",
    eagle: "Eagle",
    fish: "Fish",
    lion: "Lion",
    owl: "Owl",
    stag: "Stag",
    swan: "Swan",
    wolf: "Wolf",
    anchor: "Anchor",
    bell: "Bell",
    crescent: "Crescent",
    crown: "Crown",
    crystal: "Snowflake",
    harp: "Harp",
    heart: "Heart",
    horn: "Hunting horn",
    horseshoe: "Horseshoe",
    key: "Key",
    mountain: "Mountain",
    shell: "Shell",
    ship: "Ship",
    star: "Star",
    sun: "Sun",
    tower: "Tower",
    wheel: "Wheel",
};

/** What a coat of arms is called among others of the same name: by its charge. */
export const nameOf = ({ charge }: { readonly charge: Charge }): string => CALLED[charge];

/** The charges that are clear when they are small, as on a band. */
export const PLAIN: readonly Charge[] = [
    "acorn",
    "anchor",
    "bee",
    "bell",
    "clover",
    "crescent",
    "crown",
    "crystal",
    "fish",
    "heart",
    "horseshoe",
    "key",
    "lily",
    "oakLeaf",
    "rose",
    "shell",
    "star",
    "tulip",
    "wheat",
    "wheel",
];

/** The charges that look larger or smaller than the others in the same square, and what makes them alike. */
const SIZES: Partial<Record<Charge, number>> = {
    heart: 0.82,
    rose: 0.9,
    wheel: 0.9,
    crescent: 0.9,
    owl: 0.92,
    horseshoe: 0.92,
    clover: 0.94,
    star: 1.04,
    tulip: 1.04,
    bee: 1.04,
    sun: 1.06,
    thistle: 1.06,
    stag: 1.08,
    oakLeaf: 1.08,
    wheat: 1.12,
    key: 1.12,
};

/** How large a charge is drawn, for all of them to look alike: 1 for most. */
export const sizeOf = (charge: Charge): number => SIZES[charge] ?? 1;
