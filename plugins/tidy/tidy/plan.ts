// Translates reviewed proposals into Glint plan() steps and summarizes visual destination distribution.

import type { Step } from "glint";
import { say } from "../words.ts";
import { isSameOrInside, joinPath, parentOf } from "./safety.ts";
import type { Proposal } from "./types.ts";

export interface PlanSummary {
    readonly total: number;
    readonly moves: number;
    readonly renames: number;
    readonly both: number;
    readonly recycles: number;
    readonly freedBytes: number;
    readonly newFolders: readonly string[];
    readonly bars: readonly (readonly [string, number])[];
}

/** Destination group label shown as a table group header in the Tidy review workbench. */
export function groupLabelOf(proposal: Proposal): string {
    if (proposal.action === "recycle") return say("Recycle Bin");
    if (proposal.action === "rename") return say("Rename in place");
    if (proposal.extraRecycle) return say("Lift to this folder");
    return proposal.folder || say("This folder");
}

/** Summarizes a set of proposals into counts, reclaimed size, new folders to create, and bar-chart buckets. */
export function summarizeProposals(
    proposals: readonly Proposal[],
    existingFolders: ReadonlyMap<string, string>,
): PlanSummary {
    let moves = 0;
    let renames = 0;
    let both = 0;
    let recycles = 0;
    let freedBytes = 0;

    const bucketCounts = new Map<string, number>();
    const newFolderSet = new Map<string, string>();

    for (const proposal of proposals) {
        if (proposal.action === "move") moves += 1;
        else if (proposal.action === "rename") renames += 1;
        else if (proposal.action === "both") both += 1;
        else if (proposal.action === "recycle") {
            recycles += 1;
            freedBytes += proposal.item.size;
        }
        if (proposal.extraRecycle) {
            recycles += 1;
        }

        const bucket = groupLabelOf(proposal);
        bucketCounts.set(bucket, (bucketCounts.get(bucket) ?? 0) + 1);

        if ((proposal.action === "move" || proposal.action === "both") && proposal.folder) {
            const top = proposal.folder.split("\\")[0];
            if (!existingFolders.has(top.toLowerCase())) {
                newFolderSet.set(proposal.folder.toLowerCase(), proposal.folder);
            } else if (proposal.folder.includes("\\")) {
                newFolderSet.set(proposal.folder.toLowerCase(), proposal.folder);
            }
        }
    }

    const bars = [...bucketCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 12);

    return {
        total: proposals.length,
        moves,
        renames,
        both,
        recycles,
        freedBytes,
        newFolders: [...newFolderSet.values()].sort(),
        bars,
    };
}

/**
 * Converts reviewed `proposals` into ordered Glint `Step[]`.
 *
 * Ordering guarantees:
 * 1. All renames come first (so Glint's `Places` updates the item's name before moving it).
 * 2. Moves come second (including lifting files out of wrapper folders).
 * 3. Recycles come last (so wrapper folders are emptied before being recycled).
 */
export function buildPlanSteps(proposals: readonly Proposal[]): Step[] {
    const renames: Step[] = [];
    const moves: Step[] = [];
    const recycles: Step[] = [];
    const recycledPaths = new Set<string>();

    for (const proposal of proposals) {
        const { item, base, action, folder, toName, extraRecycle } = proposal;

        if (action === "recycle") {
            if (!recycledPaths.has(item.path.toLowerCase())) {
                recycledPaths.add(item.path.toLowerCase());
                recycles.push({ recycle: item });
            }
            continue;
        }

        if ((action === "rename" || action === "both") && toName !== item.name) {
            renames.push({ rename: item, to: toName });
        }

        if (action === "move" || action === "both") {
            const destination = joinPath(base, folder);
            const currentParent = parentOf(item.path);
            const alreadyThere = currentParent.toLowerCase() === destination.toLowerCase();
            if (!alreadyThere && !(item.isFolder && isSameOrInside(destination, item.path))) {
                moves.push({ move: item, to: destination });
            }
        }

        if (extraRecycle && !recycledPaths.has(extraRecycle.path.toLowerCase())) {
            recycledPaths.add(extraRecycle.path.toLowerCase());
            recycles.push({ recycle: extraRecycle });
        }
    }

    return [...renames, ...moves, ...recycles];
}
