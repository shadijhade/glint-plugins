// winget, which comes with Windows. All it writes is for people, in the language of Windows, but for its codes and what it
// calls the programs. So its tables are read as they stand.

import { store } from "glint";
import { aboutFrom, wingetFields } from "./about.ts";
import { isElsewhere, type Manager, type Program } from "./program.ts";
import { outcomeOfWinget } from "./reasons.ts";
import { wingetTables } from "./tables.ts";
import { runs, type Doing } from "./terminal.ts";
import { say } from "./words.ts";

const NOTHING_FOUND = 0x8a150014;
const NOTHING_NEWER = 0x8a15002b;
const TERMS_OF_SOURCES = 0x8a150046;

/** How many programs a search gives. The best ones are first. */
export const MOST_FOUND = 200;

/** What winget writes for a version that nobody knows, in every language. */
const UNKNOWN = "Unknown";

/** Where the plugin keeps that the person agreed to the terms of winget's sources. */
const AGREED = "agreed to winget's sources";

/** winget's sources have terms, and nothing comes from them before the person agreed. */
export class WantsAgreement extends Error {
    readonly terms: string;

    constructor(terms: string) {
        super(say("The sources of winget have terms. It says nothing before you agree to them"));
        this.terms = terms;
    }
}

export const agreeToSources = () => store.set(AGREED, true);

/** Has winget write what it can install again into the file at `path`. */
export const exportTo = (path: string) => reads("export", "--output", path);

export const winget: Manager = {
    title: "winget",

    async look() {
        const [listed, upgrades] = await Promise.all([reads("list"), reads("upgrade", "--include-unknown")]);
        const newer = wingetTables(upgrades).flatMap(({ above, rows }) => {
            // The second table has what winget updates only by its name, as it does so itself. A line with a colon says that.
            const updatesItself = /[:：]$/.test(above);
            return rows.map(([name, id, version, newer, source]) => {
                return { ...programFrom(name, id, version, source), newer, updatesItself };
            });
        });
        const all = programsIn(listed);
        const isNewer = (program: Program) => newer.some((other) => isSame(other, program));
        const listedOnce = [...newer, ...all.filter((program) => !isNewer(program))];
        const programs = listedOnce.filter(isWhole);
        const isTwice = (program: Program) => programs.filter(({ id }) => id === program.id).length > 1;
        return {
            programs: programs.map((program) => ({ ...program, isTwice: isTwice(program) })),
            isCut: programs.length < listedOnce.length,
            doubt: doubtOf(listed),
        };
    },

    async find(words) {
        const found = await reads("search", `--query=${words}`, "--count", String(MOST_FOUND));
        return programsIn(found).filter(isWhole);
    },

    async about(program) {
        const [shown, here] = await Promise.all([
            isElsewhere(program) ? [] : reads("show", ...only(program)),
            // An old winget has no `--details`. Of two versions it has both, and nobody could tell them apart.
            program.isTwice ? undefined : asks(["list", ...only(program), "--details"]),
        ]);
        const fields = here?.code === 0 ? wingetFields(here.lines) : new Map<string, string>();
        // This is the one on this PC, which is known.
        fields.delete("Version");
        return aboutFrom(new Map([...fields, ...wingetFields(shown)]));
    },

    update: (program) => ["upgrade", ...only(program), ...(program.version ? [] : ["--include-unknown"])],
    install: (program) => ["install", ...only(program)],
    remove: (program) => [
        "uninstall",
        ...only(program),
        ...(program.isTwice && program.version ? ["--version", program.version] : []),
    ],

    async does(args, heard) {
        const ended = await asks(args, { heard, toEnd: true });
        return { ...outcomeOfWinget(ended), lines: ended.lines };
    },
};

/** The arguments that name this program and no other. */
const only = ({ id, source }: Program) => ["--exact", "--id", id, ...(source ? ["--source", source] : [])];

const isSame = (one: Program, other: Program) => one.id === other.id && one.version === other.version;

/** Why winget can have missed newer versions, if it can. Above its list it says which of its sources it can't reach. */
function doubtOf(listed: string[]): string {
    const dashes = listed.findIndex((line) => line.startsWith("----"));
    // “Failed in attempting to update the source: winget”. In all of its languages, the source is the last word.
    const what = listed.find((line, at) => at < dashes && /[:：.]\s+'?[\w.-]+'?$/.test(line));
    return what ? say("{name}: {what}", { name: winget.title, what }) : "";
}

/** An old winget has only 120 places for a row, and cuts the names that don't fit. */
const isWhole = ({ id }: Program) => !id.endsWith("…");

/** The programs in the first table of `lines`: their names, what winget calls them, their versions, and maybe more. */
function programsIn(lines: string[]): Program[] {
    const [{ rows } = { rows: [] }] = wingetTables(lines);
    // The source is last. A winget that has only one leaves it out, and then a newer version is there, or "Tag: browser".
    const hasSource = rows.every((row) => row.length > 4 || (row.length === 4 && !/\d|:/.test(row[3])));
    return rows.map((row) => programFrom(row[0], row[1], row[2], hasSource ? row.at(-1) : ""));
}

function programFrom(name: string, id: string, version: string, source = ""): Program {
    return { manager: "winget", id, name, version: version === UNKNOWN ? "" : version, source };
}

/** Has winget do something without a question that nobody would see. */
async function asks(args: string[], doing?: Doing) {
    const agreed = (await store.get(AGREED)) ? ["--accept-source-agreements"] : [];
    return runs("winget", [...args, "--disable-interactivity", ...agreed], doing);
}

/** What winget writes when it only looks something up. Nothing stands there when it finds nothing. */
async function reads(...args: string[]): Promise<string[]> {
    const ended = await asks(args);
    if (ended.code === 0) return ended.lines;
    if (ended.code === NOTHING_FOUND || ended.code === NOTHING_NEWER) return [];
    if (ended.code === TERMS_OF_SOURCES) throw new WantsAgreement(ended.lines.join("\n").trim());
    throw new Error(outcomeOfWinget(ended).text);
}
