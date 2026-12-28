// Versioned local persistence for Saved Desks, Custom Rules, Recent Runs, and live folder badges.

import { store } from "glint";
import type { CustomRule, DeskConfig, RecipeId, RunRecord } from "./types.ts";

const SCHEMA_VERSION = 1;
const KEY_DESKS = "tidy.desks";
const KEY_RULES = "tidy.rules";
const KEY_RUNS = "tidy.runs";
const KEY_BADGES = "tidy.badges";

const MAX_RUNS = 30;

const VALID_RECIPES = new Set<RecipeId>([
    "downloads", "clusters", "timeline", "polish", "kind", "extension", "unbox", "spring",
]);

interface Wrapped<T> {
    readonly v: number;
    readonly data: T;
}

function unwrap<T>(raw: unknown): T | null {
    if (!raw || typeof raw !== "object") return null;
    const wrapped = raw as Partial<Wrapped<T>>;
    if (wrapped.v !== SCHEMA_VERSION || wrapped.data === undefined) return null;
    return wrapped.data;
}

/** Normalizes a Windows path for case-insensitive matching across desks. */
export function pathKey(path: string): string {
    return path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
}

/** Loads all pinned Tidy Desks from `store`. */
export async function loadDesks(): Promise<DeskConfig[]> {
    const raw = unwrap<unknown>(await store.get(KEY_DESKS));
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry): entry is DeskConfig => {
        if (!entry || typeof entry !== "object") return false;
        const d = entry as Partial<DeskConfig>;
        return (
            typeof d.path === "string" &&
            d.path.length > 0 &&
            typeof d.name === "string" &&
            (d.mode === "recipe" || d.mode === "rules") &&
            typeof d.recipe === "string" &&
            VALID_RECIPES.has(d.recipe as RecipeId)
        );
    });
}

/** Saves all pinned Tidy Desks. */
export async function saveDesks(desks: readonly DeskConfig[]): Promise<void> {
    await store.set(KEY_DESKS, { v: SCHEMA_VERSION, data: desks });
}

/** Finds a saved desk matching `folderPath`, if any. */
export async function findDesk(folderPath: string): Promise<DeskConfig | undefined> {
    const target = pathKey(folderPath);
    const desks = await loadDesks();
    return desks.find((desk) => pathKey(desk.path) === target);
}

/** Adds or updates a desk for `config.path`. */
export async function upsertDesk(config: DeskConfig): Promise<DeskConfig[]> {
    const target = pathKey(config.path);
    const desks = (await loadDesks()).filter((desk) => pathKey(desk.path) !== target);
    const next = [config, ...desks];
    await saveDesks(next);
    return next;
}

/** Removes a saved desk by folder path. */
export async function removeDesk(folderPath: string): Promise<DeskConfig[]> {
    const target = pathKey(folderPath);
    const next = (await loadDesks()).filter((desk) => pathKey(desk.path) !== target);
    await saveDesks(next);
    return next;
}

/** Loads the person's saved custom rules. */
export async function loadRules(): Promise<CustomRule[]> {
    const raw = unwrap<unknown>(await store.get(KEY_RULES));
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry): entry is CustomRule => {
        if (!entry || typeof entry !== "object") return false;
        const r = entry as Partial<CustomRule>;
        return typeof r.id === "string" && typeof r.name === "string" && typeof r.enabled === "boolean" && !!r.then;
    });
}

/** Saves custom rules. */
export async function saveRules(rules: readonly CustomRule[]): Promise<void> {
    await store.set(KEY_RULES, { v: SCHEMA_VERSION, data: rules });
}

/** Loads recent Tidy run history (newest first). */
export async function loadRuns(): Promise<RunRecord[]> {
    const raw = unwrap<unknown>(await store.get(KEY_RUNS));
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry): entry is RunRecord => {
        if (!entry || typeof entry !== "object") return false;
        const r = entry as Partial<RunRecord>;
        return typeof r.at === "string" && typeof r.folder === "string" && typeof r.label === "string";
    });
}

/** Appends a completed run to history (capped at 30 entries) and updates matching desk's `lastRun`. */
export async function recordRun(record: RunRecord, folderPath?: string): Promise<void> {
    const prev = await loadRuns();
    const next = [record, ...prev].slice(0, MAX_RUNS);
    await store.set(KEY_RUNS, { v: SCHEMA_VERSION, data: next });

    if (folderPath) {
        const desks = await loadDesks();
        const key = pathKey(folderPath);
        const index = desks.findIndex((desk) => pathKey(desk.path) === key);
        if (index >= 0) {
            const updated = desks.map((desk, at) => (at === index ? { ...desk, lastRun: record.at } : desk));
            await saveDesks(updated);
        }
    }
}

/** Whether live folder badges (`marks`) are enabled on pinned Tidy Desks (default: true). */
export async function loadBadgesEnabled(): Promise<boolean> {
    const raw = unwrap<boolean>(await store.get(KEY_BADGES));
    return raw ?? true;
}

/** Saves the live folder badges toggle. */
export async function saveBadgesEnabled(enabled: boolean): Promise<void> {
    await store.set(KEY_BADGES, { v: SCHEMA_VERSION, data: enabled });
}
