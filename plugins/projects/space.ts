// Measures what the tools of projects can make again. What Git keeps isn't among that: somebody wanted it to stay.

import { type Item } from "glint";
import { keptIn } from "./repository.ts";
import { type Build, type Found } from "./scan.ts";
import { findOut } from "./there.ts";

/** What one tool can make again in a project. */
export interface Spare {
    /** The project's folder, and the folder that it was found below. */
    path: string;
    root: Item;
    /** The tool. */
    by: string;
    /** What isn't gone yet. */
    folders: { item: Item; size: number }[];
    /** When a file of the project or one of these folders was changed last, in milliseconds since 1970. */
    changed: number;
    /** Whether that is more than a month ago. */
    isOld: boolean;
}

export interface Space {
    spares: Spare[];
    /** The projects with something of which nobody can tell whether Git keeps it. */
    unsure: string[];
}

/** The space of several projects, and whether that is all there is. */
export interface Known extends Space {
    isAll: boolean;
    hasGit: boolean;
}

const MONTH = 30 * 24 * 60 * 60 * 1000;

export function sizeOf(spares: readonly Spare[]): number {
    return spares.flatMap(({ folders }) => folders).reduce((sum, { size }) => sum + size, 0);
}

/** Finds out what can go of a project. */
export async function measure({ root, path, worked, builds }: Found, hasGit: boolean): Promise<Space> {
    const space: Space = { spares: [], unsure: [] };
    const sure: Build[] = [];
    for (const [repositoryAt, some] of Map.groupBy(builds, ({ repositoryAt }) => repositoryAt)) {
        // Where none was seen, one can still begin above the folder that was looked through.
        const at = repositoryAt ?? path;
        const withoutGit = repositoryAt ? undefined : () => false;
        const isKept = hasGit ? await findOut({ root, path: at }, () => keptIn(at)) : withoutGit;
        if (isKept === "gone") continue;
        if (!isKept || isKept === "unreadable") {
            space.unsure = [path];
            continue;
        }
        // A folder that Git keeps nothing of can be that of a program, which somebody unpacked between their own.
        sure.push(...some.filter(({ item, isSure }) => !isKept(item.path) && (isSure || isKept(item.parent))));
    }
    for (const [by, some] of Map.groupBy(sure, ({ by }) => by)) {
        const folders = [];
        for (const { item } of some) folders.push({ item, size: await bytesIn(item, root) });
        const changed = Math.max(worked, ...some.map(({ item }) => item.modified.getTime()));
        const isOld = changed < Date.now() - MONTH;
        space.spares.push({ path, root, by, folders: folders.filter(({ size }) => size > 0), changed, isOld });
    }
    return space;
}

/** How many bytes are in a `folder`. A tool that is at work can have deleted it by now. */
async function bytesIn(folder: Item, root: Item): Promise<number> {
    const total = await findOut({ root, path: folder.path }, () => folder.total());
    return typeof total === "string" ? 0 : total.size;
}
