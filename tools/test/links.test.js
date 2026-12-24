// The pages for people: whatever they lead to in this repository is there.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const HERE = "https://github.com/shadijhade/glint-plugins/blob/master/";
const PAGES = ["README.md", "GUIDE.md", "ADVANCED.md", "RECIPES.md", "REFERENCE.md", "AGENTS.md"];
const FOR_KEEPERS = [".github/CONTRIBUTING.md", ".github/MAINTAINING.md"];

/** The page at `path` without its boxes of code, where a `#` begins no heading. */
const pageAt = (path) =>
    readFileSync(path, "utf8")
        .replaceAll("\r\n", "\n")
        .replace(/^( *)```[^]*?^\1```$/gm, "");

/** The names by which GitHub knows the headings of a `page`. */
function headingsIn(page) {
    const said = Array.from(page.matchAll(/^#+ (.+)$/gm), ([, heading]) =>
        heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"),
    );
    return new Set(
        said.map((heading) =>
            heading
                .toLowerCase()
                .replace(/[^\p{L}\p{N} _-]/gu, "")
                .replaceAll(" ", "-"),
        ),
    );
}

for (const name of [...PAGES, ...FOR_KEEPERS]) {
    test(`what ${name} leads to is there`, () => {
        const path = join(ROOT, name);
        const links = Array.from(pageAt(path).matchAll(/\]\(([^)\s]+)\)/g), ([, link]) => link);
        for (const link of links) {
            const isElsewhere = /^[a-z]+:/.test(link) && !link.startsWith(HERE);
            if (isElsewhere) continue;
            const [file, heading] = link.replace(HERE, "").split("#");
            const from = link.startsWith(HERE) ? ROOT : dirname(path);
            const to = file === "" ? path : resolve(from, file);
            assert.ok(existsSync(to), `${link} isn't there`);
            if (heading) assert.ok(headingsIn(pageAt(to)).has(heading), `${basename(to)} has no heading "${heading}"`);
        }
    });
}
