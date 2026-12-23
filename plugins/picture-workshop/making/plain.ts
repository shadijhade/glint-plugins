// Pictures of one color, to put others on.

import { pictureOf, type Picture } from "glint";

/** A picture that one can see through everywhere. */
export function clear(width: number, height: number): Picture {
    return filled(width, height, [0, 0, 0, 0]);
}

/** A picture in a color such as "#1d4ed8". */
export function plain(width: number, height: number, color: string): Picture {
    const [red, green, blue] = channelsOf(color);
    return filled(width, height, [red, green, blue, 255]);
}

/** The color in which letters can be read on a ground in this `color`. */
export function inkOn(color: string): string {
    const [red, green, blue] = channelsOf(color);
    // How bright each of the three looks.
    return red * 0.299 + green * 0.587 + blue * 0.114 > 140 ? "#202020" : "#f0f0f0";
}

/** How much red, green and blue there is in a color such as "#1d4ed8", each from 0 to 255. */
function channelsOf(color: string): number[] {
    return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
}

function filled(width: number, height: number, pixel: number[]): Picture {
    return pictureOf({ data: new Uint8Array(pixel), width: 1, height: 1 }).resize(width, height);
}
