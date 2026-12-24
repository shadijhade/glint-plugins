// A coat of arms as a picture on a page: the shield on a banner in the colour of its house.

import { changed } from "../color.ts";
import { blend, graded, tag } from "../drawn/svg.ts";
import type { Arms } from "./blazon.ts";
import { boxOf, partsOf, put } from "./draw.ts";

/** How large the banner is, and how high the shield on it. */
const [WIDE, HIGH, SHIELD] = [640, 360, 300];

/** How far apart the charges behind the shield are, across and down, and half of their size. */
const [ACROSS, DOWN, SIZE] = [128, 90, 24];

/** The banner of a coat of arms, as an SVG that is a picture of its own. */
export function bannerOf(arms: Arms): string {
    const { charge, colours, metal, shades } = arms;
    const { wide, high } = boxOf(arms);
    const { defs, shield } = partsOf(arms);
    const lit = (l: number) => changed(shades[colours[0]], ({ l: own, c }) => ({ l: Math.min(l, own), c: c * 0.9 }));
    const scale = SHIELD / high;
    const [left, top] = [(WIDE - wide * scale) / 2, (HIGH - SHIELD) / 2];
    const strewn = Array.from({ length: 5 * 6 }, (_, nth) => {
        const [row, column] = [Math.floor(nth / 6), nth % 6];
        return put(charge, { at: [(column + (row % 2) / 2) * ACROSS, row * DOWN], size: SIZE });
    });
    const all = [
        tag("defs", {}, graded("ground", blend(lit(0.36), lit(0.27))) + defs),
        tag("rect", { width: WIDE, height: HIGH, fill: "url(#ground)" }),
        tag("g", { fill: shades[metal], opacity: 0.14 }, strewn.join("")),
        tag("g", { transform: `translate(${left} ${top}) scale(${scale})` }, shield),
    ];
    return `<svg xmlns='http://www.w3.org/2000/svg' width='${WIDE}' height='${HIGH}'>${all.join("")}</svg>`;
}
