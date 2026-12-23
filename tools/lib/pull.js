// What a pull request changes. It brings one plugin, new or in a later version, by whoever it belongs to.

import { execFileSync } from "node:child_process";
import { readManifest } from "../../sdk/check/manifest.js";
import { ROBOT, accountOf } from "./github.js";
import { publishedIn } from "./market.js";
import { freshGrants, sendingFaults } from "./sending.js";

/** A file that is no program and no link. Git knows folders of other repositories besides. */
const PLAIN = "100644";

const git = (root, ...args) =>
    execFileSync("git", args, {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
    });

/** The files that the merge at `HEAD` changes in the repository in `root`, with the kind that each has after it. */
export function changesIn(root) {
    const said = git(root, "diff", "--raw", "-z", "--no-renames", "HEAD^1", "HEAD").split("\0");
    return Array.from({ length: Math.floor(said.length / 2) }, (_, at) => {
        const [, mode, , , status] = said[2 * at].split(" ");
        return { path: said[2 * at + 1], isGone: status === "D", isPlain: status === "D" || mode === PLAIN };
    });
}

/** The plugin.json of the plugin `id` in the repository in `root`, before the merge or after it. */
function manifestIn(root, commit, id) {
    try {
        return readManifest(git(root, "show", `${commit}:plugins/${id}/plugin.json`)).manifest;
    } catch {
        return undefined;
    }
}

/**
 * Looks at a pull request: `root` has the repository with its merge at `HEAD`, and `data` the branch of that name.
 * `author` is the number of the GitHub account that has opened it, and `keeper` that of the repository's owner.
 *
 * `ids` are the plugins that it brings, `removed` those that it takes away, and `faults` what is wrong with the request
 * itself. `sent` has for each plugin what is wrong with who sends it, and the rights that it is the first time asking
 * for.
 */
export function readPull({ root, data, author, keeper }) {
    const changes = changesIn(root);
    const idOf = ({ path }) => /^plugins\/([^/]+)\//.exec(path)?.[1];
    const ids = [...new Set(changes.map(idOf).filter(Boolean))];
    const outside = changes.filter((change) => !idOf(change)).map(({ path }) => path);
    // What came by a form has the name of whoever filled that in on its commit.
    const isMade = author === ROBOT.id;
    const sender = isMade ? accountOf(git(root, "log", "-1", "--format=%ae", "HEAD^2").trim()) : author;
    const isKeeper = sender !== undefined && sender === keeper;
    const faults = changes
        .filter(({ isPlain }) => !isPlain)
        .map(({ path }) => `${path} is no plain file, but a link or a program`);
    if (outside.length > 0 && !isKeeper) {
        const some = outside.slice(0, 5).join(", ");
        faults.push(`It changes ${some}. A pull request with a plugin changes only that plugin's folder`);
    }
    if (ids.length > 1 && !isKeeper) faults.push(`It changes ${ids.join(" and ")}. Send each plugin by itself`);
    if (changes.length === 0) faults.push("It changes nothing");

    const published = publishedIn(data);
    const there = ids.filter((id) => git(root, "ls-tree", "HEAD", `plugins/${id}`) !== "");
    const before = (id) => manifestIn(root, "HEAD^1", id);
    const sent = there.map((id) => {
        const manifest = manifestIn(root, "HEAD", id);
        const faults = sendingFaults({ id, manifest, sender, keeper, published, manifestOf: before });
        return [id, { faults, fresh: freshGrants(manifest, before(id)) }];
    });
    return { ids: there, removed: ids.filter((id) => !there.includes(id)), faults, sent: new Map(sent) };
}
