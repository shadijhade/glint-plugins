// Finds projects by their names for Ctrl+K, from what was kept of them. The disk isn't looked at.

import { type Found } from "glint";
import { from } from "./paths.ts";
import { keptProjects } from "./projects.ts";

/** Glint shows no more. */
const MOST = 20;

export async function search(text: string): Promise<Found[]> {
    const wanted = text.trim().toLowerCase();
    if (!wanted) return [];
    const projects = Object.entries(await keptProjects()).flatMap(([root, projects]) =>
        projects.map(({ path, worked }) => ({
            path,
            worked,
            rank: rankOf(from(root, path), from(path, path), wanted),
        })),
    );
    return projects
        .filter(({ rank }) => rank >= 0)
        .sort((one, other) => one.rank - other.rank || other.worked - one.worked)
        .slice(0, MOST)
        .map(({ path }) => ({ title: from(path, path), detail: path, open: path }));
}

/** How well a project matches what is `wanted`: 0 is best, and -1 not at all. Its folder can be that of a client. */
function rankOf(pathInRoot: string, name: string, wanted: string): number {
    const lower = name.toLowerCase();
    // "shop-api", "shop_api" and "ShopApi" have two words.
    const words = name.split(/[^\p{L}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u).map((word) => word.toLowerCase());
    return [
        lower === wanted,
        lower.startsWith(wanted),
        words.some((word) => word.startsWith(wanted)),
        lower.includes(wanted),
        pathInRoot.toLowerCase().includes(wanted),
    ].indexOf(true);
}
