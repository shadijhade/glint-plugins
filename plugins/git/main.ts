// Git: what has changed in a repository, what goes into its next commit, and who changed what and when.

import { plugin } from "glint";
import { changedBy, lastCommit } from "./columns.ts";
import { marks } from "./marks.ts";
import { blame } from "./pages/blame.ts";
import { branches } from "./pages/branches.ts";
import { changes } from "./pages/changes.ts";
import { commit } from "./pages/commit.ts";
import { history } from "./pages/history.ts";
import { stash } from "./pages/stashes.ts";

export default plugin({
    commands: { commit, history, changes, blame, stash, branches },
    columns: { lastCommit, changedBy },
    marks: { marks },
});
