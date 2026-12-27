// "Inspect media…" command: deep single-file inspector OR full recursive folder audit dashboard.

import { type Call, type Content, format, type Page, ui, type Value, type View } from "glint";
import {
    formatBitrate,
    shortAudioSummary,
    shortSubtitlesSummary,
    shortVideoCodec,
    toMediaInfoCsv,
    toMediaInfoJson,
    toMediaInfoMarkdown,
} from "../media/format.ts";
import { inspectMedia } from "../media/inspect.ts";
import { say } from "../words.ts";
import { gatherAndInspect, type InspectedEntry } from "./gather.ts";
import { createViewState, renderMediaView, type SingleViewState } from "./view.ts";

type AuditTab = "overview" | "files" | "issues" | "export";

export async function inspectCommand(call: Call): Promise<View> {
    const gathered = await gatherAndInspect(call.items, call);

    // Single file chosen directly -> open the 4-tab inspector with save actions.
    if (gathered.entries.length === 1 && gathered.failures.length === 0 && !gathered.isFolderBatch) {
        const [{ item, report }] = gathered.entries;
        const state = createViewState();
        return () => ui.page(item.name, ...renderMediaView(report, state, call, { item }));
    }

    let tab: AuditTab = "overview";
    let selected: { entry: InspectedEntry; view: SingleViewState } | undefined;
    let exportFormat: "csv" | "json" | "md" = "csv";
    let savedNote: string | undefined;

    const openEntry = async (entry: InspectedEntry) => {
        // Re-inspect with full cover art & sidecar subtitles when drilling into one file.
        const full = await inspectMedia(entry.item, { quick: false, cover: true, sidecars: true });
        selected = { entry: { item: entry.item, report: full }, view: createViewState() };
    };

    const writeReport = async () => {
        const reports = gathered.entries.map((e) => e.report);
        const content =
            exportFormat === "csv"
                ? toMediaInfoCsv(reports)
                : exportFormat === "json"
                  ? toMediaInfoJson(reports)
                  : toMediaInfoMarkdown(reports);
        const filename = `media-audit.${exportFormat}`;
        const place = gathered.anchor.isFolder
            ? gathered.anchor.inside(filename)
            : gathered.anchor.beside(filename);
        const written = await place.write(content);
        savedNote = say("Saved {name}", { name: written.name });
    };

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

        const entries = gathered.entries;
        const totalSize = entries.reduce((s, e) => s + e.report.size, 0);
        const totalDuration = entries.reduce((s, e) => s + (e.report.container.duration ?? 0), 0);
        const hdrCount = entries.filter((e) => Boolean(e.report.video[0]?.hdr)).length;
        const issueRows = entries.flatMap((e) =>
            e.report.health
                .filter((h) => h.severity === "bad" || h.severity === "warn")
                .map((h) => ({
                    entry: e,
                    file: e.item,
                    severity: { chip: h.label, tone: h.severity } as Value,
                    detail: h.detail,
                })),
        );

        const codecCounts = countBy(entries, (e) => {
            const v = e.report.video[0];
            if (v) return v.codec;
            return e.report.audio[0]?.codec ?? e.report.container.format;
        });
        const resCounts = countBy(
            entries.filter((e) => e.report.resolutionTier),
            (e) => e.report.resolutionTier!,
        );

        const body: Content[] = [];
        if (tab === "overview") {
            const summaryCol: Content[] = [
                ui.facts([
                    [say("Media files"), entries.length],
                    [say("Total size"), { size: totalSize }],
                    [say("Total duration"), totalDuration > 0 ? { duration: totalDuration } : null],
                    [say("Average bitrate"), totalDuration > 0 ? formatBitrate((totalSize * 8) / totalDuration) : null],
                    [say("HDR / Dolby Vision"), hdrCount > 0 ? hdrCount : null],
                    [
                        say("Warnings found"),
                        issueRows.length > 0
                            ? { chip: String(issueRows.length), tone: "warn" }
                            : { chip: say("None"), tone: "good" },
                    ],
                ]),
            ];
            const chartsCol: Content[] = [
                codecCounts.length > 0 && [ui.text(`#### ${say("Codecs")}`), ui.bars(codecCounts)],
                resCounts.length > 0 && [ui.text(`#### ${say("Resolutions")}`), ui.bars(resCounts)],
            ];
            body.push(
                ui.columns(summaryCol, chartsCol),
                gathered.failures.length > 0 &&
                    ui.note(say("{n} files could not be read", { n: gathered.failures.length }), "warn"),
            );
        } else if (tab === "files") {
            body.push(
                ui.text(say("Double-click any file to view its full MediaInfo")),
                ui.table(
                    [
                        { title: say("File"), value: "item" },
                        { title: say("Container"), value: "container" },
                        { title: say("Video"), value: "video" },
                        { title: say("Resolution"), value: "resolution" },
                        { title: say("Bitrate"), value: "bitrate", kind: "number" },
                        { title: say("Audio"), value: "audio" },
                        { title: say("Subtitles"), value: "subtitles" },
                        { title: say("Duration"), value: "duration", kind: "duration" },
                    ],
                    entries.map((e) => {
                        const v = e.report.video[0];
                        return {
                            entry: e,
                            item: e.item,
                            container: e.report.container.format,
                            video: v ? shortVideoCodec(v) : "—",
                            resolution: v && v.width ? `${v.displayWidth ?? v.width} × ${v.displayHeight ?? v.height}` : "—",
                            bitrate: e.report.container.bitrate ? Math.round(e.report.container.bitrate / 1000) : null,
                            audio: shortAudioSummary(e.report.audio) ?? "—",
                            subtitles: shortSubtitlesSummary(e.report) ?? "—",
                            duration: e.report.container.duration ?? null,
                        };
                    }),
                    {
                        id: "audit-files",
                        open: (row) => openEntry(row.entry),
                        menu: [
                            {
                                label: say("Inspect details"),
                                icon: "microscope",
                                press: (row) => openEntry(row.entry),
                            },
                            {
                                label: say("Reveal file"),
                                icon: "folder-input",
                                press: (row) => call.reveal(row.item),
                            },
                        ],
                    },
                ),
            );
        } else if (tab === "issues") {
            body.push(
                issueRows.length === 0
                    ? ui.note(say("No warnings or container mismatches were found"), "good")
                    : ui.table(
                          [
                              { title: say("File"), value: "file" },
                              { title: say("Issue"), value: "severity" },
                              { title: say("Details"), value: "detail" },
                          ],
                          issueRows,
                          {
                              id: "audit-issues",
                              open: (row) => openEntry(row.entry),
                          },
                      ),
            );
        } else {
            const reports = entries.map((e) => e.report);
            const full =
                exportFormat === "csv"
                    ? toMediaInfoCsv(reports)
                    : exportFormat === "json"
                      ? toMediaInfoJson(reports)
                      : toMediaInfoMarkdown(reports);
            body.push(
                ui.choice(
                    say("Export format"),
                    exportFormat,
                    [
                        { value: "csv", label: "CSV" },
                        { value: "json", label: "JSON" },
                        { value: "md", label: "Markdown" },
                    ],
                    {
                        id: "audit-export-format",
                        change: (v) => {
                            exportFormat = v;
                        },
                    },
                ),
                ui.code(full.length > 30_000 ? `${full.slice(0, 30_000)}\n…` : full),
                ui.button(
                    say("Copy catalog"),
                    async () => {
                        await call.copy(full);
                        call.notify(say("Catalog copied"));
                    },
                    { icon: "copy" },
                ),
                ui.button(say("Save catalog"), writeReport, { main: true, icon: "download" }),
            );
        }

        return ui.page(
            say("Media Audit ({n} files)", { n: entries.length }),
            ui.tabs(
                tab,
                [
                    { value: "overview", label: say("Overview"), icon: "chart-bar" },
                    { value: "files", label: say("Files"), icon: "table" },
                    { value: "issues", label: say("Issues"), icon: "shield" },
                    { value: "export", label: say("Export"), icon: "download" },
                ],
                (next) => {
                    tab = next;
                },
            ),
            savedNote && ui.note(savedNote, "good"),
            ...body,
            ui.button(say("Close")),
        );
    };
}

function countBy<T>(items: readonly T[], keyOf: (item: T) => string): [string, number][] {
    const map = new Map<string, number>();
    for (const item of items) {
        const key = keyOf(item);
        map.set(key, (map.get(key) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
}
