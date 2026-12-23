// The packages of npm that a plugin brings along, in `lib`. Nobody reads those through, so each file has to be byte for
// byte what npm has. `lib/lib.json` says which they are: { "fflate": "0.8.2" }, with the files in `lib/fflate`.

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { LICENSES } from "../../sdk/check/manifest.js";
import { readJson, textOf } from "../../sdk/check/text.js";

const REGISTRY = "https://registry.npmjs.org/";
const LARGEST = 64 * 1024 * 1024;
const LIST = "lib/lib.json";

/** What is wrong with the packages in `files`. `get` fetches an address, as `fetch` does. */
export async function packageFaults(files, get = fetch) {
    const paths = [...files.keys()].filter((path) => path.startsWith("lib/") && path !== LIST);
    const inList = (text) => ({ text, file: LIST });
    if (paths.length === 0) return files.has(LIST) ? [inList("It names packages, and none is there")] : [];
    const { value: named } = files.has(LIST) ? readJson(textOf(files.get(LIST)) ?? "") : {};
    if (Object(named) !== named) {
        const text = `${LIST} is missing. It says which packages are there, and in which version: { "fflate": "0.8.2" }`;
        return [{ text }];
    }
    const faults = [];
    const known = new Set();
    for (const [name, version] of Object.entries(named)) {
        const isName = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/.test(name);
        if (!isName || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
            const what = `${JSON.stringify(name)} with ${JSON.stringify(version)}`;
            faults.push(inList(`${what} is no package with a version`));
            continue;
        }
        const own = paths.filter((path) => path.startsWith(`lib/${name}/`));
        own.forEach((path) => known.add(path));
        faults.push(...(await faultsOf(name, version, own, files, get)));
    }
    const unknown = paths.filter((path) => !known.has(path));
    return [...faults, ...unknown.map((file) => ({ text: `It belongs to none of the packages in ${LIST}`, file }))];
}

async function faultsOf(name, version, own, files, get) {
    if (own.length === 0) return [{ text: `It names ${name}, and lib/${name} isn't there`, file: LIST }];
    let theirs;
    try {
        theirs = await fetched(name, version, get);
    } catch (error) {
        return [{ text: `${name} ${version} can't be looked up on npm: ${error.message}`, file: LIST }];
    }
    const faults = own.flatMap((file) => {
        const bytes = theirs.get(file.slice(`lib/${name}/`.length));
        if (bytes === undefined) return [{ text: `It isn't in ${name} ${version} on npm`, file }];
        return bytes.equals(files.get(file)) ? [] : [{ text: `It isn't as ${name} ${version} has it on npm`, file }];
    });
    const about = JSON.parse(theirs.get("package.json")?.toString("utf8") ?? "{}");
    if (!LICENSES.includes(about.license)) {
        const license = JSON.stringify(about.license ?? "no license");
        faults.push({ text: `${name} is under ${license}, which can't come along here`, file: LIST });
    }
    const license = [...theirs.keys()].find((path) => /^(licen[cs]e|copying)(\.\w+)?$/i.test(path));
    if (license && !files.has(`lib/${name}/${license}`)) {
        faults.push({ text: `lib/${name}/${license} is missing: its license comes along` });
    }
    return faults;
}

/** The files of a package, by their paths. */
async function fetched(name, version, get) {
    const about = await (await answered(get, `${REGISTRY}${name.replace("/", "%2F")}/${version}`)).json();
    const { tarball, integrity } = about.dist;
    if (!tarball.startsWith(REGISTRY)) throw new Error(`its package is at ${tarball}`);
    const packed = Buffer.from(await (await answered(get, tarball)).arrayBuffer());
    const [, algorithm, hash] = /^(sha512|sha384|sha256)-(\S+)/.exec(integrity) ?? [];
    const isWhole = algorithm && createHash(algorithm).update(packed).digest("base64") === hash;
    if (!isWhole) throw new Error("its package isn't whole");
    return untar(gunzipSync(packed, { maxOutputLength: LARGEST }));
}

async function answered(get, address) {
    const answer = await get(address);
    if (!answer.ok) throw new Error(`${address} answers ${answer.status}`);
    return answer;
}

/** The files in a tar as npm makes them, without the folder that all of them are in. */
function untar(tar) {
    const files = new Map();
    let longName;
    for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
        const header = tar.subarray(at, at + 512);
        const text = (from, length) => header.toString("utf8", from, from + length).split("\0", 1)[0];
        const size = parseInt(text(124, 12).trim() || "0", 8);
        const [kind, prefix] = [text(156, 1), text(257, 5) === "ustar" ? text(345, 155) : ""];
        const bytes = tar.subarray(at + 512, at + 512 + size);
        const name = longName ?? (prefix ? `${prefix}/${text(0, 100)}` : text(0, 100));
        longName = undefined;
        // A name of over 100 characters comes in an entry of its own before the file.
        if (kind === "x") longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(bytes.toString("utf8"))?.[1];
        else if (kind === "L") longName = bytes.toString("utf8").split("\0", 1)[0];
        else if (kind === "0" || kind === "") files.set(name.split("/").slice(1).join("/"), Buffer.from(bytes));
        at += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
}
