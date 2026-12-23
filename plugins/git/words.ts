// The words of the plugin.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{n} commits to push": { one: "{n} commit to push", other: "{n} commits to push" },
        "{n} commits to pull": { one: "{n} commit to pull", other: "{n} commits to pull" },
        "{n} commits are pulled": { one: "{n} commit is pulled", other: "{n} commits are pulled" },
        "{n} commits so far": { one: "{n} commit so far", other: "{n} commits so far" },
        "Commit {n} files": { one: "Commit {n} file", other: "Commit {n} files" },
        "Put {n} files away": { one: "Put {n} file away", other: "Put {n} files away" },
        "{path} ({n} files)": { one: "{path} ({n} file)", other: "{path} ({n} files)" },
        "{n} more changes are elsewhere in it": {
            one: "{n} more change is elsewhere in it",
            other: "{n} more changes are elsewhere in it",
        },
        "{n} files are staged in part. Under “Staged” is what you staged of them, and under “Changed” all that is in them now":
            {
                one: "{n} file is staged in part. Under “Staged” is what you staged of it, and under “Changed” all that is in it now",
                other: "{n} files are staged in part. Under “Staged” is what you staged of them, and under “Changed” all that is in them now",
            },
    },
});
