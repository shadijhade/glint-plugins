// Draws a coat of arms: the whole shield, and its charge alone.

import { changed } from "../color.ts";
import { drawing, tag } from "../drawn/svg.ts";
import type { Arms, Band, Laid } from "./blazon.ts";
import { type Charge, pathOf } from "./charges.ts";
import { ordinaryOf, partOf, rowsOf } from "./fields.ts";
import { type Place, SHIELDS } from "./shields.ts";

/** How wide the rim of a shield is, and the dark line at each side of it. */
const RIM = { within: 6.5, line: 2, around: 3.5 };

/** How wide a border is. */
const BORDER = 25;

/** What has the second tincture in the field, as a path. */
function secondOf({ field: { parted, varied }, edge, shape }: Arms): string {
    if (parted) return partOf(parted, SHIELDS[shape], edge);
    return varied ? rowsOf(varied, SHIELDS[shape]) : "";
}

/** A charge in its place. */
export function put(charge: Charge, { at: [x, y], size, turn = 0 }: Place, says: Record<string, string> = {}): string {
    const scale = Math.round(size * 20) / 1000;
    const turned = turn ? ` rotate(${turn})` : "";
    const transform = `translate(${x} ${Math.round(y * 10) / 10})${turned} scale(${scale}) translate(-50 -50)`;
    return tag("use", { href: `#${charge}`, transform, ...says });
}

/** The charges of one kind. */
function drawnOn({ charge, places, tincture, on, isCountered }: Laid, { shades }: Arms): string {
    const all = places.map((place) => put(charge, place)).join("");
    if (!isCountered) return tag("g", { fill: shades[tincture] }, all);
    const [first, second] = on;
    const other = tag("g", { fill: shades[first], "clip-path": "url(#second)" }, all);
    return tag("g", { fill: shades[second] }, all) + other;
}

/** A band, a cross or a border. */
function bandOn({ kind, tincture, isWide }: Band, { shades, shape, edge }: Arms): string {
    const { outline } = SHIELDS[shape];
    if (kind !== "bordure") {
        return tag("path", { d: ordinaryOf(kind, SHIELDS[shape], edge, isWide), fill: shades[tincture] });
    }
    // Half of the line is outside the shield.
    return tag("path", { d: outline, fill: "none", stroke: shades[tincture], "stroke-width": 2 * BORDER });
}

/** How large the drawing of a shield is. */
export function boxOf({ shape }: Arms): { wide: number; high: number } {
    const { high, around } = SHIELDS[shape];
    return { wide: 200 + 2 * around, high: high + 2 * around };
}

/** A shield in parts, to be drawn alone or into something larger. */
export function partsOf(arms: Arms): { defs: string; shield: string } {
    const { shades, field, ordinary, charges, metal, colours, shape } = arms;
    const { outline, high, around } = SHIELDS[shape];
    const second = secondOf(arms);
    const dark = changed(shades[colours[0]], ({ l, c }) => ({ l: Math.min(0.22, l * 0.55), c: c * 0.55 }));
    const line = (color: string, wide: number) =>
        tag("path", { d: outline, fill: "none", stroke: color, "stroke-width": wide, "stroke-linejoin": "round" });
    const defs = [
        tag("clipPath", { id: "shield" }, tag("path", { d: outline })),
        charges.some(({ isCountered }) => isCountered) && tag("clipPath", { id: "second" }, tag("path", { d: second })),
        ...[...new Set(charges.map(({ charge }) => charge))].map((id) => tag("path", { id, d: pathOf(id) })),
    ];
    const within = [
        tag("path", { d: outline, fill: shades[field.tincture] }),
        second && tag("path", { d: second, fill: shades[field.second ?? field.tincture] }),
        ordinary && bandOn(ordinary, arms),
        ...charges.map((laid) => drawnOn(laid, arms)),
        // The right half lies in the shade, as if the shield had a fold.
        tag("path", { d: `M100 0H200V${high}H100z`, fill: "#000000", "fill-opacity": 0.08 }),
        line(dark, 2 * (RIM.within + RIM.line)),
        line(shades[metal], 2 * RIM.within),
    ];
    const shield =
        line(dark, 2 * RIM.around) + tag("g", { "clip-path": "url(#shield)" }, within.filter(Boolean).join(""));
    return {
        defs: defs.filter(Boolean).join(""),
        shield: tag("g", { transform: `translate(${around} ${around})` }, shield),
    };
}

/** The shield of a coat of arms, as an SVG. */
export function shieldOf(arms: Arms): string {
    const { wide, high } = boxOf(arms);
    const { defs, shield } = partsOf(arms);
    return drawing(wide, high, tag("defs", {}, defs), shield);
}

/** The charge of a coat of arms alone, as an SVG: in the color that Glint gives to what it is on, or in `color`. */
export const chargeOf = ({ charge }: Arms, color = "@color"): string =>
    drawing(100, 100, tag("path", { d: pathOf(charge), fill: color }));
