// Built-in smart recipes: Downloads Desk, Topic Clusters, Timeline Archive, Name Polish, Kind, Extension, Unbox, Spring Clean.

import type { Item } from "glint";
import { say } from "../words.ts";
import { polishName } from "./clean-name.ts";
import { clusterFiles } from "./clusters.ts";
import { broadKind, classifyFile, isUnfinishedOrTemp, KIND_FOLDERS } from "./kinds.ts";
import { isProtectedFile, sanitizeSegment } from "./safety.ts";
import type { FileKind, Proposal, RecipeId, RecipeOptions, Scope, TimelineStyle } from "./types.ts";

const MS_PER_DAY = 86_400_000;

/** Reuses the existing folder's capitalization when a matching top-level folder is already in `scope`. */
function matchExisting(relative: string, existing: ReadonlyMap<string, string>): string {
    const parts = relative.split("\\");
    const hit = existing.get(parts[0].toLowerCase());
    if (hit) parts[0] = hit;
    return parts.join("\\");
}

function yearMonthOf(date: Date): { year: string; month: string } {
    return {
        year: String(date.getFullYear()),
        month: String(date.getMonth() + 1).padStart(2, "0"),
    };
}

function ageDaysOf(date: Date, nowMs: number): number {
    return Math.max(0, (nowMs - date.getTime()) / MS_PER_DAY);
}

/** Computes proposals for the chosen built-in `recipe` over `scope`. */
export function runRecipe(
    recipe: RecipeId,
    scope: Scope,
    options: RecipeOptions,
    nowMs = Date.now(),
): Proposal[] {
    switch (recipe) {
        case "downloads":
            return downloadsDesk(scope, options, nowMs);
        case "clusters":
            return topicClusters(scope, options);
        case "timeline":
            return timelineArchive(scope, options, nowMs);
        case "polish":
            return namePolish(scope, options);
        case "kind":
            return byKind(scope);
        case "extension":
            return byExtension(scope);
        case "unbox":
            return unboxWrappers(scope);
        case "spring":
            return springClean(scope, options, nowMs);
    }
}

/** 1. Downloads Desk: understands screenshots, paperwork, installers, archives, media, code, and stale temp files. */
function downloadsDesk(scope: Scope, options: RecipeOptions, nowMs: number): Proposal[] {
    const proposals: Proposal[] = [];
    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        const kind = classifyFile(item);
        const age = ageDaysOf(item.modified, nowMs);

        if (kind === "unfinished") {
            if (!options.recycleTemp || age < 1) continue;
            proposals.push({
                id: `dl:${item.path}`,
                item,
                base: scope.base,
                action: "recycle",
                folder: "",
                toName: item.name,
                reason: say("Unfinished download or temp file"),
                source: "recipe",
            });
            continue;
        }

        const { year, month } = yearMonthOf(item.modified);
        let relative: string;
        if (kind === "screenshot") {
            relative = options.splitYear ? `Screenshots\\${year}-${month}` : "Screenshots";
        } else if (kind === "paperwork") {
            relative = options.splitYear ? `Paperwork\\${year}` : "Paperwork";
        } else {
            relative = KIND_FOLDERS[kind];
        }

        const folder = matchExisting(relative, scope.existingFolders);
        proposals.push({
            id: `dl:${item.path}`,
            item,
            base: scope.base,
            action: "move",
            folder,
            toName: item.name,
            reason: kindLabel(kind),
            source: "recipe",
        });
    }
    return proposals;
}

/** 2. Topic Clusters: groups loose files that share a project or subject prefix into clean folders. */
function topicClusters(scope: Scope, options: RecipeOptions): Proposal[] {
    const eligible = scope.files.filter((item) => !isProtectedFile(item.name) && !isUnfinishedOrTemp(item));
    const assignments = clusterFiles(eligible, scope.existingFolders, options.minClusterSize);
    return assignments.map(({ item, folder, topic }) => ({
        id: `cluster:${item.path}`,
        item,
        base: scope.base,
        action: "move",
        folder,
        toName: item.name,
        reason: say("Topic: {topic}", { topic }),
        source: "recipe",
    }));
}

/** 3. Timeline Archive: files items by year, month, or human age shelves (optionally keeping recent files loose). */
function timelineArchive(scope: Scope, options: RecipeOptions, nowMs: number): Proposal[] {
    const proposals: Proposal[] = [];
    const nowYear = new Date(nowMs).getFullYear();

    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        const age = ageDaysOf(item.modified, nowMs);
        if (options.olderThanDays > 0 && age < options.olderThanDays) continue;

        const relative = timelineFolder(item.modified, options.timelineStyle, age, nowYear);
        const folder = matchExisting(relative, scope.existingFolders);
        proposals.push({
            id: `time:${item.path}`,
            item,
            base: scope.base,
            action: "move",
            folder,
            toName: item.name,
            reason: timelineReason(options.timelineStyle, item.modified, age, nowYear),
            source: "recipe",
        });
    }
    return proposals;
}

function timelineFolder(date: Date, style: TimelineStyle, ageDays: number, nowYear: number): string {
    const { year, month } = yearMonthOf(date);
    switch (style) {
        case "yearFullMonth":
            return `${year}\\${year}-${month}`;
        case "yearMonth":
            return `${year}\\${month}`;
        case "year":
            return year;
        case "shelves":
            if (ageDays <= 7) return "This week";
            if (ageDays <= 30) return "This month";
            if (date.getFullYear() === nowYear) return "Earlier this year";
            return `Archive\\${year}`;
    }
}

