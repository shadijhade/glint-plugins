// Custom rule engine: condition matching, safe template expansion, starter rules, and JSON import/export.

import type { Item } from "glint";
import { say } from "../words.ts";
import { applyCaseStyle, cleanStemOf, isoDateOf } from "./clean-name.ts";
import { classifyFile, KIND_FOLDERS } from "./kinds.ts";
import {
    baseNameOf,
    isProtectedFile,
    sanitizeSegment,
    validateRelativeFolder,
    validateRename,
} from "./safety.ts";
import type { ActionKind, CustomRule, FileKind, Proposal, RuleCondition, Scope } from "./types.ts";

const MS_PER_DAY = 86_400_000;
const BYTES_PER_MB = 1_048_576;

const VALID_KINDS = new Set<string>([
    "any", "screenshot", "paperwork", "installer", "archive", "picture", "video", "audio", "document", "code",
    "asset", "unfinished", "other",
]);

const VALID_ACTIONS = new Set<ActionKind>(["move", "rename", "both", "recycle"]);

/** Matches `name` against a user pattern: `/regex/flags`, wildcard (`*`, `?`), or case-insensitive substring. */
export function matchesNamePattern(name: string, rawPattern: string): boolean {
    const pattern = rawPattern.trim();
    if (!pattern) return true;
    const regexMatch = /^\/(.+)\/([a-z]*)$/.exec(pattern);
    if (regexMatch) {
        try {
            const flags = regexMatch[2].replace(/[^imsu]/g, "");
            return new RegExp(regexMatch[1], flags).test(name);
        } catch {
            return false;
        }
    }
    if (pattern.includes("*") || pattern.includes("?")) {
        const escaped = pattern
            .replace(/[.+^${}()|[\]\\]/g, "\\$&")
            .replaceAll("*", ".*")
            .replaceAll("?", ".");
        return new RegExp(`^${escaped}$`, "i").test(name);
    }
    return name.toLowerCase().includes(pattern.toLowerCase());
}

/** Whether `item` satisfies every active condition in `when`. */
export function matchesCondition(item: Item, when: RuleCondition, nowMs = Date.now()): boolean {
    if (when.kind && when.kind !== "any") {
        if (classifyFile(item) !== when.kind) return false;
    }
    if (when.extensions && when.extensions.length > 0) {
        const wanted = when.extensions.map((ext) => ext.trim().replace(/^\./, "").toLowerCase()).filter(Boolean);
        if (wanted.length > 0 && !wanted.includes(item.type.toLowerCase())) return false;
    }
    if (when.nameMatch && !matchesNamePattern(item.name, when.nameMatch)) {
        return false;
    }
    const ageDays = Math.max(0, (nowMs - item.modified.getTime()) / MS_PER_DAY);
    if (when.minAgeDays !== undefined && ageDays < when.minAgeDays) return false;
    if (when.maxAgeDays !== undefined && ageDays > when.maxAgeDays) return false;

    const sizeMb = item.size / BYTES_PER_MB;
    if (when.minSizeMb !== undefined && sizeMb < when.minSizeMb) return false;
    if (when.maxSizeMb !== undefined && sizeMb > when.maxSizeMb) return false;

    return true;
}

/** Expands template tokens (`{year}`, `{month}`, `{day}`, `{date}`, `{kind}`, `{ext}`, `{stem}`, `{clean}`, …). */
export function expandTemplate(template: string, item: Item, base: string): string {
    const date = item.modified;
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const kind = classifyFile(item);
    const clean = cleanStemOf(item, false);
    const parent = sanitizeSegment(baseNameOf(base)) || "Folder";
    const tokens: Record<string, string> = {
        year,
        month,
        day,
        date: isoDateOf(date),
        kind: KIND_FOLDERS[kind],
        ext: item.type ? item.type.toUpperCase() : "Other",
        stem: item.stem,
        clean,
        lower: clean.toLowerCase(),
        kebab: applyCaseStyle(clean, "kebab"),
        snake: applyCaseStyle(clean, "snake"),
        title: applyCaseStyle(clean, "title"),
        parent,
    };
    return template.replace(/\{([a-z]+)\}/gi, (whole, key: string) => {
        const replacement = tokens[key.toLowerCase()];
        return replacement !== undefined ? replacement : whole;
    });
}

