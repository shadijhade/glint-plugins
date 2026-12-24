// What a coat of arms becomes behind the window and behind its head: the charge strewn all over, or the field, so large
// that the window is only a part of it.

import { HEAD, SCENE } from "../drawn/maker.ts";
import { drawing, tag } from "../drawn/svg.ts";
import type { Arms } from "./blazon.ts";
import { pathOf } from "./charges.ts";
import { put } from "./draw.ts";
import { ordinaryOf, partOf } from "./fields.ts";

/** The charge once, to be put in many places. */
const once = ({ charge }: Arms): string => tag("defs", {}, tag("path", { id: charge, d: pathOf(charge) }));

/** A tile strewn with the charge, which heralds call semé. */
export function strewnOf(arms: Arms): string {
    const [side, size] = [72, 9.5];
    const all = [side / 4, (side * 3) / 4].map((at) => put(arms.charge, { at: [at, at], size }));
    return drawing(side, side, once(arms), tag("g", { fill: "@color" }, all.join("")));
}

/** A strip strewn with the charge, for the end of the head. There is less and less of it toward the folder's name. */
export function stripOf(arms: Arms): string {
    const [high, step, size, count] = [120, 60, 15, 9];
    const all = Array.from({ length: count }, (_, nth) => {
        const opacity = (((nth + 1) / count) ** 2).toFixed(2);
        const downs = nth % 2 ? [0, high / 2, high] : [high / 4, (high * 3) / 4];
        return downs.map((down) => put(arms.charge, { at: [(nth + 0.5) * step, down], size }, { opacity })).join("");
    });
    return drawing(count * step, high, once(arms), tag("g", { fill: "@color" }, all.join("")));
}

/** A thick and a thin line along the foot of the head, as under the name of a newspaper. */
export function rulesOf(): string {
    const { wide, high } = HEAD;
    const rule = (y: number, height: number) => tag("rect", { y, width: wide, height, fill: "@accent" });
    return drawing(wide, high, rule(high - 5, 1.8), rule(high - 2, 0.7));
}

/** The field as large as the window: its lines, or the charge alone where it has none. */
export function sceneOf(arms: Arms): string {
    const { wide, high } = SCENE;
    const lines = linesOf(arms);
    if (!lines) {
        const large = put(arms.charge, { at: [1180, 560], size: 520 }, { fill: "@accent", "fill-opacity": "0.08" });
        return drawing(wide, high, once(arms), large);
    }
    // The lines are those of a shield of 200, whose middle comes to that of the window.
    const transform = `translate(${wide / 2 - 500} ${high / 2 - 500}) scale(5)`;
    return drawing(wide, high, tag("path", { d: lines, fill: "@accent", "fill-opacity": 0.07, transform }));
}

/** The lines that go through the middle of the field, on one of 200. */
function linesOf({ field: { parted }, ordinary, edge }: Arms): string {
    const room = { high: 200, middle: 100 };
    if (parted) return partOf(parted, room, edge);
    if (!ordinary || ordinary.kind === "chief" || ordinary.kind === "bordure") return "";
    return ordinaryOf(ordinary.kind, room, edge, true);
}
