// Says what was found: in a terminal, and as what GitHub shows with a plugin that was sent in.
//
// All that comes from the plugin is shown as the text that it is: it can't make links or call people in GitHub's name.

import { isPacked } from "../../sdk/check/folder.js";
import { grantsOf } from "../../sdk/check/manifest.js";
import { said } from "../../sdk/check/text.js";

/** What each right lets a plugin do, for who reads its code. */
const MEANINGS = [
    [/^read:chosen$/, () => "Read the files and folders that it is used on"],
    [/^read:beside$/, () => "Read the files beside those that it is used on, and in the folders there"],
    [/^read:shown$/, () => "Read what is in the folders that are opened"],
    [/^read:picked$/, () => "Read the folders that the person picks for it"],
    [/^read:(.+)$/, (place) => `Read ${code(place)}`],
    [/^write:beside$/, () => "Write new files beside those that it is used on"],
    [/^write:chosen$/, () => "Change the files that it is used on"],
    [/^write:picked$/, () => "Write into the folders that the person picks for it"],
    [/^plan$/, () => "Suggest what to move, rename or recycle, which Glint asks about and does"],
    [/^reach:added$/, () => "Reach the servers that the person adds"],
    [/^reach:nearby$/, () => "Reach other devices in the person's network"],
    [/^reach:(.+)$/, (host) => `Reach ${code(host)} on the internet`],
    [/^run:(.+)$/, (program) => `**Start ${code(program)}, which can do all that the person can**`],
    [/^looks$/, () => "Change how Glint looks, and save themes"],
    [/^agents$/, () => "Offer tools to the person's own agent, such as Claude Code, and ask it for something"],
];

/** What each step of the check is called, as in Glint. `sending` and `card` are what is only looked at here. */
const TITLES = {
    sending: "Who sends it",
    files: "Files",
    manifest: "plugin.json",
    news: "What's new",
    code: "Code",
    packages: "Packages",
    types: "Types",
    start: "Start",
    tests: "Tests",
    card: "Description and picture",
};

/** How much of a page GitHub takes, in characters. */
const LONGEST_PAGE = 60_000;

export function meaningOf(grant) {
    for (const [pattern, say] of MEANINGS) {
        const found = pattern.exec(grant);
        if (found) return say(found[1]);
    }
    return code(grant);
}

/**
 * `text` in Markdown, as it is: with nothing of it as a link, a picture, a style, or the name of an account or an
 * issue.
 */
export function plain(text) {
    const escaped = String(text)
        .replace(/\s+/g, " ")
        .replace(/[\\`*_{}[\]<>()#|~!&]/g, "\\$&");
    // GitHub makes links of these by itself, unless something stands behind them. Nobody sees that.
    return escaped.replace(/@|#(?=\d)|:\/\/|\bwww\./g, "$&\u2060");
}

/** `text` as code in Markdown. */
function code(text) {
    const inLine = String(text).replace(/\s+/g, " ");
    const fence = fenceFor(inLine, 1);
    return fence.length === 1 ? `\`${inLine}\`` : `${fence} ${inLine} ${fence}`;
}

/** As many backticks as `text` has nowhere in a row, and at least `least`. */
function fenceFor(text, least) {
    const longest = Math.max(0, ...Array.from(text.matchAll(/`+/g), ([found]) => found.length));
    return "`".repeat(Math.max(least, longest + 1));
}

/** The name and the version of a plugin. */
export const nameOf = ({ id, manifest }) => [manifest?.name ?? id, manifest?.version].filter(Boolean).join(" ");

const notesOf = ({ passed }) => (passed === undefined ? "" : ` (${passed} passed)`);

/** What the check found, for a terminal. */
export function inTerminal({ steps, isFine, ...plugin }) {
    const lines = [`${isFine ? "✓" : "✗"} ${nameOf(plugin)}`];
    for (const { name, faults, printed, ...step } of steps) {
        lines.push(`  ${faults.length === 0 ? "✓" : "✗"} ${TITLES[name]}${notesOf(step)}`);
        lines.push(...faults.map((fault) => `      ${said(fault).replaceAll("\n", "\n      ")}`));
        if (printed) lines.push("", printed, "");
    }
    return lines.join("\n");
}

/** The faults that the check found, as a list in Markdown. */
export const faultsInMarkdown = ({ steps }) =>
    steps.flatMap(({ faults }) => faults.map((fault) => `- ${plain(said(fault))}`));

/** What the check found, in Markdown. `fresh` are the rights that the plugin asks for now and didn't before. */
export function inMarkdown({ files, steps, isFine, ...plugin }, fresh = new Set()) {
    const { manifest } = plugin;
    const lines = [`## ${plain(nameOf(plugin))}`, ""];
    if (manifest) {
        const about = [manifest.description, manifest.author, manifest.license];
        lines.push(about.map((text) => plain(text ?? "?")).join(" · "), "");
    }
    lines.push("### What its code may do", "", ...rightsIn(manifest, fresh));
    const packed = [...files].filter(([path]) => isPacked(path));
    const size = packed.reduce((sum, [, bytes]) => sum + bytes.length, 0);
    const what = `${packed.length} files with ${Math.ceil(size / 1024)} KB come along.`;
    lines.push("", "### What was looked at", "", what, "", ...stepsInMarkdown(steps));
    const end = isFine ? "All of it is as it should be." : "Some of it has to be put right.";
    return shortened([...lines, "", end, ""].join("\n"));
}

function rightsIn(manifest, fresh) {
    const may = [manifest?.may ?? []].flat().filter((entry) => Object(entry) === entry);
    if (may.length === 0) return ["Nothing but calculate from what it is given."];
    return may.flatMap((entry) => {
        const grants = grantsOf(entry);
        const isNew = (grant) => (fresh.has(grant) ? "**New:** " : "");
        const why = plain(entry.why ?? "It doesn't say why");
        return [...grants.map((grant) => `- ${isNew(grant)}${meaningOf(grant)}`), `  <br>_${why}_`];
    });
}

/** The steps of the check, as a list. */
export function stepsInMarkdown(steps) {
    return steps.flatMap(({ name, faults, printed, ...step }) => {
        const lines = [`- ${faults.length === 0 ? "✅" : "❌"} ${TITLES[name] ?? plain(name)}${notesOf(step)}`];
        lines.push(...faults.map((fault) => `  - ${plain(said(fault))}`));
        if (printed) {
            const fence = fenceFor(printed, 3);
            const text = printed.slice(-6_000);
            lines.push(
                "",
                "<details><summary>What the tests printed</summary>",
                "",
                fence,
                text,
                fence,
                "",
                "</details>",
                "",
            );
        }
        return lines;
    });
}

/** `page` as far as GitHub takes it. */
export function shortened(page) {
    return page.length <= LONGEST_PAGE ? page : `${page.slice(0, LONGEST_PAGE)}\n\n…`;
}
