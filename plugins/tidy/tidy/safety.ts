// Filename and path safety checks that mirror Glint's own plan guardrails.

import type { Item } from "glint";

/** Names that Windows does not allow for any file or folder. */
const INVALID_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** Extensions that Windows executes or loads directly. No rename may turn a non-program into one. */
const EXECUTABLE_EXT = /\.(exe|dll|com|scr|cpl|pif|lnk|url|sys|bat|chm|cmd|hta|jar|js|msc|msi|msix|ps1|reg|vbs|wsf)$/i;

/** Special files read automatically by Windows or coding agents. */
const PROTECTED_NAME = /^(autorun\.inf|desktop\.ini|\.claude|\.env|\.gemini|\.mcp\.json|\.opencode|opencode\.jsonc?)$/i;

/** Folders that Tidy never unboxes, empties, or rearranges inside. */
const PROTECTED_FOLDERS = new Set([".git", ".hg", ".svn", ".vs", ".vscode", ".idea", "node_modules", "__pycache__"]);

/** Maximum folder nesting depth Tidy will propose under a base folder (Glint allows 10). */
export const MAX_FOLDER_DEPTH = 8;

/** Extracts the lowercase extension without a leading dot, or "" when there is none. */
export function extensionOf(name: string): string {
    const dot = name.lastIndexOf(".");
    return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Extracts the stem of a filename (everything before the last dot, or the whole name if dotfile/no dot). */
export function stemOf(name: string): string {
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(0, dot) : name;
}

/** Whether `name` is a valid Windows file or folder name. */
export function isValidName(name: string): boolean {
    if (!name || name.length > 220) return false;
    if (name === "." || name === "..") return false;
    if (INVALID_CHARS.test(name)) return false;
    if (name.endsWith(".") || name.endsWith(" ")) return false;
    if (RESERVED_NAME.test(name)) return false;
    return true;
}

/** Whether renaming a file from `oldName` to `newName` would turn a non-program into a program/script. */
export function becomesProgram(oldName: string, newName: string): boolean {
    const isNow = EXECUTABLE_EXT.test(newName);
    if (!isNow) return false;
    const was = EXECUTABLE_EXT.test(oldName);
    return !(was && extensionOf(oldName) === extensionOf(newName));
}

/** Whether `name` is a protected Windows or agent configuration filename. */
export function isProtectedFile(name: string): boolean {
    return PROTECTED_NAME.test(name);
}

/** Whether a folder name belongs to version control or tooling that Tidy should leave untouched. */
export function isProtectedFolder(name: string): boolean {
    return PROTECTED_FOLDERS.has(name.toLowerCase());
}

/**
 * Validates a proposed new filename for `item`.
 * Returns either `{ ok: true, name }` or `{ ok: false, why }` (always preserving the extension when omitted).
 */
export function validateRename(
    item: Pick<Item, "name" | "type" | "isFolder">,
    raw: string,
): { ok: true; name: string } | { ok: false; why: string } {
    const trimmed = raw.trim().replace(/[.\s]+$/, "");
    if (!trimmed) return { ok: false, why: "The new name is empty" };
    if (trimmed.includes("\\") || trimmed.includes("/")) {
        return { ok: false, why: "A file name cannot contain folder slashes" };
    }

    let name = trimmed;
    if (!item.isFolder && item.type) {
        const proposedExt = extensionOf(name);
        if (!proposedExt) {
            name = `${name}.${item.type}`;
        } else if (proposedExt !== item.type.toLowerCase()) {
            // Preserve the real file type unless it's a harmless casing change or jpeg/jpg alias.
            const isJpgAlias =
                (proposedExt === "jpg" && item.type === "jpeg") || (proposedExt === "jpeg" && item.type === "jpg");
            if (!isJpgAlias) {
                return { ok: false, why: `Keep the original .${item.type} extension` };
            }
        }
    }

    if (!isValidName(name)) return { ok: false, why: `"${name}" is not a valid Windows file name` };
    if (!item.isFolder && becomesProgram(item.name, name)) {
        return { ok: false, why: "Cannot rename a file into a program or script" };
    }
    if (isProtectedFile(name) && !isProtectedFile(item.name)) {
        return { ok: false, why: `"${name}" is a protected system or agent file name` };
    }
    return { ok: true, name };
}

/**
 * Validates and normalizes a relative subfolder path (such as "Paperwork/2026" -> "Paperwork\\2026").
 * Rejects drive prefixes, `..` traversal, illegal segments, protected names, and excessive depth.
 */
export function validateRelativeFolder(raw: string): { ok: true; folder: string } | { ok: false; why: string } {
    const cleaned = raw.trim().replaceAll("/", "\\").replace(/^\\+|\\+$/g, "");
    if (!cleaned) return { ok: true, folder: "" };
    if (/^[a-zA-Z]:/.test(cleaned) || cleaned.startsWith("\\\\")) {
        return { ok: false, why: "Use a relative folder path inside this folder, not a drive path" };
    }
    const parts = cleaned.split("\\").filter((part) => part.length > 0);
    if (parts.length > MAX_FOLDER_DEPTH) {
        return { ok: false, why: `Folder nesting is deeper than ${MAX_FOLDER_DEPTH} levels` };
    }
    for (const part of parts) {
        if (part === "." || part === "..") {
            return { ok: false, why: "Folder path cannot step outside this folder" };
        }
        if (!isValidName(part)) {
            return { ok: false, why: `"${part}" is not a valid Windows folder name` };
        }
        if (isProtectedFile(part)) {
            return { ok: false, why: `"${part}" is a protected name` };
        }
    }
    return { ok: true, folder: parts.join("\\") };
}

/** Turns an arbitrary text label (like a detected topic) into a safe Windows folder segment. */
export function sanitizeSegment(raw: string): string {
    const stripped = raw
        .replace(INVALID_CHARS, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[. ]+$/, "");
    if (!stripped || stripped === "." || stripped === ".." || RESERVED_NAME.test(stripped)) return "";
    return stripped.slice(0, 64);
}

/** Joins a base path and a relative folder path cleanly with Windows backslashes. */
export function joinPath(base: string, relative: string): string {
    const root = base.replace(/[\\/]+$/, "");
    const tail = relative.replaceAll("/", "\\").replace(/^\\+|\\+$/g, "");
    return tail ? `${root}\\${tail}` : root;
}

/** Whether `path` equals `folder` or is inside `folder` (case-insensitive Windows path comparison). */
export function isSameOrInside(path: string, folder: string): boolean {
    const a = path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
    const b = folder.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
    return a === b || a.startsWith(`${b}\\`);
}

/** Parent folder of a Windows path, or "" for a root drive. */
export function parentOf(path: string): string {
    const clean = path.replaceAll("/", "\\").replace(/\\+$/, "");
    const slash = clean.lastIndexOf("\\");
    if (slash <= 0) return "";
    const head = clean.slice(0, slash);
    return /^[a-zA-Z]:$/.test(head) ? `${head}\\` : head;
}

/** Final name segment of a Windows path. */
export function baseNameOf(path: string): string {
    const clean = path.replaceAll("/", "\\").replace(/\\+$/, "");
    const slash = clean.lastIndexOf("\\");
    return slash >= 0 ? clean.slice(slash + 1) : clean;
}
