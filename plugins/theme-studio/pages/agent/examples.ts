// What one could ask an agent for. A press writes the words into the field, where they can be changed. In each language
// these are ideas of its own, and no translations.

import { say } from "../../words.ts";

/** A wish, and what it is called on its button. */
export interface Example {
    readonly name: string;
    readonly wish: string;
}

export const examples = (): readonly Example[] => [
    {
        name: say("Harbor at night"),
        wish: say("A small harbor at night: ink-blue water, warm windows, one green lamp at the end of the pier"),
    },
    {
        name: say("Grandmother's kitchen"),
        wish: say("My grandmother's kitchen on a summer morning: blue and white tiles, lemons, a lace curtain"),
    },
    {
        name: say("Neon in the rain"),
        wish: say("A narrow street in the rain, long after midnight: pink and turquoise neon on wet asphalt"),
    },
    {
        name: say("Station on the moon"),
        wish: say("A small station on the moon: white panels, thin orange lines, the earth low over the horizon"),
    },
];
