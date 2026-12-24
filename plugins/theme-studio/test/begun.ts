// The studio in a Glint that isn't there, for the tests of its pages.

import type { LookOption, Theme } from "glint";
import { startGlint } from "glint/test";
import plugin from "../main.ts";
import { plain } from "../making/theme.ts";
import manifest from "../plugin.json" with { type: "json" };

/** Glint's window as it is in these tests, unless one says something else. */
interface Look {
    theme?: Theme;
    isDark?: boolean;
    saved?: readonly Theme[];
    shared?: readonly Theme[];
    wallpaper?: readonly string[];
    options?: readonly LookOption[];
    points?: readonly ({ label: string; options: string[] } | null)[];
}

/** Glint with the plugin, and its place opened at `tab`. */
export async function begun(look: Look = {}, tab?: string) {
    const stored = tab ? { tab } : {};
    const glint = await startGlint({ plugin, manifest, stored, look: { theme: plain(), isDark: false, ...look } });
    return { glint, page: await glint.place("Theme Studio") };
}
