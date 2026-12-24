// What a coat of arms is: a shield of some shape, how its field is divided, and what lies on it.

import type { Charge } from "./charges.ts";
import type { Edge, Ordinary, Parted, Varied } from "./fields.ts";
import type { Place, Shape } from "./shields.ts";
import type { Colour, Metal, Shades, Tincture } from "./tinctures.ts";

/** The field of a shield: one tincture, or two and how they lie beside each other. */
export interface Field {
    readonly tincture: Tincture;
    readonly second?: Tincture;
    readonly parted?: Parted;
    readonly varied?: Varied;
}

/** A band, a cross or a border on the field. */
export interface Band {
    readonly kind: Ordinary;
    readonly tincture: Tincture;
    /** Whether it is wide enough for charges on it. */
    readonly isWide: boolean;
}

/** Charges of one kind on a shield. */
export interface Laid {
    readonly charge: Charge;
    readonly places: readonly Place[];
    readonly tincture: Tincture;
    /** What is under them. */
    readonly on: readonly Tincture[];
    /** Whether they change with the field: on each part of it they have the tincture of the other one. */
    readonly isCountered?: boolean;
}

/** A coat of arms. */
export interface Arms {
    /** The name that they belong to, without capitals and marks on its letters. */
    readonly name: string;
    /** Which of the arms for this name they are: 0 for the first. */
    readonly nth: number;
    readonly shape: Shape;
    /** What the lines of the field look like. */
    readonly edge: Edge;
    readonly field: Field;
    readonly ordinary?: Band;
    /** The charge that the house is known by. */
    readonly charge: Charge;
    readonly charges: readonly Laid[];
    readonly metal: Metal;
    /** The colours beside the metal: one for most houses, or two. */
    readonly colours: readonly [main: Colour, other?: Colour];
    /** The colors that the tinctures have in this house. */
    readonly shades: Shades;
}
