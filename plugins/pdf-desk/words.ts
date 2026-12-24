// What PDF Desk says to the person.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{name} (pages {list})": { one: "{name} (page {list})", other: "{name} (pages {list})" },
        "There are only {n} pages, and no page {page}": {
            one: "There is only one page, and no page {page}",
            other: "There are only {n} pages, and no page {page}",
        },
        "Make {n} files": { one: "Make {n} file", other: "Make {n} files" },
        "{n} files are written": { one: "{n} file is written", other: "{n} files are written" },
        "{n} copies are written": { one: "The copy is written", other: "{n} copies are written" },
        "{n} files are changed": { one: "The file is changed", other: "{n} files are changed" },
    },
});
