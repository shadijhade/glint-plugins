// The shapes that a shield can have, and where on each of them charges lie.

import type { Point } from "../drawn/svg.ts";

/** A place for a charge: where its middle is, half of its size, and how far it is turned. */
export interface Place {
    readonly at: Point;
    readonly size: number;
    readonly turn?: number;
}

/** A shape of a shield. All are 200 wide. */
export interface Shield {
    /** Its outline, as a path. */
    readonly outline: string;
    readonly high: number;
    /** How much there is around it in its drawing, so that all shapes look as large as each other. */
    readonly around: number;
    /** How far its side is from its middle line, at some heights from its top to its foot. */
    readonly sides: readonly (readonly [down: number, half: number])[];
    /** How far down the lines of a field cross. */
    readonly middle: number;
    /** Where one large charge lies. */
    readonly one: Place;
    /** Where one lies below a chief. */
    readonly below: Place;
    /** Where three lie, two above and one below. */
    readonly three: readonly Place[];
    /** Where there is most room in each quarter: upper left, upper right, lower left, lower right. */
    readonly quarters: readonly Place[];
}

/** Places at the left and at the right, as far from the middle line as each other. */
export const pair = (out: number, down: number, size: number): readonly Place[] => [
    { at: [100 - out, down], size },
    { at: [100 + out, down], size },
];

const below = (down: number, size: number): Place => ({ at: [100, down], size });

/** The shapes, by name. */
export const SHIELDS = {
    /** The straight one that knights had. */
    heater: {
        outline: "M0 0H200V88C200 156 158 210 100 240C42 210 0 156 0 88Z",
        high: 240,
        around: 5,
        sides: [
            [0, 100],
            [88, 100],
            [110, 97],
            [130, 91],
            [150, 81],
            [170, 67],
            [190, 50],
            [210, 32],
            [225, 17],
            [240, 0],
        ],
        middle: 98,
        one: below(97, 72),
        below: below(142, 52),
        three: [...pair(47, 60, 35), below(152, 35)],
        quarters: [...pair(46, 52, 34), ...pair(38, 136, 32)],
    },
    /** Round at its foot, as in Spain and Portugal. */
    spanish: {
        outline: "M0 0H200V130C200 187 157 232 100 232C43 232 0 187 0 130Z",
        high: 232,
        around: 7,
        sides: [
            [0, 100],
            [130, 100],
            [150, 98],
            [170, 91],
            [190, 79],
            [205, 65],
            [218, 46],
            [227, 26],
            [232, 0],
        ],
        middle: 110,
        one: below(112, 77),
        below: below(149, 56),
        three: [...pair(48, 62, 37), below(162, 37)],
        quarters: [...pair(47, 55, 36), ...pair(43, 153, 35)],
    },
    /** Nearly square, with a point at its foot, as in France. */
    french: {
        outline:
            "M0 0H200V186C200 209 187 220 166 220H134C117 220 106 226 100 238C94 226 83 220 66 220H34C13 220 0 209 0 186Z",
        high: 238,
        around: 7,
        sides: [
            [0, 100],
            [186, 100],
            [200, 97],
            [210, 90],
            [217, 78],
            [220, 60],
            [226, 14],
            [238, 0],
        ],
        middle: 110,
        one: below(112, 78),
        below: below(147, 57),
        three: [...pair(48, 62, 37), below(161, 37)],
        quarters: [...pair(47, 55, 37), ...pair(47, 157, 37)],
    },
    /** With a top like a roof, as in Switzerland. */
    swiss: {
        outline:
            "M0 14C38 22 74 16 100 0C126 16 162 22 200 14C194 46 200 78 200 112C200 176 154 216 100 244C46 216 0 176 0 112C0 78 6 46 0 14Z",
        high: 244,
        around: 5,
        sides: [
            [0, 8],
            [14, 92],
            [40, 95],
            [70, 98],
            [112, 100],
            [135, 97],
            [155, 90],
            [175, 78],
            [195, 62],
            [215, 42],
            [230, 23],
            [244, 0],
        ],
        middle: 112,
        one: below(112, 73),
        below: below(152, 54),
        three: [...pair(46, 75, 34), below(164, 35)],
        quarters: [...pair(46, 67, 33), ...pair(39, 151, 33)],
    },
    /** With ears at its corners, as in England. */
    english: {
        outline:
            "M0 6C14 14 28 12 38 0H162C172 12 186 14 200 6C190 26 194 44 196 62C200 142 170 208 100 240C30 208 0 142 4 62C6 44 10 26 0 6Z",
        high: 240,
        around: 5,
        sides: [
            [0, 62],
            [8, 98],
            [26, 93],
            [62, 96],
            [90, 96],
            [115, 92],
            [140, 84],
            [165, 72],
            [190, 56],
            [210, 40],
            [226, 22],
            [240, 0],
        ],
        middle: 104,
        one: below(104, 72),
        below: below(148, 53),
        three: [...pair(45, 63, 34), below(156, 36)],
        quarters: [...pair(45, 59, 33), ...pair(37, 141, 33)],
    },
    round: {
        outline: "M100 0A100 100 0 0 1 100 200A100 100 0 0 1 100 0Z",
        high: 200,
        around: 14,
        sides: [
            [0, 0],
            [5, 31],
            [15, 53],
            [30, 71],
            [50, 87],
            [75, 97],
            [100, 100],
            [125, 97],
            [150, 87],
            [170, 71],
            [185, 53],
            [195, 31],
            [200, 0],
        ],
        middle: 100,
        one: below(100, 71),
        below: below(131, 48),
        three: [...pair(41, 72, 32), below(146, 32)],
        quarters: [...pair(39, 61, 31), ...pair(39, 139, 31)],
    },
    /** Long, and round at its top, as the Normans had them. */
    kite: {
        outline: "M100 0C156 0 192 34 192 84C192 152 146 214 100 262C54 214 8 152 8 84C8 34 44 0 100 0Z",
        high: 262,
        around: 5,
        sides: [
            [0, 0],
            [4, 36],
            [14, 60],
            [30, 78],
            [55, 89],
            [84, 92],
            [110, 89],
            [135, 81],
            [160, 69],
            [185, 53],
            [210, 37],
            [235, 20],
            [262, 0],
        ],
        middle: 96,
        one: below(94, 67),
        below: below(142, 46),
        three: [...pair(41, 76, 32), below(157, 32)],
        quarters: [...pair(39, 57, 30), ...pair(36, 132, 30)],
    },
} as const satisfies Record<string, Shield>;

/** The name of a shape. */
export type Shape = keyof typeof SHIELDS;

/** The names of all shapes. */
export const SHAPES = Object.keys(SHIELDS) as readonly Shape[];

/** The shapes that are straight at their top, where a chief has the most room. */
export const STRAIGHT: readonly Shape[] = ["heater", "spanish", "french"];
