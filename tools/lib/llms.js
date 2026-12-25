// What coding agents read on the web: `llms.txt`, which says where everything is, and `llms-full.txt`, which has all that
// is needed to write a plugin in one file.

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SITE = "https://shadijhade.github.io/glint-plugins";
const RAW = "https://raw.githubusercontent.com/shadijhade/glint-plugins/master";

/** What is in the one file, in the order in which it is best read. */
const PAGES = [
    ["ADVANCED.md", "Build a large plugin", "how to plan, lay out, test and send in one. Agents begin here"],
    ["sdk/begin/AGENTS.md", "Rules", "what the code of every plugin keeps to"],
    ["sdk/glint.d.ts", "The module `glint`", "all that the code can do, with examples"],
    ["sdk/plugin.schema.json", "plugin.json", "each key, and what it can say"],
    ["sdk/test.d.ts", "The module `glint/test`", "what tests can do"],
    ["REFERENCE.md", "Everything a plugin can do", "rights, limits and where things are"],
    ["RECIPES.md", "Recipes", "small plugins that work"],
    ["GUIDE.md", "The guide", "from nothing to the marketplace with Glint, and what is turned down"],
];

/** What is too long for the one file, and is searched rather than read. */
const LISTS = [
    ["sdk/signs.d.ts", "The names of signs", "each `icon` there is, with the words that people look for it by"],
];

const ABOUT = [
    "# Plugins for Glint",
    "",
    "> Glint is a file explorer for Windows. A plugin adds commands, previews, thumbnails, columns, marks, answers in Ctrl+K",
    "> and pages of its own. It is written in TypeScript or JavaScript against the module `glint`, and runs as it is, without",
    "> a build.",
    "",
].join("\n");

/** The two files, by their paths on the site, from the repository at `root`. */
export function textsFor(root) {
    const linesOf = (pages) => pages.map(([path, title, about]) => `- [${title}](${RAW}/${path}): ${about}`);
    const all = PAGES.map(([path]) => {
        const text = readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n").trim();
        return `<file path="${path}">\n${text}\n</file>\n`;
    });
    const whole = `- [All of this in one file](${SITE}/llms-full.txt)`;
    const toSearch = ["", "## To look something up", "", ...linesOf(LISTS)];
    const index = [ABOUT, "## To write a plugin", "", whole, ...linesOf(PAGES), ...toSearch, ""].join("\n");
    return new Map([
        ["llms.txt", Buffer.from(index)],
        ["llms-full.txt", Buffer.from([ABOUT, ...all].join("\n"))],
    ]);
}
