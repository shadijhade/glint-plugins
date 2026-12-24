// The ways to lay out a shield, as heralds do it: what its field is like, and where the charges lie. In each of them a
// metal lies on a colour, or a colour on a metal.

import type { Dice } from "../chance.ts";
import type { Point } from "../drawn/svg.ts";
import type { Arms } from "./blazon.ts";
import { type Charge, PLAIN, sizeOf } from "./charges.ts";
import { awayFrom, type Beside, type Edge, type Ordinary, topOf } from "./fields.ts";
import { fitted, reachAt } from "./room.ts";
import { pair, type Place, type Shield } from "./shields.ts";
import type { Colour, Metal, Tincture } from "./tinctures.ts";

/** What there is to lay out. */
export interface House {
    readonly throws: Dice;
    readonly shield: Shield;
    /** What the lines of its field look like. */
    readonly edge: Edge;
    readonly charge: Charge;
    readonly metal: Metal;
    readonly colour: Colour;
    /** Another colour, for the plans with two. */
    readonly other: Colour;
    /** The tincture of the field and that of what lies on it: a colour and a metal, or the other way round. */
    readonly ground: Tincture;
    readonly figure: Tincture;
}

/** Lays out the shield of a house. */
type Plan = (house: House) => Pick<Arms, "field" | "ordinary" | "charges">;

/** A plain charge that isn't `charge`. */
const another = (throws: Dice, charge: Charge): Charge => throws.one(PLAIN.filter((one) => one !== charge));

/** Three places beside each other on a chief. */
const onChief = (shield: Shield, size: number): readonly Place[] =>
    [-56, 0, 56].map((out) => ({ at: [100 + out, topOf(shield) / 2], size }));

/** Three places on a band, `step` away from each other. */
const inRow = (step: number, placeAt: (way: number) => Pick<Place, "at" | "turn">): readonly Place[] =>
    [-step, 0, step].map((way) => ({ ...placeAt(way), size: Math.min(25, step / 2 - 3) }));

/** The bands that charges lie on, and where. */
function bandsOf(shield: Shield): readonly (readonly [Ordinary, readonly Place[]])[] {
    const { middle, quarters } = shield;
    // The last one on a bend lies where there is most room in the lower quarter.
    const along = (quarters[3].at[0] - 100) * Math.SQRT2;
    return [
        ["fess", inRow(Math.min(60, reachAt(shield, middle) - 26), (way) => ({ at: [100 + way, middle] }))],
        ["pale", inRow(Math.min(62, middle - 40), (way) => ({ at: [100, middle + way] }))],
        ["bend", inRow(along, (way) => ({ at: [100 + way / Math.SQRT2, middle + way / Math.SQRT2], turn: 45 }))],
    ];
}

/** The bands and crosses that charges lie beside, and where. */
function betweenOf(shield: Shield): readonly (readonly [Beside, readonly Place[]])[] {
    const { middle, high, quarters } = shield;
    const [, upper, , lower] = quarters.map(({ at: [x, y] }): Point => [x - 100, y - middle]);
    const two = ([out, down]: Point, size: number) => pair(out, middle + down, size);
    const below = (most: number, size: number): Place => {
        return { at: [100, middle + Math.min(most, high - middle - size - 14)], size };
    };
    return [
        ["chevron", [...two([upper[0] + 3, upper[1] - 9], 29), below(68, 31)]],
        ["fess", [...two([Math.min(42, upper[0]), -middle / 2 - 7], 29), below(68, 31)]],
        [
            "bend",
            [upper, [-lower[0] - 2, lower[1] + 2]].map(([x, y]): Place => ({ at: [100 + x, middle + y], size: 29 })),
        ],
        ["cross", [...two([upper[0] + 9, upper[1] - 13], 25), ...two([lower[0] + 10, lower[1] + 4], 21)]],
        ["saltire", [...two([reachAt(shield, middle) - 21, 0], 22), { at: [100, 36], size: 22 }, below(74, 22)]],
    ];
}

/** Half of the size that a charge beside a band has at least. */
const SMALL = 19;

/** Places all over a field, beyond its edges too. Each row stands between the places of the last. */
function allOver({ high }: Shield): readonly Place[] {
    const [wide, down] = [50, 44];
    const rows = Array.from({ length: Math.ceil(high / down) + 1 }, (_, row) => row);
    return rows.flatMap((row) =>
        Array.from({ length: 5 }, (_, nth): Place => {
            return { at: [nth * wide + (row % 2 ? wide / 2 : 0), 22 + row * down], size: 15 };
        }),
    );
}

