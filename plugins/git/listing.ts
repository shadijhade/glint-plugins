// The changes at what the person chose, as a page lists them.

import { ask } from "./git.ts";
import { type Repository } from "./repository.ts";
import { type Change, type Group, type Status } from "./status.ts";

export interface Listing {
    changes: Change[];
    /** How many changes there are in other places of the repository. */
    elsewhere: number;
    /** The new folders that are left out, as each of them is a repository of its own. */
    inner: string[];
}

const ORDER: readonly Group[] = ["conflict", "staged", "changed", "new"];

/**
 * The changes at the `paths`, group by group. A new folder is one change with all its files, unless it is among those that
 * are `opened`: then each file is one.
 */
export async function listChanges(
    { root }: Repository,
    { changes }: Status,
    paths: readonly string[],
    opened: ReadonlySet<string> = new Set(),
): Promise<Listing> {
    const isChosen = (path: string) => paths.some((one) => !one || path === one || path.startsWith(`${one}/`));
    const hasFolders = changes.some(({ path }) => path.endsWith("/"));
    const news = hasFolders ? (await ask(root, ["ls-files", "-z", "--others", "--exclude-standard"])).split("\0") : [];
    const listing: Listing = { changes: [], elsewhere: 0, inner: [] };
    // A file that was moved from there can have changed after that, too.
    const moved = new Set(changes.filter(({ from }) => from && isChosen(from)).map(({ path }) => path));
    for (const change of changes) {
        const { path } = change;
        const isWhole = isChosen(path) || moved.has(path);
        if (!path.endsWith("/")) {
            if (isWhole) listing.changes.push(change);
            else listing.elsewhere += 1;
            continue;
        }
        const inside = news.filter((file) => file.startsWith(path) && isChosen(file));
        // Of a repository in this one, Git says only where it is.
        const files = inside.filter((file) => !file.endsWith("/"));
        listing.inner.push(...inside.filter((file) => file.endsWith("/")));
        if (!inside.length) listing.elsewhere += 1;
        else if (isWhole && !opened.has(path)) listing.changes.push(...(files.length ? [{ ...change, files }] : []));
        else for (const file of files) listing.changes.push({ ...change, path: file });
    }
    listing.changes.sort((one, other) => ORDER.indexOf(one.group) - ORDER.indexOf(other.group));
    return listing;
}