function timelineReason(style: TimelineStyle, date: Date, ageDays: number, nowYear: number): string {
    if (style !== "shelves") return say("Modified in {year}", { year: String(date.getFullYear()) });
    if (ageDays <= 7) return say("Changed in the last 7 days");
    if (ageDays <= 30) return say("Changed in the last 30 days");
    if (date.getFullYear() === nowYear) return say("Earlier this year");
    return say("From {year}", { year: String(date.getFullYear()) });
}

/** 4. Name Polish: cleans URL encoding, copy chains, repeated extensions, casing, and optional date prefix. */
function namePolish(scope: Scope, options: RecipeOptions): Proposal[] {
    const proposals: Proposal[] = [];
    for (const item of scope.files) {
        const result = polishName(item, {
            caseStyle: options.caseStyle,
            addDatePrefix: options.addDatePrefix,
            stripCopyNumbers: options.stripCopyNumbers,
        });
        if (!result.changed) continue;
        proposals.push({
            id: `polish:${item.path}`,
            item,
            base: scope.base,
            action: "rename",
            folder: "",
            toName: result.name,
            reason: say("Cleaned name"),
            source: "recipe",
        });
    }
    return proposals;
}

/** 5. By Kind: groups files into broad categories (Pictures, Documents, Videos, Audio, Archives, …). */
function byKind(scope: Scope): Proposal[] {
    const proposals: Proposal[] = [];
    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        const kind = broadKind(item);
        const folder = matchExisting(KIND_FOLDERS[kind], scope.existingFolders);
        proposals.push({
            id: `kind:${item.path}`,
            item,
            base: scope.base,
            action: "move",
            folder,
            toName: item.name,
            reason: kindLabel(kind),
            source: "recipe",
        });
    }
    return proposals;
}

/** 6. By Extension: groups files into uppercase extension folders (PDF, PNG, ZIP, …). */
function byExtension(scope: Scope): Proposal[] {
    const proposals: Proposal[] = [];
    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        const raw = item.type ? item.type.toUpperCase() : "No extension";
        const segment = sanitizeSegment(raw) || "Other";
        const folder = matchExisting(segment, scope.existingFolders);
        proposals.push({
            id: `ext:${item.path}`,
            item,
            base: scope.base,
            action: "move",
            folder,
            toName: item.name,
            reason: item.type ? `.${item.type}` : say("No extension"),
            source: "recipe",
        });
    }
    return proposals;
}

/** 7. Unbox Wrappers: lifts lone files out of single-file wrapper subfolders and recycles the empty shells. */
function unboxWrappers(scope: Scope): Proposal[] {
    return scope.wrappers.map(({ wrapper, innerFile, depth }) => ({
        id: `unbox:${innerFile.path}`,
        item: innerFile,
        base: scope.base,
        action: "move",
        folder: "",
        toName: innerFile.name,
        reason: depth > 1
            ? say("Nested wrapper ({name})", { name: wrapper.name })
            : say("Single-file wrapper ({name})", { name: wrapper.name }),
        source: "recipe",
        extraRecycle: wrapper,
    }));
}

/** 8. Spring Clean: sweeps stale temp files, old installers, hash-verified duplicate copies, and empty folders. */
function springClean(scope: Scope, options: RecipeOptions, nowMs: number): Proposal[] {
    const proposals: Proposal[] = [];
    const seen = new Set<string>();
    const add = (item: Item, reason: string) => {
        if (seen.has(item.path)) return;
        seen.add(item.path);
        proposals.push({
            id: `spring:${item.path}`,
            item,
            base: scope.base,
            action: "recycle",
            folder: "",
            toName: item.name,
            reason,
            source: "recipe",
        });
    };

    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        const age = ageDaysOf(item.modified, nowMs);

        // Verified byte-identical numbered copy sitting next to its original.
        const original = scope.verifiedCopies.get(item.path);
        if (original) {
            add(item, say("Identical copy of {name}", { name: original.name }));
            continue;
        }

        // Unfinished downloads / OS temp junk older than 24 hours (leave active downloads alone).
        if (isUnfinishedOrTemp(item) && age >= 1) {
            add(item, say("Unfinished download or temp file"));
            continue;
        }

        // Old installers past the user's age threshold.
        if (classifyFile(item) === "installer" && age >= options.staleInstallerDays) {
            add(item, say("Installer older than {n} days", { n: Math.floor(age) }));
        }
    }

    for (const folder of scope.emptyFolders) {
        add(folder, say("Empty folder"));
    }

    return proposals;
}

/** Localized human label for a FileKind. */
export function kindLabel(kind: FileKind): string {
    switch (kind) {
        case "screenshot":
            return say("Screenshot");
        case "paperwork":
            return say("Paperwork");
        case "installer":
            return say("Installer");
        case "archive":
            return say("Archive");
        case "picture":
            return say("Picture");
        case "video":
            return say("Video");
        case "audio":
            return say("Audio");
        case "document":
            return say("Document");
        case "code":
            return say("Code & data");
        case "asset":
            return say("Asset");
        case "unfinished":
            return say("Unfinished or temp");
        case "other":
            return say("Other");
    }
}
