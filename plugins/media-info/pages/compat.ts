// "Check compatibility…" command: evaluates media against Web, Apple/QuickTime, TV/Direct Play, Editing, and Messaging.

import { type Call, type Page, ui, type View } from "glint";
import {
    ALL_TARGETS,
    type CompatTarget,
    evaluateCompat,
    statusChip,
    targetLabel,
} from "../media/compat.ts";
import { say } from "../words.ts";
import { gatherAndInspect, type InspectedEntry } from "./gather.ts";
import { createViewState, renderMediaView, type SingleViewState } from "./view.ts";

export async function compatCommand(call: Call): Promise<View> {
    const gathered = await gatherAndInspect(call.items, call, { quick: false, cover: false, sidecars: false });

    let chosenTarget: CompatTarget | "all" = "all";
    let selected: { entry: InspectedEntry; view: SingleViewState } | undefined;

    return (): Page => {
        if (selected) {
            return ui.page(
                selected.entry.item.name,
                ...renderMediaView(selected.entry.report, selected.view, call, {
                    item: selected.entry.item,
                    onBack: () => {
                        selected = undefined;
                    },
                }),
            );
        }

        const targets: readonly CompatTarget[] = chosenTarget === "all" ? ALL_TARGETS : [chosenTarget];
        const rows = gathered.entries.flatMap((entry) =>
            targets.map((target) => {
                const res = evaluateCompat(entry.report, target);
                return {
                    entry,
                    file: entry.item,
                    target: targetLabel(target),
                    status: statusChip(res.status),
                    rawStatus: res.status,
                    reasons: res.reasons.join("; "),
                };
            }),
        );

        const passCount = rows.filter((r) => r.rawStatus === "pass").length;
        const warnCount = rows.filter((r) => r.rawStatus === "warn").length;
        const failCount = rows.filter((r) => r.rawStatus === "fail").length;

        return ui.page(
            say("Playback compatibility"),
            ui.choice(
                say("Target"),
                chosenTarget,
                [
                    { value: "all", label: say("All targets") },
                    ...ALL_TARGETS.map((t) => ({ value: t, label: targetLabel(t) })),
                ],
                {
                    id: "compat-target",
                    change: (val) => {
                        chosenTarget = val;
                    },
                },
            ),
            ui.facts([
                [say("Ready"), { chip: String(passCount), tone: "good" }],
                [say("Caution"), warnCount > 0 ? { chip: String(warnCount), tone: "warn" } : 0],
                [say("Incompatible"), failCount > 0 ? { chip: String(failCount), tone: "bad" } : 0],
            ]),
            ui.table(
                [
                    { title: say("File"), value: "file" },
                    { title: say("Target"), value: "target" },
                    { title: say("Status"), value: "status" },
                    { title: say("Details"), value: "reasons" },
                ],
                rows,
                {
                    id: "compat-table",
                    open: (row) => {
                        selected = { entry: row.entry, view: createViewState() };
                    },
                },
            ),
            ui.button(say("Close")),
        );
    };
}