/** Reuses the casing of an existing folder segment if one already exists in `existingFolders`. */
function matchExistingRoot(folder: string, existingFolders: ReadonlyMap<string, string>): string {
    const parts = folder.split("\\");
    const hit = existingFolders.get(parts[0].toLowerCase());
    if (hit) parts[0] = hit;
    return parts.join("\\");
}

/** Evaluates enabled `rules` in priority order (first match wins) over `scope.files`. */
export function applyCustomRules(
    scope: Scope,
    rules: readonly CustomRule[],
    nowMs = Date.now(),
): { proposals: Proposal[]; hits: Map<string, number> } {
    const enabled = rules.filter((rule) => rule.enabled);
    const proposals: Proposal[] = [];
    const hits = new Map<string, number>();

    for (const item of scope.files) {
        if (isProtectedFile(item.name)) continue;
        for (const rule of enabled) {
            if (!matchesCondition(item, rule.when, nowMs)) continue;
            const proposal = buildRuleProposal(item, scope, rule);
            if (!proposal) continue;
            proposals.push(proposal);
            hits.set(rule.id, (hits.get(rule.id) ?? 0) + 1);
            break;
        }
    }
    return { proposals, hits };
}

function buildRuleProposal(item: Item, scope: Scope, rule: CustomRule): Proposal | null {
    const { kind, folder: rawFolder = "", rename: rawRename = "" } = rule.then;

    if (kind === "recycle") {
        return {
            id: `rule:${rule.id}:${item.path}`,
            item,
            base: scope.base,
            action: "recycle",
            folder: "",
            toName: item.name,
            reason: rule.name,
            source: "rule",
        };
    }

    let folder = "";
    if (kind === "move" || kind === "both") {
        const expanded = expandTemplate(rawFolder, item, scope.base);
        const checked = validateRelativeFolder(expanded);
        if (!checked.ok || !checked.folder) return null;
        folder = matchExistingRoot(checked.folder, scope.existingFolders);
    }

    let toName = item.name;
    if (kind === "rename" || kind === "both") {
        const expanded = expandTemplate(rawRename, item, scope.base);
        const checked = validateRename(item, expanded);
        if (!checked.ok) return null;
        toName = checked.name;
    }

    const moves = folder !== "";
    const renames = toName !== item.name;
    if (!moves && !renames) return null;

    const action: ActionKind = moves && renames ? "both" : moves ? "move" : "rename";
    return {
        id: `rule:${rule.id}:${item.path}`,
        item,
        base: scope.base,
        action,
        folder,
        toName,
        reason: rule.name,
        source: "rule",
    };
}

/** Starter pack of practical rules a person can load with one click and customize. */
export function starterRules(): CustomRule[] {
    return [
        {
            id: "starter-invoices",
            name: say("Invoices & receipts by year"),
            enabled: true,
            when: { kind: "paperwork" },
            then: { kind: "both", folder: "Paperwork\\{year}", rename: "{date} {clean}" },
        },
        {
            id: "starter-screenshots",
            name: say("Screenshots by month"),
            enabled: true,
            when: { kind: "screenshot" },
            then: { kind: "move", folder: "Screenshots\\{year}-{month}" },
        },
        {
            id: "starter-old-installers",
            name: say("Recycle installers older than 30 days"),
            enabled: true,
            when: { kind: "installer", minAgeDays: 30 },
            then: { kind: "recycle" },
        },
        {
            id: "starter-archives",
            name: say("Archives to Archives"),
            enabled: true,
            when: { kind: "archive" },
            then: { kind: "move", folder: "Archives" },
        },
    ];
}

