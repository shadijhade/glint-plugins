// What the tests of Twins share: Glint with some files, and the days on which these were changed.

import { startGlint, type Glint } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest">;

export function startTwins(options: Options): Promise<Glint> {
    return startGlint({ plugin, manifest, ...options });
}

/** A file that was changed last on this `day` of January. */
export function file(data: string | Uint8Array, day = 1) {
    return { data, modified: Date.UTC(2026, 0, day) };
}

/** Waits until something `is` so, but no longer than some seconds. */
export async function until(is: () => boolean): Promise<void> {
    for (let turn = 0; !is(); turn += 1) {
        if (turn === 1_000) throw new Error(`It never came to this: ${is}`);
        await new Promise((done) => setTimeout(done, 2));
    }
}
