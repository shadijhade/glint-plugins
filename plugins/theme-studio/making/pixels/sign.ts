// Signs that chance draws: a creature or an ornament.

import { dice } from "../chance.ts";
import { creature } from "./creature.ts";
import { ornament } from "./ornament.ts";
import { type Ink, inkAt, outlined, type Pad, padOf } from "./pad.ts";

/** What the eyes and the mouth are painted in until it is known how they can be seen. */
const FACE = "face";

/**
 * A little creature or an ornament by chance, with 16 cells to a side and the same on the left as on the right. The
 * first of `inks` is for its outline and its eyes, and chance deals out the others.
 */
export function chanceSign(seed: number, inks: readonly Ink[]): Pad {
    const chance = dice(seed);
    const [line = "@text", ...others] = inks;
    const [skin = line, mark = skin, spark = mark] = chance.mixed(others);
    // An ornament lives by its rings, so it needs two inks besides the outline.
    const draw = others.length > 1 && chance.does(0.3) ? ornament : creature;
    const sign = outlined(draw(chance, { line: FACE, skin, mark, spark }), line);
    // On a skin that is like the outline, the eyes and the mouth are holes.
    const face = skin === line ? undefined : line;
    return padOf(sign.size, (x, y) => {
        const ink = inkAt(sign, x, y);
        return ink === FACE ? face : ink;
    });
}
