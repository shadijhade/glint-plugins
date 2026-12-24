// Coats of arms for names, by the rules of heraldry: the same name always has the same ones. From each of them comes a
// theme for the whole window.

import type { Arms } from "./arms/blazon.ts";
import { type Charge, CHARGES, PLAIN } from "./arms/charges.ts";
import type { Edge } from "./arms/fields.ts";
import { ACROSS, DECK, type PlanName, PLANS, WITH_CHIEF, WITH_OTHER, WITH_SMALL } from "./arms/plans.ts";
import { type Shape, SHAPES, SHIELDS, STRAIGHT } from "./arms/shields.ts";
import { COLOURS, METALS, shadesOf } from "./arms/tinctures.ts";
import { dice } from "./chance.ts";

export { bannerOf } from "./arms/banner.ts";
export { strewnOf } from "./arms/behind.ts";
export type { Arms } from "./arms/blazon.ts";
export { nameOf } from "./arms/charges.ts";
export { chargeOf, shieldOf } from "./arms/draw.ts";
export { themeOf } from "./arms/window.ts";

/** How often the field has the colour, and what lies on it the metal. */
const COLOURED = 0.66;

/** How often the lines of a house go with its charge. Else they are straight. */
const LINED = 0.4;

/** The lines that go with a charge. */
const EDGES: Partial<Record<Charge, Edge>> = {
    anchor: "wavy",
    bee: "wavy",
    fish: "wavy",
    harp: "wavy",
    shell: "wavy",
    ship: "wavy",
    swan: "wavy",
    bell: "embattled",
    crown: "embattled",
    horseshoe: "embattled",
    key: "embattled",
    lion: "embattled",
    tower: "embattled",
    crystal: "indented",
    eagle: "indented",
    mountain: "indented",
    sun: "indented",
    wheat: "indented",
    wolf: "indented",
};

/** A name without capitals, marks on its letters and blanks around it. */
export const foldOf = (name: string): string =>
    name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * The charge for the last of `plans`. Each of them takes the first in the `row` that is clear in its size, and puts it
 * at the end. So it is long before one comes again.
 */
function chargeFor(plans: readonly PlanName[], row: Charge[]): Charge {
    let [charge] = row;
    for (const plan of plans) {
        const at = WITH_SMALL.includes(plan) ? row.findIndex((one) => PLAIN.includes(one)) : 0;
        [charge] = row.splice(at, 1);
        row.push(charge);
    }
    return charge;
}

/** The arms of a name, however it is written. `nth` gives further ones for the same name. */
export function armsOf(name: string, nth = 0): Arms {
    const folded = foldOf(name);
    // One after another, the arms of a name have other colours, plans, shapes and charges.
    const first = dice(folded);
    const turnOf = <Of>(all: readonly Of[]): Of => all[nth % all.length];
    const colour = turnOf(first.mixed(COLOURS));
    const turned: Shape = turnOf(first.mixed(SHAPES));
    const deck = first.mixed(DECK);
    const plans = Array.from({ length: nth + 1 }, (_, at) => deck[at % deck.length]);
    const plan = plans[nth];
    const charge = chargeFor(plans, first.mixed(CHARGES));
    // The rest is chosen anew each time.
    const throws = dice(`${folded} ${nth}`);
    const shades = shadesOf(throws);
    const metal = throws.one(METALS);
    const other = throws.one(COLOURS.filter((one) => one !== colour));
    const [ground, figure] = throws.does(COLOURED) ? [colour, metal] : [metal, colour];
    const shape = WITH_CHIEF.includes(plan) && !STRAIGHT.includes(turned) ? throws.one(STRAIGHT) : turned;
    const edge = (!ACROSS.includes(plan) && throws.does(LINED) && EDGES[charge]) || "straight";
    const house = { throws, shield: SHIELDS[shape], edge, charge, metal, colour, other, ground, figure };
    return {
        name: folded,
        nth,
        shape,
        edge,
        charge,
        metal,
        colours: WITH_OTHER.includes(plan) ? [colour, other] : [colour],
        shades,
        ...PLANS[plan](house),
    };
}
