// What the tests of Picture Workshop share: Glint with some pictures, and what a test sees of one that was written.

import { startGlint, type Glint, type Page } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest">;

export function workshop(options: Options): Promise<Glint> {
    return startGlint({ plugin, manifest, ...options });
}

/** What a picture is made of. */
export interface Drawn {
    as: string;
    quality: number;
    /** The picture it began with. One of pixels has none. */
    file?: string;
    steps?: Step[];
}

/** One thing that was done to a picture, such as `{ resize: [32, 16] }`. */
interface Step {
    resize?: [width: number, height: number];
    on?: [width: number, height: number, color: string];
    put?: Put;
}

/** A picture that was put on another: where it is there, and how solid. */
type Put = [picture: Partial<Drawn>, x: number, y: number, solid: number];

/** The picture in a new file. */
export function drawn(glint: Glint, path: string): Drawn {
    return JSON.parse(glint.text(path));
}

/** All that was put on a picture, one after another. */
export function putOn({ steps = [] }: Drawn): Put[] {
    return steps.flatMap(({ put }) => (put ? [put] : []));
}

/** How many steps a picture has, with those of the pictures that are put over it. Glint refuses one with over 200. */
export function stepsOf({ steps = [] }: Partial<Drawn>): number {
    return steps.reduce((sum, { put }) => sum + 1 + (put ? stepsOf(put[0]) : 0), 0);
}

/** Waits for a `field` on a page that isn't done yet. It looks after each step, as in a test all of them come at once. */
export async function untilThereIs(field: string, page: Page): Promise<void> {
    for (let step = 0; step < 1_000 && !(field in page.fields); step += 1) await undefined;
}
