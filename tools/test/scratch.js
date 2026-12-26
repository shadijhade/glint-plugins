// What the tests of the tools have in common.

import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The smallest plugin that Glint begins a new one with. */
const BEGIN = fileURLToPath(new URL("../../sdk/begin/command", import.meta.url));

export const ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" fill="#268"/></svg>';

/** The smallest picture there is, for a plugin's page. */
export const PICTURE = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
);

/** A new folder that is gone once the test `t` is over. */
export function scratch(t) {
    const folder = mkdtempSync(join(tmpdir(), "glint-plugins-"));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    return folder;
}

/** Writes `files`, by their paths, into `folder`. What is neither a text nor bytes becomes JSON. */
export function withFiles(folder, files) {
    for (const [path, content] of Object.entries(files)) {
        const isWhole = typeof content === "string" || Buffer.isBuffer(content);
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), isWhole ? content : JSON.stringify(content));
    }
    return folder;
}

/** Puts a small plugin into the repository at `root`, with the keys of `set` in its plugin.json. */
export function pluginIn(root, id, set = {}, files = {}) {
    const folder = join(root, "plugins", id);
    cpSync(BEGIN, folder, { recursive: true });
    return withFiles(folder, { "plugin.json": manifestOf(id, set), "icon.svg": ICON, ...files });
}

/** A plugin.json that fits that plugin's code. */
export function manifestOf(id, set = {}) {
    return {
        name: id,
        version: "1.0.0",
        description: "Counts the lines and words of text files, and saves the numbers next to them",
        author: "Ada",
        license: "MIT",
        categories: ["documents"],
        main: "main.ts",
        commands: [{ label: "Count words", call: "count" }],
        may: [
            { read: "chosen", why: "To count the words in the files" },
            { write: "beside", why: "To save the numbers next to them" },
        ],
        ...set,
    };
}

const AS_ADA = ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", "-c", "core.autocrlf=false"];

export function git(root, ...args) {
    const stdio = ["ignore", "pipe", "ignore"];
    return execFileSync("git", [...AS_ADA, ...args], { cwd: root, encoding: "utf8", stdio });
}

/** Puts all that is in the repository at `root` into a commit. */
export function commit(root, ...args) {
    git(root, "add", "--all", "--force");
    git(root, "commit", "--quiet", "--allow-empty", "--message=One more", ...args);
}
