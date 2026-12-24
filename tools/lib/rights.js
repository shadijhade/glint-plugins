// What a plugin adds to Glint and what its code may do, in the words that Glint has for it.

import { grantsOf } from "../../sdk/check/manifest.js";
import { markup } from "./html.js";

/** What the parts of a plugin are called, by their keys in plugin.json, and where each is in Glint. */
const PARTS = [
    ["commands", "Commands", forWhat],
    ["previews", "Previews", ({ types }) => `For ${listed(types)} files`],
    ["thumbnails", "Thumbnails", () => "In the place of their icons"],
    ["columns", "Columns", ({ types }) => (types ? `In the list, for ${listed(types)} files` : "In the list of files")],
    ["places", "Pages", ({ beside }) => `In the sidebar${beside ? ", shown beside the files" : ""}`],
    ["search", "Answers", ({ keyword }) => (keyword ? `In Ctrl+K, after “${keyword}”` : "In Ctrl+K")],
];

/** How many types are named before the rest are only counted. */
const MOST_TYPES = 8;

/** `types` as a person writes them: "PDF", "JPG and PNG", "CSV, TSV, … and 12 more kinds of". */
function listed(types) {
    const names = types.map((type) => type.toUpperCase());
    if (names.length > MOST_TYPES + 1) {
        return `${names.slice(0, MOST_TYPES).join(", ")} and ${names.length - MOST_TYPES} more kinds of`;
    }
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** What a command is for, as its keys in plugin.json say it. */
function forWhat({ types, scope = types ? "items" : "both", kinds = types ? "files" : "any" }) {
    if (scope === "folders") return "For the folder that is open";
    if (kinds === "folders") return "For folders";
    if (types) return `For ${listed(types)} files${kinds === "any" ? ", and for folders" : ""}`;
    return kinds === "files" ? "For files" : "For files and folders";
}

/** What a part is called. A thumbnail has no name: it is there by itself. */
const nameOf = ({ label, types }) => label ?? `${listed(types)} files`;

/** What `manifest` adds, one list for each kind of thing: `{title, each: [{name, where}]}`. */
export function addsOf(manifest) {
    const lists = PARTS.map(([key, title, where]) => {
        const each = (manifest[key] ?? []).map((part) => ({ name: nameOf(part), where: where(part) }));
        return { title, each };
    });
    const marks = manifest.marks?.length > 0 ? [{ name: "On files and folders", where: "In the list of files" }] : [];
    return [...lists, { title: "Marks", each: marks }].filter(({ each }) => each.length > 0);
}

const MEANINGS = [
    [/^read:chosen$/, () => "Read the files and folders you choose it for"],
    [/^read:beside$/, () => "Read the files beside those you choose it for, and in the folders there"],
    [/^read:shown$/, () => "Read the files in the folders you open"],
    [/^read:picked$/, () => "Read the files and folders you pick for it"],
    [/^read:(.+)$/, (place) => markup`Read <code>${place}</code>`],
    [/^write:beside$/, () => "Put new files beside what you choose it for, or into it"],
    [/^write:chosen$/, () => "Change the files you choose it for"],
    [/^write:picked$/, () => "Change the files and folders you pick for it"],
    [/^plan$/, () => "Suggest what to move, rename or recycle. Glint does it only once you agree"],
    [/^reach:added$/, () => "Exchange data with the servers you let it reach"],
    [/^reach:nearby$/, () => "Exchange data with devices in your network"],
    [/^reach:(.+)$/, (host) => markup`Exchange data with <code>${host}</code>`],
    [/^run:(.+)$/, (program) => markup`Start <code>${program}</code>`],
    [/^looks$/, () => "Change how Glint looks, and save themes"],
    [/^agents$/, () => "Let your own agent, such as Claude Code, work on its pages, and read what it answers"],
];

function meaningOf(grant) {
    const [pattern, say] = MEANINGS.find(([pattern]) => pattern.test(grant)) ?? [];
    return pattern ? say(pattern.exec(grant)[1]) : grant;
}

/** What the code of a plugin may do, and why its maker says that it needs that: `[{means: […], why}]`. */
export const rightsOf = ({ may = [] }) =>
    may.map((entry) => ({ means: grantsOf(entry).map(meaningOf), why: entry.why }));

/** The sentence that Glint says of a plugin's rights as a whole. */
export function trustOf({ may = [] }) {
    if (may.length === 0) return "It can only show you something. It reaches none of your files and no other computer.";
    if (may.some((entry) => entry.run !== undefined)) {
        return (
            "It can do whatever you can: change and delete your files, and use the internet. " +
            "Install it only if you trust who made it."
        );
    }
    return "It can do what is listed here and nothing else. Glint asks again when it wants more.";
}
