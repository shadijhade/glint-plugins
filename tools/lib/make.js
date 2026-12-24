// Makes a plugin in this repository, without Glint: with the same files that Glint begins one with (`sdk/begin`).

import { Buffer } from "node:buffer";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { idFaults } from "../../sdk/check/check.js";
import { filesIn } from "../../sdk/check/folder.js";
import { forRepository, putInto } from "./submission.js";

/** What a plugin can begin with. */
export const BEGINS = ["command", "preview", "column", "marks", "place", "search"];

/** A plain sheet, until the plugin has an icon of its own. */
const ICON = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">',
    '  <rect x="8" y="8" width="240" height="240" rx="56" fill="#1b74dc"/>',
    '  <path d="M80 56h64l40 40v104H80z" fill="#fff"/>',
    "</svg>",
    "",
].join("\n");

/** What a plugin in the folder `id` is called when nobody says: "Log Search" for "log-search". */
const nameFor = (id) => id.replace(/(^|-)([a-z0-9])/g, (_, dash, sign) => `${dash && " "}${sign.toUpperCase()}`);

/** Makes the plugin `id` in the repository at `root`. */
export function make(root, id, { begins = "command", name = nameFor(id), author } = {}) {
    const [fault] = idFaults(id);
    if (fault) throw new Error(fault.text);
    if (!BEGINS.includes(begins)) throw new Error(`A plugin begins with one of ${BEGINS.join(", ")}`);
    if (!author) throw new Error('Say who makes it: --author "Ada"');
    if (existsSync(join(root, "plugins", id))) {
        throw new Error(`plugins/${id} is there already`);
    }
    const { files } = filesIn(join(root, "sdk", "begin", begins));
    const textOf = (path) => readFileSync(join(root, "sdk", "begin", begins, path), "utf8");
    const line = (key, value) => `"${key}": ${JSON.stringify(value)}`;
    // As functions, as a `$` in a name means something in a text that is put in.
    const manifest = textOf("plugin.json")
        .replace(line("name", "My Plugin"), () => line("name", name))
        .replace(line("author", ""), () => line("author", author));
    files.set("plugin.json", Buffer.from(manifest));
    files.set("README.md", Buffer.from(textOf("README.md").replace("# My Plugin", () => `# ${name}`)));
    files.set("icon.svg", Buffer.from(ICON));
    putInto(join(root, "plugins", id), forRepository(files));
}
