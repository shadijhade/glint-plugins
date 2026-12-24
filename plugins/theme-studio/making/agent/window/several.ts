// A few looks on one sheet, each as a small window with its number, to choose from.

import { box, filled, n } from "../../poster/look.ts";
import { say } from "../../poster/words.ts";

/** How many are side by side, how wide each is with the air before it, and how high its number is written. */
const [ACROSS, STEP, AIR, LINE] = [2, 624, 12, 26];

/** A window as it is drawn alone, how large it is, and what it is called. */
interface Window {
    readonly svg: string;
    readonly wide: number;
    readonly high: number;
    readonly name: string;
}

export function severalIn(windows: readonly Window[]): { svg: string; wide: number; high: number } {
    const [{ wide, high }] = windows;
    const across = STEP - AIR * 1.5;
    const down = (across * high) / wide;
    const rows = Math.ceil(windows.length / ACROSS);
    const all = { wide: STEP * ACROSS, high: Math.round(rows * (down + LINE + AIR) + AIR) };
    const drawn = windows.map(({ svg, name }, nth) => {
        const x = AIR + (nth % ACROSS) * (STEP - AIR / 2);
        const y = AIR + Math.floor(nth / ACROSS) * (down + LINE + AIR);
        const at = `x="${n(x)}" y="${n(y + LINE)}" width="${n(across)}" height="${n(down)}"`;
        // Each has names in it that the others have too.
        const own = svg.replace(/(\bid="|url\(#|href="#)/g, `$1w${nth}-`);
        const words = say(`${nth + 1}  ${name}`, x + 2, y + 18, { size: 15, color: "#ffffff", weight: 600 });
        return words + own.replace(/^<svg [^>]*?viewBox/, `<svg ${at} viewBox`);
    });
    const size = `width="${all.wide}" height="${all.high}" viewBox="0 0 ${all.wide} ${all.high}"`;
    const ground = box(0, 0, all.wide, all.high, 0, filled("#55585e"));
    return { ...all, svg: `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${ground}${drawn.join("")}</svg>` };
}
