// What comes of a plugin that was sent in with the form: a pull request with it, which waits to be read, and an answer
// for whoever sent it. None of the plugin's code runs where this does.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cardFaults } from "../../sdk/check/card.js";
import { folderFaults } from "../../sdk/check/folder.js";
import { readManifest, versionOf } from "../../sdk/check/manifest.js";
import { ROBOT, addressOf } from "./github.js";
import { faultsInMarkdown, inMarkdown, nameOf, plain, shortened, stepsInMarkdown } from "./report.js";
import { freshGrants, sendingFaults } from "./sending.js";
import { isSubmission, putInto, sentWith } from "./submission.js";

/** The branch that plugins come into. */
const BASE = "master";

/** What an answer begins with, by which it is found again. Nobody sees it. */
const MARK = "<!-- answer -->";

/**
 * Takes the plugin in `issue`, once a machine that has no say here has looked at it and found `steps`, which are
 * missing where that went wrong. `root` has this repository at its latest commit. Gives whether nothing went wrong,
 * whatever was found.
 */
export async function propose({ root, issue, steps, published, keeper, github, get = fetch }) {
    const { id, files, manifest, fault } = await sentWith(issue.body, get);
    if (fault) {
        await answer(github, issue, refusal("What you sent", [{ faults: [fault] }]));
        return true;
    }
    const plugin = { id, manifest };
    await tidyUp(github, issue, plugin);
    // Its code was run, or something was found before that.
    const isWhole = steps?.some(({ name, faults }) => name === "start" || faults.length > 0);
    if (!isWhole) {
        await answer(github, issue, `${bold(plugin)} couldn't be looked at. ${NOT_YOURS}`);
        return false;
    }
    const branch = `submission/${id}`;
    const open = await github.pullOf(branch);
    const sender = issue.user.id;
    const sending = sendingFaults({
        ...plugin,
        sender,
        keeper,
        published,
        manifestOf: (id) => manifestIn(root, id),
        waitsFor: open && (await github.senderOf(open)),
    });
    // The other machine has run the plugin's code since it looked at its files, so that is done here once more.
    const own = [
        { name: "files", faults: folderFaults({ files, others: [] }) },
        { name: "card", faults: cardFaults({ manifest, files }) },
    ].filter(({ faults }) => faults.length > 0);
    const others = steps.filter(({ name }) => !own.some((step) => step.name === name));
    const all = [{ name: "sending", faults: sending }, ...own, ...others];
    const isFine = all.every(({ faults }) => faults.length === 0);
    if (!isFine) {
        await answer(github, issue, refusal(bold(plugin), all));
        return true;
    }
    const fresh = freshGrants(manifest, manifestIn(root, id));
    push(root, { ...plugin, files, branch, issue, isThere: open !== undefined });
    const report = inMarkdown({ ...plugin, files, steps: all, isFine }, fresh);
    const whose = whoSends({ id, sender, published });
    const body = shortened(
        `Sent in by @${issue.user.login} with #${issue.number}. ${whose}\n\nCloses #${issue.number}\n\n${report}`,
    );
    const title = nameOf(plugin);
    const pull = open
        ? await github.ask(`/pulls/${open.number}`, { method: "PATCH", body: { title, body } })
        : await github.ask("/pulls", { method: "POST", body: { title, body, head: branch, base: BASE } });
    await answer(github, issue, acceptance(plugin, all, pull.number));
    return true;
}

/** At most so many faults of a step are told, each with so many characters. */
const [MOST_FAULTS, LONGEST_FAULT] = [50, 1_000];

/**
 * The steps that are written down in `text`. The machine that did so has run the plugin's code, so nothing is taken
 * from it but what has to be there.
 */
export function stepsIn(text) {
    const inShort = (text) => String(text).slice(0, LONGEST_FAULT);
    return JSON.parse(text).map(({ name, faults, passed, printed }) => ({
        name: inShort(name),
        faults: faults.slice(0, MOST_FAULTS).map(({ text, file, line }) => ({
            text: inShort(text),
            ...(file && { file: inShort(file) }),
            ...(line && { line: Number(line) }),
        })),
        ...(passed !== undefined && { passed: Number(passed) }),
        ...(printed && { printed: String(printed) }),
    }));
}

