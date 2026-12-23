// What the marketplace is made of: the packages of the plugins, the list that Glint reads (`index.json`), the numbers
// of installs (`counts.json`), and a page on the web.
//
// `published/<id>.json` in the branch `data` has what is out of a plugin. Nothing here asks GitHub for it.

import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { filesIn, iconOf, isPacked, newsOf, pageOf, picturesOf, typeOf } from "../../sdk/check/folder.js";
import { compareVersions, versionOf } from "../../sdk/check/manifest.js";
import { textOf } from "../../sdk/check/text.js";
import { badgeOf, pagesWith } from "./page.js";
import { zipOf } from "./zip.js";

const FORMAT = 1;
const REPOSITORY = "https://github.com/shadijhade/glint-plugins";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const asJson = (value) => `${JSON.stringify(value, undefined, 2)}\n`;

/** The names of the folders in `plugins`. */
export function idsIn(root) {
    const plugins = join(root, "plugins");
    if (!existsSync(plugins)) return [];
    const entries = readdirSync(plugins, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory());
    return folders.map((entry) => entry.name).sort();
}

/** What is out of each plugin, as the branch `data` has it in the folder at `data`. */
export function publishedIn(data) {
    const folder = data && join(data, "published");
    if (!folder || !existsSync(folder)) return new Map();
    const names = readdirSync(folder).filter((name) => name.endsWith(".json"));
    return new Map(names.map((name) => [name.slice(0, -5), JSON.parse(readFileSync(join(folder, name), "utf8"))]));
}

/** The package of a plugin with these `files`, and what the list has to say of this release. */
export function release(files, manifest, date) {
    const zip = zipOf([...files].filter(([path]) => isPacked(path)));
    const { $schema, ...kept } = manifest;
    const changes = files.has("CHANGELOG.md") ? textOf(files.get("CHANGELOG.md")) : "";
    const news = newsOf(changes, manifest.version);
    return { zip, record: { manifest: kept, date, ...(news && { news }), size: zip.length, sha256: sha256(zip) } };
}

/** What was out of a plugin, and `record` besides. `owner` is the number of the GitHub account it belongs to. */
export function withRelease(published, record, owner) {
    const before = published ?? { since: record.date, owner, releases: [] };
    return { ...before, releases: [record, ...before.releases] };
}

/**
 * Those of `releases`, the latest first, that some Glint would take: an older one only where all later need a later
 * Glint.
 */
function neededOf(releases) {
    const least = ({ manifest }) => (versionOf(manifest.glint) ? manifest.glint : `${manifest.glint ?? "0.0"}.0`);
    const latest = releases.toSorted((a, b) => compareVersions(b.manifest.version, a.manifest.version));
    const needsMore = (one, later) => compareVersions(least(one), least(later)) < 0;
    return latest.filter((one, at) => latest.slice(0, at).every((later) => needsMore(one, later)));
}

/**
 * The files of the marketplace's site, by their paths. `plugins` has the files of each plugin, `published` what is out
 * of it, and `glint` is the number of the account whose plugins are Glint's own. `pages` are the files in `site/`.
 */
export function siteOf({ plugins, published, revoked, counts, glint, pages, addressOf = onGitHub }) {
    const site = new Map();
    const hosted = (bytes, type) => {
        const at = `files/${sha256(bytes)}.${type}`;
        site.set(at, bytes);
        return { at, size: bytes.length, sha256: sha256(bytes) };
    };
    const offered = [...published].filter(([id]) => plugins.has(id));
    const offers = offered.map(([id, { since, owner, releases }]) => {
        const files = plugins.get(id);
        const icon = iconOf(files);
        const needed = neededOf(releases);
        const pictures = picturesOf(files).map((path) => hosted(files.get(path), typeOf(path)));
        return {
            id,
            ...(owner === glint && { by: "glint" }),
            since,
            source: `${REPOSITORY}/tree/${id}-${needed[0].manifest.version}/plugins/${id}`,
            ...(icon && { icon: hosted(files.get(icon), typeOf(icon)) }),
            page: hosted(Buffer.from(pageOf(textOf(files.get("README.md")) ?? "")), "md"),
            ...(pictures.length > 0 && { pictures }),
            releases: needed.map(({ manifest, date, news, size, sha256 }) => ({
                manifest,
                date,
                ...(news && { news }),
                file: { at: addressOf(id, manifest.version), size, sha256 },
                update: addressOf(id, manifest.version, "update"),
            })),
        };
    });
    site.set("index.json", Buffer.from(asJson({ format: FORMAT, plugins: offers, revoked })));
    site.set("counts.json", Buffer.from(asJson(counts)));
    const textAt = ({ at }) => site.get(at).toString("utf8");
    for (const [path, bytes] of pages ? pagesWith(pages, offers, counts, textAt) : []) site.set(path, bytes);
    const installs = offers.reduce((sum, { id }) => sum + (counts[id] ?? 0), 0);
    site.set("badges/plugins.json", badgeOf("plugins", offers.length, "ffb900"));
    site.set("badges/installs.json", badgeOf("installs", installs, "e3008c"));
    return site;
}

/**
 * Where GitHub has a release of a plugin. The same bytes are there under a second name, for updates: they are counted
 * apart.
 */
function onGitHub(id, version, name = `${id}-${version}`) {
    return `${REPOSITORY}/releases/download/${id}-${version}/${name}.zip`;
}

/** How often each plugin was installed, by what GitHub's API says of the `releases`. Updates aren't counted. */
export function countsOf(releases) {
    const counts = {};
    for (const { tag_name: tag, assets } of releases) {
        const [, id] = /^(.+)-\d+\.\d+\.\d+$/.exec(tag) ?? [];
        const file = assets.find((asset) => asset.name === `${tag}.zip`);
        if (id && file) counts[id] = (counts[id] ?? 0) + file.download_count;
    }
    return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The numbers of installs that the branch `data` has, in the folder at `data`. */
export function countsIn(data) {
    const file = data && join(data, "counts.json");
    return file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** The files of all plugins in the folder `plugins`, by their ids. */
export const pluginsIn = (root) => new Map(idsIn(root).map((id) => [id, filesIn(join(root, "plugins", id)).files]));

/** The files of the page on the web. */
export const pagesIn = (root) => filesIn(join(root, "site")).files;

/** What was taken out of the marketplace, with the versions and the reason. */
export const revokedIn = (root) => JSON.parse(readFileSync(join(root, "revoked.json"), "utf8"));
