// Safely collects target files, subfolders, wrapper folders, empty folders, and hash-verified duplicate copies.

import { isForPerson, itemAt, type Item } from "glint";
import { say } from "../words.ts";
import { originalNameOfCopy } from "./kinds.ts";
import { baseNameOf, isProtectedFile, isProtectedFolder, parentOf } from "./safety.ts";
import type { Scope, Skipped, WrapperCandidate } from "./types.ts";

/** Maximum file size hashed during Spring Clean duplicate-copy verification (128 MB). */
const MAX_HASH_BYTES = 128 * 1_048_576;

/** Maximum nesting depth inspected when detecting single-file wrapper folders for Unbox mode. */
const MAX_WRAPPER_DEPTH = 4;

/** Maximum subfolders inspected for empty/wrapper detection to keep opening a folder snappy. */
const MAX_SUBFOLDERS_INSPECTED = 200;

export interface CollectOptions {
    readonly includeHidden: boolean;
    readonly verifyCopies: boolean;
    readonly inspectSubfolders: boolean;
    readonly progress?: (text: string) => Promise<void>;
}

/**
 * Inspects `chosen` items (one folder, several folders, or selected files) and returns a structured `Scope`.
 */
export async function collectScope(chosen: readonly Item[], options: CollectOptions): Promise<Scope> {
    const files: Item[] = [];
    const subfolders: Item[] = [];
    const existingFolders = new Map<string, string>();
    const skipped: Skipped[] = [];
    const seenFiles = new Set<string>();

    const allFolders = chosen.every((item) => item.isFolder);
    const isSelection = !allFolders;
    const base = allFolders ? chosen[0].path : parentOf(chosen[0].path) || chosen[0].parent;
    const baseName = baseNameOf(base) || base;

    const addFile = (item: Item) => {
        if (item.isLink) {
            skipped.push({ item, why: say("Symbolic link or shortcut folder") });
            return;
        }
        if (item.isHidden && !options.includeHidden) {
            skipped.push({ item, why: say("Hidden file") });
            return;
        }
        const key = item.path.toLowerCase();
        if (seenFiles.has(key)) return;
        seenFiles.add(key);
        files.push(item);
    };

    if (allFolders) {
        for (const folder of chosen) {
            if (folder.isLink) {
                skipped.push({ item: folder, why: say("Symbolic link or shortcut folder") });
                continue;
            }
            let entries: Item[];
            try {
                entries = await folder.list();
            } catch (error) {
                if (!isForPerson(error)) throw error;
                skipped.push({ item: folder, why: error.message });
                continue;
            }
            for (const entry of entries) {
                if (entry.isFolder) {
                    if (entry.isLink) {
                        skipped.push({ item: entry, why: say("Symbolic link or shortcut folder") });
                        continue;
                    }
                    if (entry.isHidden && !options.includeHidden) continue;
                    subfolders.push(entry);
                    if (folder.path.toLowerCase() === base.toLowerCase()) {
                        existingFolders.set(entry.name.toLowerCase(), entry.name);
                    }
                } else {
                    addFile(entry);
                }
            }
        }
    } else {
        for (const item of chosen) {
            if (item.isFolder) {
                if (item.isLink) {
                    skipped.push({ item, why: say("Symbolic link or shortcut folder") });
                } else if (!item.isHidden || options.includeHidden) {
                    subfolders.push(item);
                    existingFolders.set(item.name.toLowerCase(), item.name);
                }
            } else {
                addFile(item);
            }
        }
        // Discover sibling folders in `base` so selected files reuse existing folder casing when possible.
        if (base) {
            try {
                const parentItem = await itemAt(base);
                if (parentItem && parentItem.isFolder) {
                    for (const sibling of await parentItem.list()) {
                        if (sibling.isFolder && !sibling.isLink) {
                            existingFolders.set(sibling.name.toLowerCase(), sibling.name);
                        }
                    }
                }
            } catch {
                // Reading siblings is optional; proceed with what was chosen.
            }
        }
    }

    const wrappers: WrapperCandidate[] = [];
    const emptyFolders: Item[] = [];
    if (options.inspectSubfolders && subfolders.length > 0) {
        const inspect = subfolders.slice(0, MAX_SUBFOLDERS_INSPECTED);
        for (const folder of inspect) {
            if (isProtectedFolder(folder.name)) continue;
            const probe = await inspectWrapperOrEmpty(folder, options.includeHidden);
            if (probe === "empty") {
                emptyFolders.push(folder);
            } else if (probe) {
                wrappers.push(probe);
            }
        }
    }

    const verifiedCopies = options.verifyCopies
        ? await findVerifiedCopies(files, options.progress)
        : new Map<string, Item>();

    return {
        base,
        baseName,
        isSelection,
        files,
        subfolders,
        existingFolders,
        wrappers,
        emptyFolders,
        verifiedCopies,
        skipped,
    };
}