/** Serializes rules as clean, readable JSON for sharing or backup. */
export function exportRulesJson(rules: readonly CustomRule[]): string {
    return JSON.stringify({ tidyRules: 1, rules }, null, 2);
}

/** Parses and validates imported rules JSON, throwing a user-readable Error when invalid. */
export function parseRulesJson(raw: string): CustomRule[] {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error(say("That isn't valid JSON"));
    }
    const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { rules?: unknown }).rules)
          ? (parsed as { rules: unknown[] }).rules
          : null;
    if (!list) throw new Error(say("Expected a list of Tidy rules"));
    if (list.length > 200) throw new Error(say("A rule pack can have up to 200 rules"));

    const out: CustomRule[] = [];
    for (let at = 0; at < list.length; at += 1) {
        const entry = list[at];
        if (!entry || typeof entry !== "object") {
            throw new Error(say("Rule {n} is not an object", { n: at + 1 }));
        }
        const record = entry as Record<string, unknown>;
        const name = typeof record.name === "string" ? record.name.trim() : "";
        if (!name) throw new Error(say("Rule {n} has no name", { n: at + 1 }));

        const whenObj = (record.when && typeof record.when === "object" ? record.when : {}) as Record<string, unknown>;
        const kind = typeof whenObj.kind === "string" && VALID_KINDS.has(whenObj.kind)
            ? (whenObj.kind as FileKind | "any")
            : "any";
        const extensions = Array.isArray(whenObj.extensions)
            ? whenObj.extensions.filter((e): e is string => typeof e === "string" && e.trim() !== "")
            : undefined;
        const when: RuleCondition = {
            kind,
            ...(extensions && extensions.length > 0 ? { extensions } : {}),
            ...(typeof whenObj.nameMatch === "string" && whenObj.nameMatch.trim()
                ? { nameMatch: whenObj.nameMatch.trim() }
                : {}),
            ...(typeof whenObj.minAgeDays === "number" && Number.isFinite(whenObj.minAgeDays)
                ? { minAgeDays: Math.max(0, whenObj.minAgeDays) }
                : {}),
            ...(typeof whenObj.maxAgeDays === "number" && Number.isFinite(whenObj.maxAgeDays)
                ? { maxAgeDays: Math.max(0, whenObj.maxAgeDays) }
                : {}),
            ...(typeof whenObj.minSizeMb === "number" && Number.isFinite(whenObj.minSizeMb)
                ? { minSizeMb: Math.max(0, whenObj.minSizeMb) }
                : {}),
            ...(typeof whenObj.maxSizeMb === "number" && Number.isFinite(whenObj.maxSizeMb)
                ? { maxSizeMb: Math.max(0, whenObj.maxSizeMb) }
                : {}),
        };

        const thenObj = (record.then && typeof record.then === "object" ? record.then : {}) as Record<string, unknown>;
        const actionKind = thenObj.kind as ActionKind;
        if (!VALID_ACTIONS.has(actionKind)) {
            throw new Error(say("Rule {n} has an unknown action", { n: at + 1 }));
        }
        const folder = typeof thenObj.folder === "string" ? thenObj.folder.trim() : "";
        const rename = typeof thenObj.rename === "string" ? thenObj.rename.trim() : "";
        if ((actionKind === "move" || actionKind === "both") && !folder) {
            throw new Error(say("Rule {n} needs a destination folder", { n: at + 1 }));
        }
        if ((actionKind === "rename" || actionKind === "both") && !rename) {
            throw new Error(say("Rule {n} needs a rename pattern", { n: at + 1 }));
        }

        const id =
            typeof record.id === "string" && record.id.trim()
                ? record.id.trim()
                : `rule-${Date.now()}-${at}`;
        out.push({
            id,
            name: name.slice(0, 80),
            enabled: record.enabled !== false,
            when,
            then: { kind: actionKind, ...(folder ? { folder } : {}), ...(rename ? { rename } : {}) },
        });
    }
    return out;
}
