// Who may send in what: the same rules for a form and for a pull request.

import { compareVersions, grantsOf, versionOf } from "../../sdk/check/manifest.js";

/**
 * What is wrong with sending in the plugin `id` with this `manifest`, apart from what is wrong with the plugin itself.
 *
 * @param {object} sent
 * @param {number} sent.sender The number of the GitHub account that sends it.
 * @param {number} sent.keeper That of the repository's owner, who may send everything.
 * @param {Map<string, object>} sent.published What is out of each plugin.
 * @param {(id: string) => object | undefined} sent.manifestOf The plugin.json of one that is here.
 * @param {number} [sent.waitsFor] Whose plugin of this name waits to be read.
 */
export function sendingFaults({ id, manifest, sender, keeper, published, manifestOf, waitsFor }) {
    const out = published.get(id);
    const isKeeper = sender !== undefined && sender === keeper;
    const faults = versionFaults(out, manifest);
    if (isKeeper) return faults;
    const owner = out ? out.owner : waitsFor;
    if (owner !== undefined && owner !== sender) {
        const other = "Give the folder of yours another name, or offer them your change in an issue";
        return [{ text: `There is a plugin called ${id} by somebody else. ${other}` }, ...faults];
    }
    if (out === undefined) faults.push(...likenessFaults(id, manifest, [...published.keys()], manifestOf));
    // Nobody can read one, and Glint runs none that its own makers haven't signed.
    if (manifest?.native !== undefined) {
        const text = "Only Glint's own plugins have a program for their code. Send its code, with `main`";
        faults.push({ text, file: "plugin.json" });
    }
    if (/\bglint\b/i.test(manifest?.author ?? "")) {
        const text = `Its author can't be called ${JSON.stringify(manifest.author)}`;
        faults.push({ text, file: "plugin.json" });
    }
    return faults;
}

function versionFaults(out, manifest) {
    const latest = out?.releases[0]?.manifest.version;
    if (latest === undefined || !versionOf(manifest?.version)) return [];
    const isLater = compareVersions(manifest.version, latest) > 0;
    const text = `${latest} is out already. Give this one a higher \`version\` than that`;
    return isLater ? [] : [{ text, file: "plugin.json" }];
}

/** Whether a new plugin would be taken for one of those that are `known`. */
function likenessFaults(id, manifest, known, manifestOf) {
    const titleIn = (manifest) => (typeof manifest?.name === "string" ? manifest.name.toLowerCase() : undefined);
    const title = titleIn(manifest);
    // In a short name, one letter makes another word of it: "git" and "gif".
    const isNear = (other) => Math.min(id.length, other.length) > 4 && distance(id, other) <= 1;
    const isLike = (other) => isNear(other) || (title !== undefined && titleIn(manifestOf(other)) === title);
    const like = known.find((other) => other !== id && isLike(other));
    return like === undefined ? [] : [{ text: `It would be taken for the plugin "${like}". Give it another name` }];
}

/** How many letters have to be put in, left out or changed to make `b` of `a`. */
export function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, at) => at);
    for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
            next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        row = next;
    }
    return row.at(-1);
}

/** The rights that `manifest` asks for and the version `before` it didn't. In a plugin's first version, none is new. */
export function freshGrants(manifest, before) {
    const grants = (manifest) => new Set([manifest?.may ?? []].flat().flatMap(grantsOf));
    return before === undefined ? new Set() : grants(manifest).difference(grants(before));
}
