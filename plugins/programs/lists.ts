// The lists of programs that winget and Scoop write, and that both can read on another PC.

import type { Item } from "glint";
import { keyOf, type Program } from "./program.ts";
import { exported, isName } from "./scoop.ts";
import { exportTo } from "./winget.ts";
import { say } from "./words.ts";

/** A list larger than this is something else. */
const LARGEST = 8 << 20;

/** What the lists in a folder have. */
export interface Listed {
    programs: Program[];
    /** The addresses of Scoop's buckets, by their names. */
    buckets: Map<string, string>;
}

/** Writes what winget and Scoop have on this PC into `folder`, each in its own way. */
export async function saveLists(folder: Item, managers: { winget: boolean; scoop: boolean }): Promise<Item[]> {
    const saved: Item[] = [];
    if (managers.winget) saved.push(await folder.inside(say("Programs of winget.json")).write(exportTo));
    if (managers.scoop) {
        const list = JSON.stringify(await exported(), null, 4);
        saved.push(await folder.inside(say("Programs of Scoop.json")).write(`${list}\n`));
    }
    return saved;
}

/** Reads the lists in `folder`, whatever they are called. */
export async function readLists(folder: Item): Promise<Listed> {
    // A folder can have more than one list, and most programs are in all of them.
    const programs = new Map<string, Program>();
    const buckets = new Map<string, string>();
    for (const item of await folder.list()) {
        if (item.type !== "json" || item.size > LARGEST) continue;
        const list = await jsonIn(item);
        for (const program of [...fromWinget(list), ...fromScoop(list)]) programs.set(keyOf(program), program);
        for (const bucket of listAt(list, "buckets")) {
            const [name, address] = [textAt(bucket, "Name"), textAt(bucket, "Source")];
            if (isName(name) && /^https:\/\/[\w./~+-]+$/.test(address)) buckets.set(name, address);
        }
    }
    return { programs: [...programs.values()], buckets };
}

async function jsonIn(item: Item): Promise<unknown> {
    try {
        return await item.json();
    } catch (error) {
        if (error instanceof SyntaxError) return undefined;
        throw error;
    }
}

/** `{ "Sources": [{ "Packages": [{ "PackageIdentifier": "7zip.7zip" }], "SourceDetails": { "Name": "winget" } }] }`. */
function fromWinget(list: unknown): Program[] {
    return listAt(list, "Sources").flatMap((from) => {
        const source = textAt(valueAt(from, "SourceDetails"), "Name");
        const ids = listAt(from, "Packages").map((program) => textAt(program, "PackageIdentifier"));
        // What begins with a dash would tell winget something else.
        return ids
            .filter((id) => /^[^\s-]\S*$/.test(id))
            .map((id): Program => {
                return { manager: "winget", id, name: id, version: "", source: isName(source) ? source : "" };
            });
    });
}

/** `{ "apps": [{ "Name": "7zip", "Source": "main" }], "buckets": […] }`. Without a bucket, nobody knows where it is from. */
function fromScoop(list: unknown): Program[] {
    return listAt(list, "apps").flatMap((app): Program | [] => {
        const [id, source] = [textAt(app, "Name"), textAt(app, "Source")];
        return isName(id) && isName(source) ? { manager: "scoop", id, name: id, version: "", source } : [];
    });
}

// A file from elsewhere can say anything, so each value is looked at before it is used.

const valueAt = (from: unknown, key: string): unknown =>
    typeof from === "object" && from !== null ? Reflect.get(from, key) : undefined;

function listAt(from: unknown, key: string): unknown[] {
    const list = valueAt(from, key);
    return Array.isArray(list) ? list : [];
}

function textAt(from: unknown, key: string): string {
    const text = valueAt(from, key);
    return typeof text === "string" ? text : "";
}
