// A PC that is made up, with a winget and a Scoop that do what they are told, and that write as the real ones do.

import { startGlint, type Glint, type Page, type Started, type Written } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

/** A program that is on the PC, or that can be installed. */
export interface Package {
    id: string;
    name?: string;
    /** The version on the PC. Without one, it can only be installed. */
    version?: string;
    /** The newest version there is. */
    newest?: string;
    /** Empty for one that came there in another way, and for all where winget has only one source. */
    source?: string;
    /** By what winget finds it, too. */
    tag?: string;
    /** What Scoop says of it, as "Held package". */
    info?: string;
    /** Whether winget updates it only by its name. */
    updatesItself?: boolean;
}

export interface Pc {
    glint: Glint;
    /** What was asked of winget and Scoop, in its order: "winget list --disable-interactivity". */
    asked: string[];
}

type Options = Partial<Parameters<typeof startGlint>[0]>;

/** What a program writes instead, by how its command begins: "winget upgrade --exact --id 7zip.7zip". */
type Instead = Record<string, Written | (() => Promise<Written>)>;

const LOOKS = /^(?:winget (?:list|show|export|search|upgrade --include-unknown)|scoop (?:export|status|search|info))\b/;

/** Those of the commands that change something. */
export const changes = (asked: string[]) => asked.filter((command) => !LOOKS.test(command));

/** Starts the plugin on a PC with these programs. One that isn't given isn't there. */
export async function startPc(
    on: { winget?: Package[]; scoop?: Package[]; instead?: Instead },
    options: Options = {},
): Promise<Pc> {
    const asked: string[] = [];
    const heard = (name: string, answers: (args: string[], about: Started) => Written) => {
        return (args: string[], about: Started) => {
            const command = [name, ...args].join(" ");
            asked.push(command);
            const [, instead] = Object.entries(on.instead ?? {}).find(([begin]) => command.startsWith(begin)) ?? [];
            return typeof instead === "function" ? instead() : (instead ?? answers(args, about));
        };
    };
    const programs = {
        ...(on.winget && { winget: heard("winget", (args, { write }) => winget(on.winget ?? [], args, write)) }),
        ...(on.scoop && { scoop: heard("scoop", (args) => scoop(on.scoop ?? [], args)) }),
    };
    return { asked, glint: await startGlint({ plugin, manifest, programs, ...options }) };
}

/** Waits until something is so. What goes on in the background has no other end to wait for. */
export async function until(isSo: () => boolean): Promise<void> {
    while (!isSo()) await new Promise((resume) => setTimeout(resume));
}

/** Waits until all steps are done, and what is on the PC now is known. */
export async function untilDone(page: Page): Promise<void> {
    await until(() => page.buttons.includes("Back"));
    await page.press("Back");
    await until(() => !page.blocks.some((block) => "progress" in block));
}

/** A table as winget writes one: with room for the longest value of each column, and without the columns that have none. */
export function wingetTable(heads: string[], rows: string[][]): string {
    const columns = heads.map((_, at) => at).filter((at) => rows.length === 0 || rows.some((row) => row[at] !== ""));
    const widths = columns.map((at) => Math.max(heads[at].length, ...rows.map((row) => row[at].length)) + 1);
    const line = (cells: string[]) => columns.map((at, column) => cells[at].padEnd(widths[column])).join("");
    const width = widths.reduce((sum, width) => sum + width, -1);
    return [line(heads), "-".repeat(width), ...rows.map(line)].map((line) => `${line}\r\n`).join("");
}