const NOT_YOURS = "That isn't because of what you sent. It is looked at again once somebody has seen this.";

const bold = (plugin) => `**${plain(nameOf(plugin))}**`;

/** The plugin.json of a plugin that is here. */
function manifestIn(root, id) {
    try {
        return readManifest(readFileSync(join(root, "plugins", id, "plugin.json"), "utf8")).manifest;
    } catch {
        return undefined;
    }
}

/** What else of theirs is here, for who reads the code. */
function whoSends({ id, sender, published }) {
    const latest = published.get(id)?.releases[0].manifest.version;
    if (latest !== undefined) return `The version before it is ${latest}.`;
    const others = [...published].filter(([, { owner }]) => owner === sender).map(([other]) => other);
    return others.length === 0 ? "It is their first plugin here." : `They have others here: ${others.join(", ")}.`;
}

function refusal(what, steps) {
    const again =
        'Put that right and press "Send it in…" in Glint once more. Or edit this issue and put the new file into it.';
    return [`${what} can't come in yet:`, "", ...faultsInMarkdown({ steps }), "", again].join("\n");
}

function acceptance(plugin, steps, pull) {
    const says = [
        `${bold(plugin)} is as it should be, and waits for somebody to read its code: #${pull}. That can take some days.`,
        "Once it is taken in, everybody finds it in Glint a quarter of an hour later, and this issue closes by itself.",
    ];
    const looked = ["<details><summary>What was looked at</summary>", "", ...stepsInMarkdown(steps), "", "</details>"];
    return [says.join(" "), "", ...looked].join("\n");
}

/** Says `text` in the issue, in place of what was said before. Whoever sent it hears of it each time. */
async function answer(github, { number }, text) {
    const comments = await github.ask(`/issues/${number}/comments?per_page=100`);
    const before = comments.filter(({ user, body }) => user.id === ROBOT.id && body.startsWith(MARK));
    await github.ask(`/issues/${number}/comments`, { method: "POST", body: { body: shortened(`${MARK}\n${text}`) } });
    for (const { id } of before) await github.ask(`/issues/comments/${id}`, { method: "DELETE" });
}

/** Calls the issue what the plugin is, and closes those with which the same person sent the same plugin before. */
async function tidyUp(github, issue, { id, manifest }) {
    const title = versionOf(manifest?.version) ? `${id} ${manifest.version}` : id;
    if (issue.title !== title) await github.ask(`/issues/${issue.number}`, { method: "PATCH", body: { title } });
    const query = new URLSearchParams({ creator: issue.user.login, state: "open", per_page: "100" });
    for (const other of await github.ask(`/issues?${query}`)) {
        const isSame = !other.pull_request && isSubmission(other.body) && other.title.split(" ", 1)[0] === id;
        if (!isSame || other.number >= issue.number) continue;
        const body = `Sent in again with #${issue.number}.`;
        await github.ask(`/issues/${other.number}/comments`, { method: "POST", body: { body } });
        const closed = { state: "closed", state_reason: "not_planned" };
        await github.ask(`/issues/${other.number}`, { method: "PATCH", body: closed });
    }
}

/** Puts the plugin onto its branch, in a commit that has the name of whoever sent it. */
function push(root, { id, manifest, files, branch, issue, isThere }) {
    const git = (...args) =>
        execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const folder = `plugins/${id}`;
    git("checkout", "--quiet", "-B", branch);
    putInto(join(root, folder), files);
    // Also what the repository itself has no use for, such as a folder called `out`.
    git("add", "--all", "--force", folder);
    if (isThere) {
        git("fetch", "--quiet", "--depth=1", "origin", branch);
        // Whoever changes a word in the form sends the same plugin again.
        if (git("diff", "--cached", "--name-only", "FETCH_HEAD", "--", folder) === "") return;
    }
    git(
        "-c",
        `user.name=${ROBOT.name}`,
        "-c",
        `user.email=${addressOf({ id: ROBOT.id, login: ROBOT.name })}`,
        "commit",
        "--quiet",
        `--author=${issue.user.login} <${addressOf(issue.user)}>`,
        `--message=${nameOf({ id, manifest })}`,
    );
    git("push", "--quiet", "--force", "origin", `HEAD:refs/heads/${branch}`);
}
