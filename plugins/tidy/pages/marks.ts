// Quiet folder marks: only shown on folders the person pinned to their Tidy Desk.

import type { Item, Marks } from "glint";
import { collectScope } from "../tidy/collect.ts";
import { runRecipe } from "../tidy/recipes.ts";
import { applyCustomRules } from "../tidy/rules.ts";
import { findDesk, loadBadgesEnabled, loadRules } from "../tidy/storage.ts";
import { DEFAULT_OPTIONS, type Proposal } from "../tidy/types.ts";
import { say } from "../words.ts";
import { recipeLabel } from "./tidy.ts";

/** Maximum per-file marks emitted on a folder so very large folders stay snappy. */
const MAX_FILE_MARKS = 500;

/** Emits a folder summary mark and short destination badges on pinned Tidy Desk folders. */
export async function deskMarks(folder: Item): Promise<Marks> {
    if (!(await loadBadgesEnabled())) return {};
    const desk = await findDesk(folder.path);
    if (!desk) return {};

    const options = { ...DEFAULT_OPTIONS, ...(desk.options ?? {}) };
    const scope = await collectScope([folder], {
        includeHidden: options.includeHidden,
        verifyCopies: false,
        inspectSubfolders: false,
    });

    const proposals =
        desk.mode === "rules"
            ? applyCustomRules(scope, await loadRules()).proposals
            : runRecipe(desk.recipe, scope, options);

    const modeName = desk.mode === "rules" ? say("Custom rules") : recipeLabel(desk.recipe);
    const marks: Marks = {};

    if (proposals.length === 0) {
        marks["."] = {
            text: say("All tidy"),
            tone: "good",
            tip: say("Tidy Desk ({mode}): nothing matches right now", { mode: modeName }),
        };
        return marks;
    }

    marks["."] = {
        text: say("{n} to tidy", { n: proposals.length }),
        tone: "info",
        tip: say("Tidy Desk ({mode}): right-click and choose Tidy up… to preview and apply", { mode: modeName }),
    };

    for (const proposal of proposals.slice(0, MAX_FILE_MARKS)) {
        marks[proposal.item.name] = markForProposal(proposal);
    }
    return marks;
}

function markForProposal(proposal: Proposal) {
    if (proposal.action === "recycle") {
        return {
            text: say("Recycle"),
            tone: "warn" as const,
            tip: `${say("Tidy")}: ${proposal.reason}`,
        };
    }
    if (proposal.action === "rename") {
        return {
            text: say("Rename"),
            tone: "info" as const,
            tip: `${proposal.item.name} → ${proposal.toName}`,
        };
    }
    const top = proposal.folder.split("\\")[0] || proposal.folder;
    const short = top.length > 10 ? `${top.slice(0, 9)}…` : top;
    return {
        text: `→ ${short}`,
        tone: "info" as const,
        tip:
            proposal.action === "both"
                ? `${proposal.folder}\\${proposal.toName} (${proposal.reason})`
                : `${proposal.folder} (${proposal.reason})`,
    };
}