function winget(packages: Package[], args: string[], write: Started["write"]): Written {
    const one = packages.find(({ id }) => id === args[args.indexOf("--id") + 1]);
    const here = packages.filter(({ version }) => version !== undefined);
    const row = ({ id, name = id, version, newest = version, source = "winget" }: Package) => {
        return [
            name,
            id,
            version ?? newest ?? "",
            version === newest || version === undefined ? "" : (newest ?? ""),
            source,
        ];
    };
    switch (`${args[0]}${one ? " one" : ""}`) {
        case "list":
            return wingetTable(["Name", "Id", "Version", "Available", "Source"], here.map(row));
        case "upgrade": {
            const newer = here.filter(({ version, newest }) => newest !== undefined && newest !== version);
            const table = (isAlone: boolean) => {
                const rows = newer.filter(({ updatesItself = false }) => updatesItself === isAlone).map(row);
                return rows.length ? wingetTable(["Name", "Id", "Version", "Available", "Source"], rows) : "";
            };
            return `${table(false)}${newer.length} upgrades available.\r\n\r\nThese need to be named:\r\n${table(true)}`;
        }
        case "search": {
            const words = args[1].replace("--query=", "").toLowerCase();
            const found = packages.filter(
                ({ id, name = id, tag }) => tag === words || name.toLowerCase().includes(words),
            );
            if (!found.length) return { text: "No package found matching input criteria.\r\n", code: 0x8a150014 };
            const rows = found.map(({ id, name = id, version, newest = version, source = "winget", tag = "" }) => {
                return [name, id, newest ?? "", tag && `Tag: ${tag}`, source];
            });
            return wingetTable(["Name", "Id", "Version", "Match", "Source"], rows);
        }
        case "show one":
            return `Found ${one?.name ?? one?.id} [${one?.id}]\r\nVersion: ${one?.newest}\r\nPublisher: Somebody\r\n`;
        case "upgrade one":
        case "install one":
            Object.assign(one ?? {}, { version: one?.newest });
            return "Successfully installed\r\n";
        case "uninstall one":
            delete one?.version;
            return "Successfully uninstalled\r\n";
        case "export": {
            const Packages = here.map(({ id }) => ({ PackageIdentifier: id }));
            write(args[2], JSON.stringify({ Sources: [{ Packages, SourceDetails: { Name: "winget" } }] }));
            return "";
        }
        default:
            return { text: "No package found matching input criteria.\r\n", code: 0x8a150014 };
    }
}

function scoop(packages: Package[], [command, ...args]: string[]): Written {
    const one = packages.find(({ id, source = "main" }) => args.includes(id) || args.includes(`${source}/${id}`));
    const here = packages.filter(({ version }) => version !== undefined);
    switch (command) {
        case "export": {
            const apps = here.map(({ id, version, source = "main", info = "" }) => {
                return { Name: id, Version: version, Source: source, Updated: "2026-11-08T21:05:52", Info: info };
            });
            const buckets = [{ Name: "main", Source: "https://github.com/ScoopInstaller/Main", Manifests: 1500 }];
            return JSON.stringify({ buckets, apps });
        }
        case "status": {
            const newer = here.filter(({ version, newest = version }) => newest !== version);
            if (!newer.length) return "Scoop is up to date.\r\nEverything is ok!\r\n";
            const line = (cells: string[]) => `${cells.map((cell) => cell.padEnd(18)).join("")}\r\n`;
            const heads = ["Name", "Installed Version", "Latest Version", "Info"];
            const rows = newer.map(({ id, version = "", newest = "", info = "" }) => line([id, version, newest, info]));
            const table = `${line(heads)}${line(heads.map((head) => "-".repeat(head.length)))}${rows.join("")}`;
            return `Scoop is up to date.\r\n\r\n${table}\r\n`;
        }
        case "search": {
            const found = packages.filter(({ id }) => new RegExp(args[0], "i").test(id));
            const rows = found.map(({ id, newest = "" }) => `${id.padEnd(12)} ${newest.padEnd(7)} main  \r\n`);
            const heads = "Name         Version Source\r\n----         ------- ------\r\n";
            return rows.length
                ? `Results from local buckets...\r\n\r\n${heads}${rows.join("")}\r\n`
                : "WARN  No matches found.\r\n";
        }
        case "info":
            return `\r\nName        : ${one?.id}\r\nVersion     : ${one?.newest}\r\nLicense     : MIT\r\n\r\n`;
        case "update":
        case "install":
            if (!one) return "Updating Buckets...\r\nScoop was updated successfully!\r\n";
            one.version = one.newest;
            return `Installing '${one.id}' (${one.newest}) [64bit]\r\n'${one.id}' (${one.newest}) was installed successfully!\r\n`;
        case "uninstall":
            delete one?.version;
            return `Uninstalling '${one?.id}'.\r\n'${one?.id}' was uninstalled.\r\n`;
        case "bucket":
            return `Checking repo... OK\r\nThe ${args[1]} bucket was added successfully.\r\n`;
        default:
            return { text: `scoop: '${command}' isn't a scoop command.\r\n`, code: 1 };
    }
}
