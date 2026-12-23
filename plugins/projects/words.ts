// The words of the plugin.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{folder}: {n} files so far": { one: "{folder}: {n} file so far", other: "{folder}: {n} files so far" },
        "{n} of {all} projects have work that isn't on a server yet.": {
            one: "{n} of {all} projects has work that isn't on a server yet.",
            other: "{n} of {all} projects have work that isn't on a server yet.",
        },
    },
});
