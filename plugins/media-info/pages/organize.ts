// "Organize by specs…" command: safe, undoable rename-by-template or sort-into-folders with sidecar subtitle pairing.

import { type Call, type Page, plan, type Step, ui, type View } from "glint";
import { buildRenamePlan, buildSortPlan, type SortBy } from "../media/organize.ts";
import { say } from "../words.ts";
import { gatherAndInspect } from "./gather.ts";

const PRESETS = [
    "{name} [{res} {codec} {hdr}]",
    "{name} [{res} {codec} {bits} {audio}]",
    "{name} ({year}) [{res} {codec}]",
    "{name} [{codec} {bitrate}]",
] as const;

export async function organizeCommand(call: Call): Promise<View> {
    const gathered = await gatherAndInspect(call.items, call, { quick: false, cover: false, sidecars: true });

    let mode: "rename" | "sort" = "rename";
    let pattern: string = PRESETS[0];
    let sortBy: SortBy = "resolution";
    let includeSidecars = true;
    let doneMessage: string | undefined;

    return (): Page => {
        const changes =
            mode === "rename"
                ? buildRenamePlan(gathered.entries, pattern, includeSidecars)
                : buildSortPlan(gathered.entries, sortBy, includeSidecars);

        const actionable = changes.filter((c) => c.changed && c.mainStep);
        const sidecarCount = actionable.reduce((sum, c) => sum + c.sidecarSteps.length, 0);

        const apply = async () => {
            const steps: Step[] = [];
            for (const change of actionable) {
                if (change.mainStep) steps.push(change.mainStep);
                steps.push(...change.sidecarSteps);
            }
            if (steps.length === 0) return;
            const title =
                mode === "rename"
                    ? say("Rename {n} files by specs", { n: actionable.length })
                    : say("Sort {n} files into folders", { n: actionable.length });
            const applied = await plan(title, steps);
            if (applied.length > 0) {
                doneMessage = say("{n} steps applied (press Ctrl+Z in Glint to undo)", { n: applied.length });
            }
        };

        return ui.page(
            say("Organize by specs"),
            ui.choice(
                say("Action"),
                mode,
                [
                    { value: "rename", label: say("Rename files with spec tags") },
                    { value: "sort", label: say("Sort into subfolders") },
                ],
                {
                    id: "org-mode",
                    change: (v) => {
                        mode = v;
                        doneMessage = undefined;
                    },
                },
            ),
            mode === "rename" && [
                ui.choice(
                    say("Preset"),
                    PRESETS.includes(pattern as (typeof PRESETS)[number]) ? pattern : PRESETS[0],
                    PRESETS.map((p) => ({ value: p, label: p })),
                    {
                        id: "org-preset",
                        change: (v) => {
                            pattern = v;
                        },
                    },
                ),
                ui.input(say("Pattern"), pattern, {
                    id: "org-pattern",
                    code: true,
                    hint: say("Tokens: {name}, {res}, {dims}, {codec}, {bits}, {hdr}, {fps}, {audio}, {bitrate}, {container}, {year}"),
                    change: (v) => {
                        pattern = v;
                    },
                }),
            ],
            mode === "sort" &&
                ui.choice(
                    say("Group folders by"),
                    sortBy,
                    [
                        { value: "resolution", label: say("Resolution (4K, 1080p, 720p…)") },
                        { value: "codec", label: say("Codec (HEVC, H264, AV1, FLAC…)") },
                        { value: "hdr", label: say("Dynamic range (Dolby Vision, HDR10, SDR)") },
                        { value: "container", label: say("Container (Matroska, MP4, FLAC…)") },
                        { value: "audio", label: say("Audio quality tier") },
                    ],
                    {
                        id: "org-sort-by",
                        change: (v) => {
                            sortBy = v;
                        },
                    },
                ),
            ui.switch(say("Keep matching sidecar subtitles paired"), includeSidecars, {
                id: "org-sidecars",
                change: (v) => {
                    includeSidecars = v;
                },
            }),
            doneMessage && ui.note(doneMessage, "good"),
            sidecarCount > 0 &&
                ui.note(say("{n} sidecar subtitle files will move or rename alongside their videos", { n: sidecarCount }), "info"),
            ui.table(
                [
                    { title: say("Current"), value: "from" },
                    { title: say("New"), value: "to" },
                    { title: say("Status"), value: "status" },
                ],
                changes.map((c) => ({
                    from: c.from,
                    to: c.to,
                    status: c.changed ? { chip: say("Planned"), tone: "info" } : { chip: say("Unchanged"), tone: "good" },
                })),
                { id: "org-preview" },
            ),
            ui.button(
                mode === "rename"
                    ? say("Rename {n} files", { n: actionable.length })
                    : say("Sort {n} files", { n: actionable.length }),
                apply,
                { main: true, icon: "folder-tree", off: actionable.length === 0 },
            ),
        );
    };
}
