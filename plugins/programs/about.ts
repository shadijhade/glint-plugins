// What winget and Scoop say of a program, as a person wants to know it.

import { say } from "./words.ts";

/** What is known of a program. */
export interface About {
    /** What it is for. */
    description: string;
    facts: [name: string, value: string][];
    links: [name: string, address: string][];
    /** What is new in it, in its publisher's words. */
    news: string;
    /** The folder that it is in on this PC. */
    folder: string;
    /** What Scoop says that is to be done once it is installed. */
    notes: string;
}

/** What a person wants to know, by how winget and Scoop call it in English, and how it is called here. */
const NAMES: Record<string, string> = {
    Version: "Newest version",
    Publisher: "Publisher",
    License: "License",
    "Release Date": "Released",
    Homepage: "Home page",
    Website: "Home page",
    "Release Notes Url": "What is new",
    "Publisher Support Url": "Help",
    "License Url": "License",
    "Privacy Url": "Privacy",
};

/** Makes this of the `fields` that winget or Scoop have for a program. */
export function aboutFrom(fields: Map<string, string>): About {
    // winget calls them as Windows' language does. Then all that has one line is shown as it comes.
    const isEnglish = [...fields.keys()].some((name) => name in NAMES);
    const known = [...fields].filter(([name, value]) => (isEnglish ? name in NAMES : !value.includes("\n")));
    const named = known.map(([name, value]): [string, string] => [name in NAMES ? say(NAMES[name]) : name, value]);
    return {
        description: fields.get("Description") ?? "",
        facts: named.filter(([, value]) => !isAddress(value)),
        links: named.filter(([, value]) => isAddress(value)).map(([name, value]) => [name, new URL(value).href]),
        news: fields.get("Release Notes") ?? "",
        folder: fields.get("Installed Location") ?? "",
        notes: fields.get("Notes") ?? "",
    };
}

const isAddress = (value: string) => /^https?:\/\/\S+$/.test(value) && URL.canParse(value);

/** What `winget show` says: `Name: value`, or more lines below the name, each with two spaces before it. */
export function wingetFields(lines: string[]): Map<string, string> {
    const fields = new Map<string, string>();
    let last = "";
    for (const written of lines) {
        // What is said of the installer has names of its own.
        const line = last === "Installer" ? written.replace(/^ {2}/, "") : written;
        const [, name, value] = /^(\S[^:：]*)[:：]\s?(.*)$/.exec(line) ?? [];
        if (name !== undefined) fields.set(name, value);
        // An empty line stands between two paragraphs.
        else if (last && /^(?: {2}|$)/.test(line)) fields.set(last, `${fields.get(last)}\n${line.slice(2)}`);
        if (name !== undefined && last !== "Installer") last = name;
    }
    return new Map(Array.from(fields, ([name, value]) => [name, value.trim()]));
}

/** What `scoop info` says: `Name : value`, with more lines of a value below it. */
export function scoopFields(lines: string[]): Map<string, string> {
    const fields = new Map<string, string>();
    let last = "";
    for (const line of lines) {
        const [, name, value] = /^(\S.*?) +: (.*)$/.exec(line) ?? [];
        if (name !== undefined) fields.set((last = name), value.trim());
        else if (line.trim() && last) fields.set(last, `${fields.get(last)}\n${line.trim()}`);
    }
    return fields;
}
