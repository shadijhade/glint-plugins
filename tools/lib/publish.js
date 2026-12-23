// Brings out what was merged: a release for each version that isn't out yet.
//
// GitHub's workflow checks these plugins first, on a machine of its own. Here only packages are made: no plugin runs
// where something of it could change what comes out.

import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { filesIn } from "../../sdk/check/folder.js";
import { compareVersions, grantsOf, readManifest } from "../../sdk/check/manifest.js";
import { said, textOf } from "../../sdk/check/text.js";
import { asJson, idsIn, publishedIn, release, withRelease } from "./market.js";
import { meaningOf } from "./report.js";

/** The plugins in the repository at `root` that aren't out in the version that they have there. */
export function waitingIn(root, data) {
    const published = publishedIn(data);
    return idsIn(root).filter((id) => {
        const file = join(root, "plugins", id, "plugin.json");
        const { manifest } = readManifest(existsSync(file) ? readFileSync(file, "utf8") : "");
        return !isOut(published.get(id), manifest?.version);
    });
}

const isOut = (published, version) => published?.releases.some((one) => one.manifest.version === version) ?? false;

/**
 * Makes the packages of what isn't out yet in the repository at `root`, in the folder at `out`: `releases/<tag>/` with
 * what a release has, and `published/<id>.json` for the branch `data`. Gives their tags.
 */
export async function makeReleases({ root, data, out, date, ownerOf }) {
    const published = publishedIn(data);
    const tags = [];
    for (const id of idsIn(root)) {
        const { files } = filesIn(join(root, "plugins", id));
        const { manifest, faults } = readManifest(textOf(files.get("plugin.json") ?? Buffer.alloc(0)) ?? "");
        if (faults.length > 0) throw new Error(`plugins/${id}/${said(faults[0])}`);
        const before = published.get(id);
        const { version } = manifest;
        if (isOut(before, version)) continue;
        const latest = before?.releases[0].manifest.version;
        if (latest && compareVersions(version, latest) < 0) {
            throw new Error(`${id} ${latest} is out, which is later than ${version}`);
        }
        const { zip, record } = release(files, manifest, date);
        const tag = `${id}-${version}`;
        const folder = join(out, "releases", tag);
        mkdirSync(folder, { recursive: true });
        mkdirSync(join(out, "published"), { recursive: true });
        // The same bytes under two names: GitHub counts them apart, and updates are no installs.
        writeFileSync(join(folder, `${tag}.zip`), zip);
        writeFileSync(join(folder, "update.zip"), zip);
        writeFileSync(join(folder, "title.txt"), `${manifest.name} ${version}`);
        writeFileSync(join(folder, "notes.md"), notesOf(manifest, record));
        const owner = before?.owner ?? (await ownerOf(id));
        writeFileSync(join(out, "published", `${id}.json`), asJson(withRelease(before, record, owner)));
        tags.push(tag);
    }
    return tags;
}

/** What stands on the page of a release. */
function notesOf(manifest, { news, sha256 }) {
    const may = (manifest.may ?? []).flatMap(grantsOf).map((grant) => `- ${meaningOf(grant)}`);
    const rights = may.length > 0 ? may : ["- Calculate from what it is given, and nothing else"];
    const says = [manifest.description, "", ...(news ? [news, ""] : []), "Its code may:", "", ...rights];
    return [...says, "", `SHA-256: \`${sha256}\``, ""].join("\n");
}

/**
 * Who a new plugin belongs to: the account that sent it in with a form or a pull request, or `keeper` when it came
 * without either.
 */
export function ownerOn(github, keeper, root) {
    return async (id) => {
        const args = ["log", "-1", "--format=%H", "--", `plugins/${id}`];
        const commit = execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
        const [pull] = await github.ask(`/commits/${commit}/pulls`);
        if (pull === undefined) return keeper;
        const sender = await github.senderOf(pull);
        if (sender === undefined) throw new Error(`Nobody knows who has sent ${id}. Look at #${pull.number}`);
        return sender;
    };
}
