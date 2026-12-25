// Scoop, which keeps programs in a folder of the person's. All it writes is in English, and its codes say little.

import { aboutFrom, scoopFields } from "./about.ts";
import type { Manager, Program } from "./program.ts";
import { errorIn, lastOf, outcomeOfScoop } from "./reasons.ts";
import { powershellTable } from "./tables.ts";
import { runs, type Ended } from "./terminal.ts";
import { say } from "./words.ts";

/** What `scoop export` writes: JSON, which is all that Scoop has for other programs. */
export interface Exported {
    buckets?: { Name: string; Source: string }[];
    /** What nobody knows is `null`, such as the version of a program whose installation failed. */
    apps?: { Name: string; Version: string | null; Source: string | null; Info: string | null }[];
}

/** The arguments that have Scoop get its lists of programs anew. */
export const renews = ["update"];

export const scoop: Manager = {
    title: "Scoop",

    async look() {
        const [{ apps = [] }, status] = await Promise.all([exported(), runs("scoop", ["status"])]);
        const rows = powershellTable(status.lines).map((row): [string, string] => [
            row.get("Name") ?? "",
            row.get("Latest Version") ?? "",
        ]);
        const latest = new Map(rows);
        const programs = apps.map(({ Name, Version, Source, Info }): Program => {
            const isHeld = Info?.includes("Held package");
            return {
                ...programFrom(Name, Version ?? "", Source ?? ""),
                newer: (!isHeld && latest.get(Name)) || undefined,
                isForAll: Info?.includes("Global install"),
            };
        });
        return { programs, doubt: doubtOf(status), trouble: troubleOf(status) };
    },

    async find(words) {
        // Scoop takes a pattern, or shows its help when that is `-h`. Each word is meant as it is, with anything
        // between two of them.
        const pattern = words
            .replaceAll(/[^\p{L}\p{N}\s_.+-]/gu, "")
            .replace(/^[\s-]+/, "")
            .replaceAll(/[.+]/g, "\\$&")
            .trim();
        if (!pattern) return [];
        const { lines } = await runs("scoop", ["search", pattern.replaceAll(/\s+/g, ".*")]);
        // Those without a version are in a bucket that isn't here.
        return powershellTable(lines).flatMap((row) => {
            const [name, version, source] = [row.get("Name"), row.get("Version"), row.get("Source")];
            return name && version ? programFrom(name, version, source) : [];
        });
    },

    async about(program) {
        const { lines } = await runs("scoop", ["info", nameOf(program)]);
        return aboutFrom(scoopFields(lines));
    },

    update: (program) => ["update", program.id, ...forAll(program)],
    install: (program) => ["install", nameOf(program)],
    remove: (program) => ["uninstall", program.id, ...forAll(program)],

    async does(args, heard, name) {
        const ended = await runs("scoop", args, { heard, toEnd: true });
        return { ...outcomeOfScoop(ended, name), lines: ended.lines };
    },
};

/** Why `scoop status` can have missed newer versions, if it can. */
function doubtOf({ lines }: Ended): string {
    if (lines.includes("Scoop is up to date.")) return "";
    // Without the internet or Git it says neither, and goes by the lists that it has.
    return lines.some((line) => /^WARN .*out of date/.test(line))
        ? say("Scoop's lists of programs are old, so newer versions can be missing")
        : say("Scoop couldn't look for new lists of programs, so newer versions can be missing");
}

/** What went wrong in `scoop status`, if anything did. */
function troubleOf({ lines, code }: Ended): string {
    const what = errorIn(lines) ?? (code === 0 ? "" : lastOf(lines));
    return what && say("{name}: {what}", { name: scoop.title, what });
}

/** What Scoop has on this PC, and the buckets it is from. */
export async function exported(): Promise<Exported> {
    const { lines } = await runs("scoop", ["export"]);
    // Its first line and its last one begin with a brace. What Scoop warns of can stand before them and after.
    const begin = lines.findIndex((line) => line.startsWith("{"));
    const end = lines.findLastIndex((line) => /^[{}]/.test(line));
    try {
        return JSON.parse(lines.slice(begin, end + 1).join("\n"));
    } catch {
        // An old one wrote a list for people. One that breaks off writes why below the beginning of its JSON.
        const words = lines.filter((line) => !/^\s*["{}[\]]/.test(line));
        throw new Error(say("Scoop doesn't say what it has: {reason}", { reason: lastOf(words) }));
    }
}

const forAll = ({ isForAll }: Program) => (isForAll ? ["--global"] : []);

/** The name with the bucket. Some programs come from an address instead, which `scoop install` takes by itself. */
const nameOf = ({ id, source }: Program) => (isName(source) ? `${source}/${id}` : id);

/** Whether this can be the name of a program or a bucket. Scoop is a script, and gets nothing else from here. */
export const isName = (text: string) => /^\w[\w.+-]*$/.test(text);

function programFrom(name: string, version: string, source = ""): Program {
    return { manager: "scoop", id: name, name, version, source };
}
