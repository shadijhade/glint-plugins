// Hygienic filename polishing: URL decoding, copy-chain removal, double extensions, casing, and date prefixes.

import type { Item } from "glint";
import { extensionOf, isProtectedFile, sanitizeSegment, stemOf, validateRename } from "./safety.ts";
import type { CaseStyle } from "./types.ts";

/** Common acronyms preserved in uppercase during Title Case conversion. */
const ACRONYMS = new Set([
    "PDF", "PNG", "JPG", "SVG", "GIF", "CSV", "JSON", "YAML", "XML", "HTML", "CSS", "SQL", "API", "UI", "UX",
    "CV", "HR", "IT", "ID", "AI", "ML", "OS", "PC", "USB", "HD", "HDR", "FAQ", "Q1", "Q2", "Q3", "Q4", "LLC",
]);

/** Short connectors kept lowercase inside Title Case unless first or last. */
const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to"]);

/** Matches a date already present at the start of a stem (YYYY-MM-DD, YYYY_MM_DD, or YYYYMMDD). */
const LEADING_DATE = /^(?:19|20)\d{2}[-_.]?(?:0[1-9]|1[0-2])[-_.]?(?:0[1-9]|[12]\d|3[01])(?:[\s._-]|$)/;

/** Matches redundant copy markers ("Copy of ...", "... - Copy (2)"). */
const COPY_PREFIX = /^(?:copy(?:\s*\(\d+\))?\s+of\s+)+/i;
const COPY_DASH = /(?:\s*-\s*copy(?:\s*\(\d+\))?)+$/i;
const COPY_PAREN = /\s*\((\d{1,2})\)$/;

/** Decodes percent-encoded sequences such as `%20` without throwing on literal `%` signs. */
function safeDecodeUri(text: string): string {
    return text.replace(/(?:%[0-9a-fA-F]{2})+/g, (chunk) => {
        try {
            return decodeURIComponent(chunk);
        } catch {
            return chunk;
        }
    });
}

/** Formats a Date into `YYYY-MM-DD` in local time. */
export function isoDateOf(date: Date): string {
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

/** Applies a chosen casing style to a cleaned stem. */
export function applyCaseStyle(stem: string, style: CaseStyle): string {
    if (style === "keep") return stem;
    if (style === "lower") return stem.toLowerCase();
    if (style === "kebab") {
        return stem
            .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
            .toLowerCase()
            .replace(/[\s_]+/g, "-")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "");
    }
    if (style === "snake") {
        return stem
            .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
            .toLowerCase()
            .replace(/[\s-]+/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_|_$/g, "");
    }
    const words = stem.split(/\s+/).filter(Boolean);
    if (words.length === 0) return stem;
    if (style === "sentence") {
        return words
            .map((word, at) => {
                const upper = word.toUpperCase();
                if (ACRONYMS.has(upper)) return upper;
                if (at === 0) return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
                return word.toLowerCase();
            })
            .join(" ");
    }
    // Title Case
    return words
        .map((word, at) => {
            const upper = word.toUpperCase();
            if (ACRONYMS.has(upper)) return upper;
            const lower = word.toLowerCase();
            if (at > 0 && at < words.length - 1 && SMALL_WORDS.has(lower)) return lower;
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join(" ");
}

export interface PolishOptions {
    readonly caseStyle: CaseStyle;
    readonly addDatePrefix: boolean;
    readonly stripCopyNumbers: boolean;
}

/**
 * Produces a cleaned stem for `item` (used by both Name Polish and custom rule `{clean}` templates).
 */
export function cleanStemOf(item: Pick<Item, "name" | "stem" | "type" | "isFolder">, stripCopyNumbers = false): string {
    let stem = safeDecodeUri(item.stem);

    // Collapse repeated identical extension baked into the stem (such as "photo.jpg.jpg").
    if (!item.isFolder && item.type) {
        const suffix = `.${item.type}`;
        while (stem.toLowerCase().endsWith(suffix) && stem.length > suffix.length + 1) {
            stem = stem.slice(0, -suffix.length);
        }
    }

    // Remove ugly Explorer copy prefixes/suffixes.
    stem = stem.replace(COPY_PREFIX, "").replace(COPY_DASH, "");
    if (stripCopyNumbers) {
        stem = stem.replace(COPY_PAREN, "");
    }

    // Normalize repeated underscores/dashes/spaces without destroying ISO dates like 2026-12-28.
    stem = stem
        .replace(/_+/g, " ")
        .replace(/\s*-\s*-\s*/g, " - ")
        .replace(/\s{2,}/g, " ")
        .trim();

    return sanitizeSegment(stem) || item.stem;
}

/**
 * Computes a polished filename for `item` and returns `{ name, changed }` (with safety validation).
 */
export function polishName(
    item: Pick<Item, "name" | "stem" | "type" | "modified" | "isFolder">,
    options: PolishOptions,
): { name: string; changed: boolean } {
    if (isProtectedFile(item.name)) return { name: item.name, changed: false };
    let stem = cleanStemOf(item, options.stripCopyNumbers);
    stem = applyCaseStyle(stem, options.caseStyle);

    if (options.addDatePrefix && !LEADING_DATE.test(stem)) {
        stem = `${isoDateOf(item.modified)} ${stem}`;
    }

    const ext = item.isFolder ? "" : extensionOf(item.name);
    const candidate = ext ? `${stem}.${ext}` : stem;
    const checked = validateRename(item, candidate);
    if (!checked.ok) return { name: item.name, changed: false };
    // Treat pure extension-case changes on otherwise identical names as unchanged.
    const same =
        stemOf(checked.name) === stemOf(item.name) &&
        extensionOf(checked.name) === extensionOf(item.name) &&
        checked.name === item.name;
    return { name: checked.name, changed: !same };
}
