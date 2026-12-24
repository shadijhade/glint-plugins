// A plugin that was sent in with the form (`.github/ISSUE_TEMPLATE/submit.yml`): the file in it, and what that has.

import { Buffer } from "node:buffer";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { idFaults } from "../../sdk/check/check.js";
import { isForMaker } from "../../sdk/check/folder.js";
import { readManifest } from "../../sdk/check/manifest.js";
import { textOf } from "../../sdk/check/text.js";
import { unzip } from "./zip.js";

/** The box of the form that the file goes into. Glint names it too, when it opens the form. */
const BOX = "The file";

/** The box for what there is to say. A file in it is an example, or a picture: never the plugin. */
const NOTES = "Anything to say about it?";

/** GitHub takes no larger file. */
const LARGEST = 25 * 1024 * 1024;

/** Where a plugin finds what plugin.json can say, for editors. With its maker, Glint has that in another place. */
const SCHEMA = "../../sdk/plugin.schema.json";

/** What the form has in the box called `label`, by the text of the issue that GitHub makes of it. */
function answerIn(body, label) {
    const parts = body.replaceAll("\r\n", "\n").split(/^### /m);
    const part = parts.find((part) => part.split("\n", 1)[0].trim() === label);
    return part?.split("\n").slice(1).join("\n").trim();
}

/** Whether an issue with this text was made with the form. */
export const isSubmission = (body) => answerIn(body ?? "", BOX) !== undefined;

/**
 * The address of the plugin's file in the form: of the one that came last. Who edits the issue to put a new one into it
 * gets that where the cursor is, which GitHub has above the first box, and the old one often stays. GitHub has the files
 * that are put into its boxes nowhere else, and numbers them one after the other.
 */
export function fileIn(body) {
    if (!isSubmission(body)) return undefined;
    const parts = body.replaceAll("\r\n", "\n").split(/^### /m);
    const text = parts.filter((part) => part.split("\n", 1)[0].trim() !== NOTES).join("\n");
    const files = [...text.matchAll(/https:\/\/github\.com\/user-attachments\/files\/(\d+)\/[\w.%+-]+/g)];
    return files.sort(([, a], [, b]) => Number(b) - Number(a))[0]?.[0];
}

/**
 * What was sent with the form that has this text: the plugin's `id`, its `files` and, when it can be read, its
 * `manifest`. Or the `fault` because of which there is none of that.
 */
export async function sentWith(body, get = fetch) {
    const address = fileIn(body);
    if (address === undefined) return { fault: { text: `There is no file in the box "${BOX}"` } };
    const packed = await fetched(address, get);
    try {
        const { id, files } = pluginIn(packed);
        const [fault] = idFaults(id);
        if (fault) return { fault };
        const text = files.has("plugin.json") ? textOf(files.get("plugin.json")) : undefined;
        return { id, files, manifest: text && readManifest(text).manifest };
    } catch (error) {
        return { fault: { text: `The file can't be taken: ${error.message}` } };
    }
}

async function fetched(address, get) {
    const answer = await get(address);
    if (!answer.ok) throw new Error(`GitHub answers ${answer.status} when it is asked for ${address}`);
    const parts = [];
    let left = LARGEST;
    for await (const part of answer.body) {
        left -= part.length;
        if (left < 0) throw new Error(`${address} is larger than a file at GitHub can be`);
        parts.push(part);
    }
    return Buffer.concat(parts);
}

/** The plugin in `zip`, which has its folder, without what is there for its maker alone. */
export function pluginIn(zip) {
    const all = unzip(zip);
    const [id, ...others] = new Set(Array.from(all.keys(), (path) => path.split("/", 1)[0]));
    if (id === undefined || others.length > 0 || all.has(id)) {
        throw new Error('it has to have one folder in it, with the name of the plugin: "word-count"');
    }
    const own = [...all].map(([path, bytes]) => [path.slice(id.length + 1), bytes]);
    return { id, files: forRepository(new Map(own.filter(([path]) => !isForMaker(path)))) };
}

/** The `files` of a plugin as they are in this repository, where its plugin.json finds the schema in another place. */
export function forRepository(files) {
    const manifest = files.get("plugin.json");
    if (manifest === undefined) return files;
    const text = manifest.toString("utf8").replace(/("\$schema"\s*:\s*)"[^"\n]*"/, `$1"${SCHEMA}"`);
    return new Map(files).set("plugin.json", Buffer.from(text));
}

/** Writes `files` into `folder`, which has nothing but them then. */
export function putInto(folder, files) {
    rmSync(folder, { recursive: true, force: true });
    for (const [path, bytes] of files) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), bytes);
    }
}
