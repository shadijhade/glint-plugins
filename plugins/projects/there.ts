// Finds out something about a folder that was seen before. One of them that has gone since doesn't stop all the others.

import { isForPerson, itemAt } from "glint";
import { type Found } from "./scan.ts";

/** What `look` finds out about the folder at a `path`, or why nobody can find that out. */
export async function findOut<Known>(
    { root, path }: Pick<Found, "root" | "path">,
    look: () => Promise<Known>,
): Promise<Known | "gone" | "unreadable"> {
    try {
        return await look();
    } catch (error) {
        // A drive that somebody has unplugged comes back, so nothing that was known of it may be forgotten.
        if (!isForPerson(error) || !(await itemAt(root.path))) throw error;
        return (await itemAt(path)) ? "unreadable" : "gone";
    }
}
