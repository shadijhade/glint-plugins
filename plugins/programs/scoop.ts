// Scoop, which keeps programs in a folder of the person's. All it writes is in English, and its codes say little.

import { aboutFrom, scoopFields } from "./about.ts";
import type { Manager, Program } from "./program.ts";
import { lastOf, outcomeOfScoop } from "./reasons.ts";
import { powershellTable } from "./tables.ts";
import { runs } from "./terminal.ts";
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
        return { programs, isOld: status.lines.some((line) => /^WARN .*out of date/.test(line)) };
    },

    async find(words) {
        // Scoop takes a pattern. Each word is meant as it is, with anything between two of them.
        const pattern = words
            .replaceAll(/[^\p{L}\p{N}\s_.+-]/gu, "")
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

/** What Scoop has on this PC, and the buckets it is from. */
export async function exported(): Promise<Exported> {
    const { lines } = await runs("scoop", ["export"]);
    // An old one wrote a list for people, and one that is broken writes why.
    const begin = lines.findIndex((line) => line.startsWith("{"));
    if (begin < 0) throw new Error(say("Scoop doesn't say what it has: {reason}", { reason: lastOf(lines) }));
    return JSON.parse(lines.slice(begin).join("\n"));
}

const forAll = ({ isForAll }: Program) => (isForAll ? ["--global"] : []);

/** The name with the bucket. Some programs come from an address instead, which `scoop install` takes by itself. */
const nameOf = ({ id, source }: Program) => (isName(source) ? `${source}/${id}` : id);

/** Whether this can be the name of a program or a bucket. Scoop is a script, and gets nothing else from here. */
export const isName = (text: string) => /^\w[\w.+-]*$/.test(text);

function programFrom(name: string, version: string, source = ""): Program {
    return { manager: "scoop", id: name, name, version, source };
}
