// Font library intelligence: @font-face CSS generator, web/license auditor, and safe family organizer.

import type { Item, Step } from "glint";
import { say } from "../words.ts";
import type { FontClass, FontFormat, FontMetadata, LicenseKind } from "./types.ts";

export interface FontRecord {
    readonly item: Item;
    readonly meta: FontMetadata;
}

export type OrganizeLayout = "family" | "foundryFamily" | "licenseFamily" | "classFamily";

export interface FontMove {
    readonly item: Item;
    readonly base: string;
    readonly folder: string;
    readonly toName: string;
    readonly reason: string;
}

export interface AuditFinding {
    readonly item: Item;
    readonly meta: FontMetadata;
    readonly tone: "warn" | "info";
    readonly issue: string;
    readonly advice: string;
}

const INVALID_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** Human label for CSS weight values (100–900). */
export function weightName(weight: number): string {
    if (weight <= 150) return say("Thin");
    if (weight <= 250) return say("Extra Light");
    if (weight <= 350) return say("Light");
    if (weight <= 450) return say("Regular");
    if (weight <= 550) return say("Medium");
    if (weight <= 650) return say("Semi Bold");
    if (weight <= 750) return say("Bold");
    if (weight <= 850) return say("Extra Bold");
    return say("Black");
}

/** Human label for a detected license kind. */
export function licenseLabel(kind: LicenseKind): string {
    switch (kind) {
        case "ofl":
            return "SIL OFL";
        case "apache":
            return "Apache 2.0";
        case "mit":
            return "MIT";
        case "gpl":
            return "GPL";
        case "ubuntu":
            return "Ubuntu";
        case "commercial":
            return say("Commercial");
        case "unknown":
            return say("Unknown");
    }
}

/** Whether a font's license is a recognized free / open font license. */
export function isOpenLicense(kind: LicenseKind): boolean {
    return kind === "ofl" || kind === "apache" || kind === "mit" || kind === "gpl" || kind === "ubuntu";
}

/** Human label for a broad typography classification. */
export function classLabel(kind: FontClass): string {
    switch (kind) {
        case "sans":
            return say("Sans-serif");
        case "serif":
            return say("Serif");
        case "mono":
            return say("Monospace");
        case "display":
            return say("Display");
        case "script":
            return say("Script");
        case "symbol":
            return say("Symbol");
        case "other":
            return say("Other");
    }
}

function cssFormat(format: FontFormat): string {
    switch (format) {
        case "woff2":
            return "woff2";
        case "woff":
            return "woff";
        case "otf":
        case "otc":
            return "opentype";
        default:
            return "truetype";
    }
}

/** Builds clean, ready-to-use `@font-face` CSS for one or many fonts. */
export function buildFontFaceCss(records: readonly FontRecord[], urlPrefix = "./"): string {
    const blocks = records.map(({ item, meta }) => {
        const wghtAxis = meta.axes.find((a) => a.tag === "wght");
        const weightDecl = wghtAxis ? `${Math.round(wghtAxis.min)} ${Math.round(wghtAxis.max)}` : String(meta.weight);
        const styleDecl = meta.isItalic ? "italic" : "normal";
        const cleanFamily = meta.family.replaceAll('"', '\\"');
        const cleanFile = encodeURI(item.name);
        return [
            "@font-face {",
            `    font-family: "${cleanFamily}";`,
            `    src: url("${urlPrefix}${cleanFile}") format("${cssFormat(meta.format)}");`,
            `    font-weight: ${weightDecl};`,
            `    font-style: ${styleDecl};`,
            "    font-display: swap;",
            "}",
        ].join("\n");
    });
    return blocks.join("\n\n");
}