/** The plans. */
export const PLANS = {
    /** One charge on a plain field. */
    one: ({ charge, shield, ground, figure }) => ({
        field: { tincture: ground },
        charges: [{ charge, places: fitted(charge, shield, [shield.one]), tincture: figure, on: [ground] }],
    }),
    /** Three charges, two above and one below. */
    three: ({ charge, shield, ground, figure }) => ({
        field: { tincture: ground },
        charges: [{ charge, places: fitted(charge, shield, shield.three), tincture: figure, on: [ground] }],
    }),
    /** A field that is parted in a metal and a colour, and a charge that changes with it. */
    countered: ({ throws, charge, shield, ground, figure }) => {
        // What has a face is lost in quarters.
        const parted = throws.one([
            "pale",
            "pale",
            "bend",
            "fess",
            PLAIN.includes(charge) ? "quarterly" : "pale",
        ] as const);
        const on = [ground, figure];
        return {
            field: { tincture: ground, second: figure, parted },
            charges: [
                { charge, places: fitted(charge, shield, [shield.one]), tincture: figure, on, isCountered: true },
            ],
        };
    },
    /** A field with a point, and three charges that change with it. */
    pointed: ({ charge, shield, ground, figure }) => {
        const [upper, lower] = [shield.middle - 52, shield.middle + 52];
        const out = Math.min(55, reachAt(shield, upper) - 29);
        const places = fitted(charge, shield, [...pair(out, upper, 28), { at: [100, lower], size: 32 }]);
        return {
            field: { tincture: ground, second: figure, parted: "chevron" },
            charges: [{ charge, places, tincture: figure, on: [ground, figure], isCountered: true }],
        };
    },
    /** Two colours side by side, and one charge of metal over both. */
    sided: ({ throws, shield, charge, metal, colour, other }) => {
        const parted = throws.one(["pale", "bend", "quarterly", "gyronny", "saltire"] as const);
        return {
            field: { tincture: colour, second: other, parted },
            charges: [{ charge, places: fitted(charge, shield, [shield.one]), tincture: metal, on: [colour, other] }],
        };
    },
    /** A charge in each quarter, of two kinds. */
    quartered: ({ throws, charge, shield, ground, figure }) => {
        const [first, second, third, fourth] = shield.quarters;
        const next = another(throws, charge);
        return {
            field: { tincture: ground, second: figure, parted: "quarterly" },
            charges: [
                { charge, places: fitted(charge, shield, [first, fourth]), tincture: figure, on: [ground] },
                { charge: next, places: fitted(next, shield, [second, third]), tincture: ground, on: [figure] },
            ],
        };
    },
    /** A band with three charges on it. */
    banded: ({ throws, charge, shield, ground, figure }) => {
        const [kind, places] = throws.one(bandsOf(shield));
        return {
            field: { tincture: ground },
            ordinary: { kind, tincture: figure, isWide: true },
            charges: [{ charge, places: fitted(charge, shield, places), tincture: ground, on: [figure] }],
        };
    },
    /** A band or a cross between charges, of those that leave enough room for them. */
    between: ({ throws, charge, shield, edge, ground, figure }) => {
        const all = betweenOf(shield).map(([kind, places]) => ({
            kind,
            places: fitted(charge, shield, places, (point) => awayFrom(kind, shield, edge, point)),
        }));
        const clear = all.filter(({ places }) => places.every(({ size }) => size >= SMALL * sizeOf(charge)));
        const { kind, places } = throws.one(clear.length > 0 ? clear : all);
        return {
            field: { tincture: ground },
            ordinary: { kind, tincture: figure, isWide: false },
            charges: [{ charge, places, tincture: figure, on: [ground] }],
        };
    },
    /** A chief, one large charge below it and perhaps three small ones on it. */
    chief: ({ throws, charge, shield, edge, ground, figure }) => {
        const next = another(throws, charge);
        const small = {
            charge: next,
            places: fitted(next, shield, onChief(shield, 21)),
            tincture: ground,
            on: [figure],
        };
        const places = fitted(charge, shield, [shield.below], (point) => awayFrom("chief", shield, edge, point));
        return {
            field: { tincture: ground },
            ordinary: { kind: "chief", tincture: figure, isWide: true },
            charges: [{ charge, places, tincture: figure, on: [ground] }, ...(throws.does(0.6) ? [small] : [])],
        };
    },
    /** A border round one charge. */
    bordered: ({ charge, shield, ground, figure }) => {
        const places = fitted(charge, shield, [shield.one]).map((place) => ({ ...place, size: place.size * 0.8 }));
        return {
            field: { tincture: ground },
            ordinary: { kind: "bordure", tincture: figure, isWide: false },
            charges: [{ charge, places, tincture: figure, on: [ground] }],
        };
    },
    /** A field of many bars or squares, and a chief of another colour over it. */
    varied: ({ throws, charge, shield, metal, colour, other }) => {
        const varied = throws.one(["barry", "paly", "bendy", "checky", "lozengy"] as const);
        return {
            field: { tincture: metal, second: colour, varied },
            ordinary: { kind: "chief", tincture: other, isWide: true },
            charges: [{ charge, places: fitted(charge, shield, onChief(shield, 22)), tincture: metal, on: [other] }],
        };
    },
    /** A field that is strewn with a charge. */
    strewn: ({ charge, shield, ground, figure }) => ({
        field: { tincture: ground },
        charges: [{ charge, places: allOver(shield), tincture: figure, on: [ground] }],
    }),
} satisfies Record<string, Plan>;

/** The name of a plan. */
export type PlanName = keyof typeof PLANS;

/** How often each plan comes among so many. */
export const DECK: readonly PlanName[] = [
    "one",
    "one",
    "three",
    "countered",
    "countered",
    "pointed",
    "sided",
    "quartered",
    "banded",
    "between",
    "between",
    "chief",
    "bordered",
    "varied",
    "strewn",
];

/** The plans whose charges are small. */
export const WITH_SMALL: readonly PlanName[] = ["three", "pointed", "banded", "between", "varied", "strewn"];

/** The plans with a chief, for which a shield has to be straight at its top. */
export const WITH_CHIEF: readonly PlanName[] = ["chief", "varied"];

/** The plans with two colours. */
export const WITH_OTHER: readonly PlanName[] = ["sided", "varied"];

/** The plans whose large charge lies across the lines of the field. It is clear only where these are straight. */
export const ACROSS: readonly PlanName[] = ["sided", "countered"];
