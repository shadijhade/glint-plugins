// Small pictures of what is on a pad.

import { type Ink, type Pad, svgOf } from "../../making/pixels.ts";

/** How many pixels a picture has to a side. */
const SIDE = 96;

/** The drawing on `pad` as a picture. `colors` says what color an ink has in the look that there is. */
export function seenAlone({ size, cells }: Pad, colors: (ink: Ink) => string): Uint8Array<ArrayBuffer> {
    const svg = svgOf({ size, cells: cells.map((ink) => ink && colors(ink)) });
    return new TextEncoder().encode(svg.replace("<svg ", `<svg width='${SIDE}' height='${SIDE}' `));
}