/** Audits a set of fonts for web weight, WOFF2 readiness, licensing, and duplicates. */
export function auditFonts(records: readonly FontRecord[]): AuditFinding[] {
    const findings: AuditFinding[] = [];
    const seenKeys = new Map<string, FontRecord>();
    const hasWoff2Family = new Set(
        records.filter(({ meta }) => meta.format === "woff2").map(({ meta }) => `${meta.family.toLowerCase()}|${meta.weight}|${meta.isItalic}`),
    );

    for (const record of records) {
        const { item, meta } = record;
        const sizeKb = Math.round(item.size / 1024);

        if (item.size > 250 * 1024 && (meta.format === "woff" || meta.format === "woff2")) {
            findings.push({
                item,
                meta,
                tone: "warn",
                issue: say("Large web font ({n} KB)", { n: sizeKb }),
                advice: say("Subset unused unicode ranges to cut page load time"),
            });
        }

        if ((meta.format === "ttf" || meta.format === "otf") && !hasWoff2Family.has(`${meta.family.toLowerCase()}|${meta.weight}|${meta.isItalic}`)) {
            findings.push({
                item,
                meta,
                tone: "info",
                issue: say("No WOFF2 companion"),
                advice: say("Convert to WOFF2 before shipping on the web (typically 40–65% smaller)"),
            });
        }

        if (meta.licenseKind === "commercial") {
            findings.push({
                item,
                meta,
                tone: "warn",
                issue: say("Commercial license"),
                advice: say("Verify web or app embedding rights before distributing"),
            });
        } else if (meta.licenseKind === "unknown") {
            findings.push({
                item,
                meta,
                tone: "info",
                issue: say("No license metadata"),
                advice: say("Check the font source to confirm redistribution terms"),
            });
        }

        const dupKey = `${meta.family.toLowerCase()}|${meta.subfamily.toLowerCase()}|${meta.format}`;
        const prev = seenKeys.get(dupKey);
        if (prev && prev.item.path !== item.path) {
            findings.push({
                item,
                meta,
                tone: "warn",
                issue: say("Duplicate face of {name}", { name: prev.item.name }),
                advice: say("Same family, style, and format already exists in this folder"),
            });
        } else {
            seenKeys.set(dupKey, record);
        }
    }
    return findings;
}

/** Sanitizes a font family/foundry/style string into a safe Windows file or folder segment. */
export function safeSegment(raw: string, fallback: string): string {
    const cleaned = raw
        .replace(INVALID_CHARS, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[. ]+$/, "");
    if (!cleaned || cleaned === "." || cleaned === ".." || RESERVED.test(cleaned)) return fallback;
    return cleaned.slice(0, 72);
}

/** Computes safe folder-sort and optional rename steps for organizing a set of font files. */
export function planFontOrganization(
    records: readonly FontRecord[],
    base: string,
    layout: OrganizeLayout,
    renameClean: boolean,
): FontMove[] {
    const moves: FontMove[] = [];
    const claimed = new Set<string>();
    const cleanBase = base.replace(/\\+$/, "");

    for (const { item, meta } of records) {
        const family = safeSegment(meta.family, "Unknown Family");
        const foundry = safeSegment(meta.foundry || "Unknown Foundry", "Unknown Foundry");
        const license = safeSegment(licenseLabel(meta.licenseKind), "Unknown");
        const cls = safeSegment(classLabel(meta.fontClass), "Other");

        let folder: string;
        if (layout === "foundryFamily") folder = `${foundry}\\${family}`;
        else if (layout === "licenseFamily") folder = `${license}\\${family}`;
        else if (layout === "classFamily") folder = `${cls}\\${family}`;
        else folder = family;

        const destDir = `${cleanBase}\\${folder}`;
        const alreadyInDir = item.parent.toLowerCase() === destDir.toLowerCase();

        const style = safeSegment(meta.subfamily || weightName(meta.weight), "Regular");
        const wantedStem = safeSegment(`${family} ${style}`, item.stem);
        let toName = renameClean && item.type ? `${wantedStem}.${item.type}` : item.name;

        // Avoid name collisions when multiple files map to the same destination (or same source folder during rename).
        const isClaimed = (name: string) =>
            claimed.has(`${destDir.toLowerCase()}\\${name.toLowerCase()}`) ||
            (name !== item.name && claimed.has(`${item.parent.toLowerCase()}\\${name.toLowerCase()}`));

        if (isClaimed(toName)) {
            const dot = toName.lastIndexOf(".");
            const stem = dot > 0 ? toName.slice(0, dot) : toName;
            const ext = dot > 0 ? toName.slice(dot) : "";
            let n = 2;
            while (isClaimed(`${stem} (${n})${ext}`)) n += 1;
            toName = `${stem} (${n})${ext}`;
        }
        claimed.add(`${destDir.toLowerCase()}\\${toName.toLowerCase()}`);
        if (toName !== item.name) {
            claimed.add(`${item.parent.toLowerCase()}\\${toName.toLowerCase()}`);
        }

        if (alreadyInDir && toName === item.name) continue;

        moves.push({
            item,
            base,
            folder: alreadyInDir ? "" : folder,
            toName,
            reason: `${meta.family} · ${meta.subfamily}`,
        });
    }
    return moves;
}

/** Converts `FontMove[]` into ordered Glint `plan()` steps (renames before moves for single Undo). */
export function stepsForFontMoves(moves: readonly FontMove[]): Step[] {
    const renames: Step[] = [];
    const shifts: Step[] = [];
    for (const m of moves) {
        if (m.toName !== m.item.name) {
            renames.push({ rename: m.item, to: m.toName });
        }
        if (m.folder) {
            shifts.push({ move: m.item, to: `${m.base.replace(/\\+$/, "")}\\${m.folder}` });
        }
    }
    return [...renames, ...shifts];
}
