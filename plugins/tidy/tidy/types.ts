// Core data types shared across Tidy's organizing engine and pages.

import type { Item } from "glint";

export type FileKind =
    | "screenshot"
    | "paperwork"
    | "installer"
    | "archive"
    | "picture"
    | "video"
    | "audio"
    | "document"
    | "code"
    | "asset"
    | "unfinished"
    | "other";

export type RecipeId = "downloads" | "clusters" | "timeline" | "polish" | "kind" | "extension" | "unbox" | "spring";

export type TimelineStyle = "yearFullMonth" | "yearMonth" | "year" | "shelves";

export type CaseStyle = "keep" | "title" | "sentence" | "kebab" | "snake" | "lower";

export type ActionKind = "move" | "rename" | "both" | "recycle";

/** One proposed change for a file or folder. Nothing happens on disk until the person agrees in Glint's plan. */
export interface Proposal {
    readonly id: string;
    readonly item: Item;
    /** The root folder relative to which `folder` is resolved. */
    readonly base: string;
    readonly action: ActionKind;
    /** Relative destination folder under `base` (such as "Paperwork\\2026"), or "" when staying in place or recycling. */
    readonly folder: string;
    /** Target file or folder name (equals `item.name` when unchanged). */
    readonly toName: string;
    /** Short reason shown in the review table (rule name, topic cluster, duplicate match, or agent explanation). */
    readonly reason: string;
    readonly source: "recipe" | "rule" | "agent";
    /** Optional paired file that becomes empty after unboxing and should also be recycled. */
    readonly extraRecycle?: Item;
}

/** An item that Tidy left untouched, with the reason why. */
export interface Skipped {
    readonly item: Item;
    readonly why: string;
}

/** Options that fine-tune the built-in recipes. */
export interface RecipeOptions {
    timelineStyle: TimelineStyle;
    olderThanDays: number;
    caseStyle: CaseStyle;
    addDatePrefix: boolean;
    stripCopyNumbers: boolean;
    includeHidden: boolean;
    staleInstallerDays: number;
    minClusterSize: number;
    splitYear: boolean;
    recycleTemp: boolean;
}

export const DEFAULT_OPTIONS: RecipeOptions = {
    timelineStyle: "yearFullMonth",
    olderThanDays: 0,
    caseStyle: "keep",
    addDatePrefix: false,
    stripCopyNumbers: false,
    includeHidden: false,
    staleInstallerDays: 30,
    minClusterSize: 2,
    splitYear: true,
    recycleTemp: true,
};

/** Conditions of a user-defined custom rule. All specified fields must match. */
export interface RuleCondition {
    readonly kind?: FileKind | "any";
    readonly extensions?: readonly string[];
    readonly nameMatch?: string;
    readonly minAgeDays?: number;
    readonly maxAgeDays?: number;
    readonly minSizeMb?: number;
    readonly maxSizeMb?: number;
}

/** What a custom rule proposes when its conditions match. */
export interface RuleAction {
    readonly kind: ActionKind;
    readonly folder?: string;
    readonly rename?: string;
}

/** One reusable rule that the person can edit, toggle, reorder, and export. */
export interface CustomRule {
    readonly id: string;
    readonly name: string;
    readonly enabled: boolean;
    readonly when: RuleCondition;
    readonly then: RuleAction;
}

/** A folder pinned to the Tidy Desk in the sidebar with its saved organizing recipe. */
export interface DeskConfig {
    readonly path: string;
    readonly name: string;
    readonly mode: "recipe" | "rules";
    readonly recipe: RecipeId;
    readonly options?: Partial<RecipeOptions>;
    readonly lastRun?: string;
}

/** Summary of a completed Tidy run kept in local plugin storage. */
export interface RunRecord {
    readonly at: string;
    readonly folder: string;
    readonly label: string;
    readonly moved: number;
    readonly renamed: number;
    readonly recycled: number;
    readonly freedBytes: number;
}

/** Collected scope ready to be evaluated by recipes, rules, or an agent. */
export interface Scope {
    /** Base folder where new subfolders are created (first chosen folder, or common parent of chosen files). */
    readonly base: string;
    /** Friendly name of the base folder. */
    readonly baseName: string;
    /** Whether the person selected individual files rather than whole folders. */
    readonly isSelection: boolean;
    /** Files available to organize. */
    readonly files: readonly Item[];
    /** Direct subfolders inside the target folders (used for unboxing, empty checks, and existing-name reuse). */
    readonly subfolders: readonly Item[];
    /** Existing subfolder names in `base`, lowercase -> actual casing. */
    readonly existingFolders: ReadonlyMap<string, string>;
    /** Single-child wrapper candidates discovered for Unbox mode. */
    readonly wrappers: readonly WrapperCandidate[];
    /** Empty subfolders discovered for Spring Clean mode. */
    readonly emptyFolders: readonly Item[];
    /** Files matching a numbered copy pattern whose BLAKE3 hash equals their original beside them. */
    readonly verifiedCopies: ReadonlyMap<string, Item>;
    /** Items left out during collection (links, hidden files, unreadable folders). */
    readonly skipped: readonly Skipped[];
}

/** A cluttered wrapper folder that only contains a single file (possibly nested inside matching wrapper layers). */
export interface WrapperCandidate {
    /** Outermost wrapper folder directly inside `base`, to be recycled once the file moves out. */
    readonly wrapper: Item;
    /** The single inner file to move up into `base`. */
    readonly innerFile: Item;
    /** Relative display path inside `wrapper` (such as "report\\report.pdf"). */
    readonly depth: number;
}
