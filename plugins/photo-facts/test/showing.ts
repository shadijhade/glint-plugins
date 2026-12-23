// What “Photo facts…” shows of a photo that a test has made.

import { startGlint, type Page } from "glint/test";
import plugin from "../main.ts";
import type { Bytes } from "../photo/bytes.ts";
import manifest from "../plugin.json" with { type: "json" };

export const PHOTO = "C:\\Photos\\a.jpg";

/** The page of a photo that has these bytes. */
export async function pageOf(bytes: Bytes, path = PHOTO): Promise<Page> {
    const glint = await startGlint({ plugin, manifest, files: { [path]: bytes } });
    return glint.run("Photo facts…", path);
}

/** The facts on that page. */
export const factsOf = async (bytes: Bytes, path = PHOTO): Promise<Page["facts"]> => (await pageOf(bytes, path)).facts;