/**
 * Inspects a subfolder shallowly to check whether it is completely empty or wraps a single nested file.
 */
async function inspectWrapperOrEmpty(
    root: Item,
    includeHidden: boolean,
): Promise<"empty" | WrapperCandidate | null> {
    let current = root;
    for (let depth = 1; depth <= MAX_WRAPPER_DEPTH; depth += 1) {
        let entries: Item[];
        try {
            entries = await current.list();
        } catch {
            return null;
        }
        if (entries.length === 0) {
            return depth === 1 ? "empty" : null;
        }
        // Never unbox folders containing hidden metadata/git folders unless hidden items are explicitly empty.
        const visible = includeHidden ? entries : entries.filter((entry) => !entry.isHidden);
        if (visible.length !== entries.length) return null;
        if (entries.length !== 1) return null;

        const [only] = entries;
        if (only.isLink) return null;
        if (!only.isFolder) {
            if (isProtectedFile(only.name)) return null;
            return { wrapper: root, innerFile: only, depth };
        }
        if (isProtectedFolder(only.name)) return null;
        current = only;
    }
    return null;
}

/**
 * Verifies browser/Explorer numbered copies (`report (1).pdf`, `notes - Copy.txt`) against the original file
 * sitting in the same folder using size pre-check + BLAKE3 `item.hash()`.
 */
async function findVerifiedCopies(
    files: readonly Item[],
    progress?: (text: string) => Promise<void>,
): Promise<Map<string, Item>> {
    const byFolderAndName = new Map<string, Item>();
    for (const file of files) {
        byFolderAndName.set(`${file.parent.toLowerCase()}\\${file.name.toLowerCase()}`, file);
    }

    const hashCache = new Map<string, string>();
    const hashOf = async (item: Item): Promise<string | null> => {
        const cached = hashCache.get(item.path);
        if (cached !== undefined) return cached;
        if (item.isOnline || item.size > MAX_HASH_BYTES) return null;
        try {
            const digest = await item.hash();
            hashCache.set(item.path, digest);
            return digest;
        } catch {
            return null;
        }
    };

    const verified = new Map<string, Item>();
    for (const file of files) {
        if (file.isOnline || file.size > MAX_HASH_BYTES) continue;
        const originalName = originalNameOfCopy(file);
        if (!originalName) continue;

        let original = byFolderAndName.get(`${file.parent.toLowerCase()}\\${originalName.toLowerCase()}`);
        if (!original) {
            try {
                const sibling = await itemAt(file.beside(originalName));
                if (sibling && !sibling.isFolder && !sibling.isLink) original = sibling;
            } catch {
                // Without permission or missing original, leave untouched.
            }
        }
        if (!original || original.size !== file.size || original.path.toLowerCase() === file.path.toLowerCase()) {
            continue;
        }
        if (progress) await progress(say("Comparing {name}", { name: file.name }));
        // Skip hard links pointing to the exact same underlying file.
        try {
            const [copyId, origId] = await Promise.all([file.identity(), original.identity()]);
            if (copyId.id === origId.id) continue;
        } catch {
            // Fall through to hash comparison when identity isn't available.
        }
        const [copyHash, origHash] = await Promise.all([hashOf(file), hashOf(original)]);
        if (copyHash && origHash && copyHash === origHash) {
            verified.set(file.path, original);
        }
    }
    return verified;
}
