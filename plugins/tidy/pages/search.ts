// Ctrl+K search (`tidy ...`): jump directly to Tidy Desk or sweep any pinned desk folder.

import { folders, type Found } from "glint";
import { loadDesks, pathKey } from "../tidy/storage.ts";
import { say } from "../words.ts";
import { deskPlace } from "./desk.ts";
import { openWorkbench, recipeLabel } from "./tidy.ts";

/** Answers `tidy <query>` in Ctrl+K. */
export async function searchDesks(text: string): Promise<Found[]> {
    const query = text.trim().toLowerCase();
    const [desks, picked] = await Promise.all([loadDesks(), folders.all()]);
    const pickedByKey = new Map(picked.map((item) => [pathKey(item.path), item]));

    const results: Found[] = [];

    for (const desk of desks) {
        const haystack = `${desk.name} ${desk.path} ${desk.recipe}`.toLowerCase();
        if (query && !haystack.includes(query)) continue;
        const item = pickedByKey.get(pathKey(desk.path));
        const mode = desk.mode === "rules" ? say("Custom rules") : recipeLabel(desk.recipe);
        if (item) {
            results.push({
                title: say("Tidy {name}", { name: desk.name }),
                detail: `${mode} · ${desk.path}`,
                run: (stay) =>
                    openWorkbench(stay, {
                        items: [item],
                        initialRecipe: desk.recipe,
                        initialMode: desk.mode === "rules" ? "rules" : "recipes",
                        initialOptions: desk.options,
                    }),
            });
        } else {
            results.push({
                title: say("Tidy {name}", { name: desk.name }),
                detail: `${mode} · ${desk.path}`,
                open: desk.path,
            });
        }
    }

    if (!query || "tidy desk rules history".includes(query) || results.length === 0) {
        results.push({
            title: say("Open Tidy Desk"),
            detail: say("Manage saved folders, custom rules, and recent runs"),
            run: deskPlace,
        });
    }

    return results;
}
