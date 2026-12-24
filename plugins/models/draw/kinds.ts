// Sorts the triangles of a shape by what they let through, as each kind is looked at in its own way.

import type { Numbers } from "../model/model.ts";
import type { Coat } from "./coats.ts";
import type { Shape } from "./scene.ts";

export interface Kinds {
    /** Those that let nothing through. Without this, it is all of them. */
    readonly solid?: Numbers;
    /** Those whose picture has holes, such as leaves. */
    readonly cut: Numbers;
    /** Those that one can see something through, such as glass. */
    readonly clear: Numbers;
}

const NONE: Numbers = new Uint32Array(0);

export function kindsOf({ triangles, numbers }: Shape, { surfaces, surfaceOf, colors }: Coat): Kinds {
    const isPlain = surfaces.every(({ isClear, cut }) => !isClear && cut === 0);
    if (isPlain && !colors?.some((color) => color !== 0 && color >>> 24 < 255)) return { cut: NONE, clear: NONE };
    const kinds: { solid: number[]; cut: number[]; clear: number[] } = { solid: [], cut: [], clear: [] };
    for (let number = 0; number < triangles.length / 3; number += 1) {
        const own = numbers ? numbers[number] : number;
        const { isClear, cut } = surfaces[surfaceOf ? surfaceOf[own] : 0];
        const color = colors?.[own * 3] ?? 0;
        const kind = isClear || (color !== 0 && color >>> 24 < 255) ? "clear" : cut > 0 ? "cut" : "solid";
        kinds[kind].push(number);
    }
    return {
        solid: Uint32Array.from(kinds.solid),
        cut: Uint32Array.from(kinds.cut),
        clear: Uint32Array.from(kinds.clear),
    };
}
