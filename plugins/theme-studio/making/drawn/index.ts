// The drawings that the plugin makes itself: for behind the window, as a tile all over it, and for behind the folder's
// name.

import { bauhaus } from "./bauhaus.ts";
import { city } from "./city.ts";
import { dunes } from "./dunes.ts";
import { flow } from "./flow.ts";
import { glass } from "./glass.ts";
import { halftone } from "./halftone.ts";
import { hills } from "./hills.ts";
import { leaves } from "./leaves.ts";
import { lights } from "./lights.ts";
import type { Maker, Slider } from "./maker.ts";
import { metro } from "./metro.ts";
import { mountains } from "./mountains.ts";
import { within } from "./noise.ts";
import { orbits } from "./orbits.ts";
import { paper } from "./paper.ts";
import { paths } from "./paths.ts";
import { rain } from "./rain.ts";
import { reeds } from "./reeds.ts";
import { sand } from "./sand.ts";
import { stars } from "./stars.ts";
import { stitches } from "./stitches.ts";
import { terrazzo } from "./terrazzo.ts";
import { tiles } from "./tiles.ts";
import { waves } from "./waves.ts";
import { weave } from "./weave.ts";

export { dressed } from "./dressed.ts";
export type { Maker, Slider, Use } from "./maker.ts";

/** All that can be drawn: first light, landscapes and the sky, then a city and what is made by hand, then plain shapes. */
export const MAKERS: readonly Maker[] = [
    lights,
    mountains,
    hills,
    dunes,
    waves,
    reeds,
    leaves,
    rain,
    sand,
    stars,
    orbits,
    city,
    metro,
    tiles,
    glass,
    stitches,
    weave,
    terrazzo,
    paper,
    bauhaus,
    flow,
    paths,
    halftone,
].map(steady);

/** The values that the sliders of a maker begin with. */
export const usual = (maker: Maker): Record<string, number> =>
    Object.fromEntries(maker.sliders.map(({ id, usual }) => [id, usual]));

/** `maker`, and what isn't said of its sliders is as usual, and what is beyond their ends is at the end. */
function steady(maker: Maker): Maker {
    const valueOf = ({ least, most, usual, step = 1 }: Slider, value = usual) =>
        least + Math.round((within(value, least, most) - least) / step) * step;
    return {
        ...maker,
        draw({ use, seed, values }) {
            const all = maker.sliders.map((slider) => [slider.id, valueOf(slider, values[slider.id])]);
            return maker.draw({ use, seed, values: Object.fromEntries(all) });
        },
    };
}
