// Sidebar place ("Media Info"): drag-and-drop workbench to inspect, compare, or check any media files.

import { type Column, type Content, type Item, type Page, type Stay, ui, type Value, type View } from "glint";
import { ALL_TARGETS, evaluateCompat, statusChip, targetLabel } from "../media/compat.ts";
import { buildComparison, comparisonToMarkdown } from "../media/compare.ts";
import { formatBitrate, shortAudioSummary, shortSubtitlesSummary, shortVideoCodec } from "../media/format.ts";
import { inspectMedia, isMediaExtension } from "../media/inspect.ts";
import { MEDIA_TYPES, type MediaReport } from "../media/types.ts";
import { say } from "../words.ts";
import { createViewState, renderMediaView, type SingleViewState } from "./view.ts";

interface SessionItem {
    item: Item;
    report: MediaReport;
}

/** Keeps the last inspected set while the plugin stays resident in memory. */
let sessionEntries: SessionItem[] = [];

export function mediaPlace(stay: Stay): View {
    let mode: "compare" | "files" | "compat" = "compare";
    let drilled: { entry: SessionItem; view: SingleViewState } | undefined;
    let onlyDiffs = false;
    const singleView: SingleViewState = createViewState();

    const addDropped = async (items: Item[]) => {
        const media = items.filter((it) => !it.isFolder && isMediaExtension(it.type));
        if (media.length === 0) {
            throw new Error(say("Drop supported video or audio files here"));
        }
        const loaded: SessionItem[] = [];
        for (let i = 0; i < media.length; i += 1) {
            await stay.progress(i, media.length, media[i].name);
            const report = await inspectMedia(media[i], { quick: false, cover: media.length === 1, sidecars: true });
            loaded.push({ item: media[i], report });
        }
        await stay.progress(media.length, media.length);
        sessionEntries = loaded;
        drilled = undefined;
        mode = "compare";
    };

    const openDetail = async (entry: SessionItem) => {
        const full = await inspectMedia(entry.item, { quick: false, cover: true, sidecars: true });
        drilled = { entry: { item: entry.item, report: full }, view: createViewState() };
    };

    return (): Page => {
        const dropTarget = ui.dropped(say("Inspect or compare these media files"), addDropped, {
            types: MEDIA_TYPES,
        });

        if (sessionEntries.length === 0) {
            return ui.page(
                say("Media Info"),
                dropTarget,
                ui.text(say("Drop any video or audio files here to inspect codecs, HDR, bit depth, audio tracks, subtitles, chapters, and playback compatibility.")),
                ui.note(say("Drop one file for a full MediaInfo breakdown, or drop 2 to 10 files to compare them side by side."), "info"),
                ui.facts([
                    [say("Video formats"), "MP4, MKV, WebM, MOV, M4V, AVI, WMV, FLV, 3GP, M2TS, OGV"],
                    [say("Audio formats"), "FLAC, MP3, M4A, Opus, Ogg, WAV, AIFF, WMA, MKA, AAC, CAF"],
                    [say("External tools required"), say("None — pure built-in container and bitstream parsers")],
                ]),
            );
        }

        if (sessionEntries.length === 1) {
            const [{ item, report }] = sessionEntries;
            return ui.page(
                item.name,
                dropTarget,
                ...renderMediaView(report, singleView, stay, { item }),
                ui.button(
                    say("Clear"),
                    () => {
                        sessionEntries = [];
                    },
                    { icon: "arrow-left" },
                ),
            );
        }

        if (drilled) {
            return ui.page(
                drilled.entry.item.name,
                dropTarget,
                ...renderMediaView(drilled.entry.report, drilled.view, stay, {
                    item: drilled.entry.item,
                    onBack: () => {
                        drilled = undefined;
                    },
                }),
            );
        }

        const reports = sessionEntries.map((e) => e.report);
        const body: Content[] = [];

        if (mode === "compare") {
            const compareReports = reports.slice(0, 10);
            const allRows = buildComparison(compareReports);
            const shownRows = onlyDiffs ? allRows.filter((r) => r.differs) : allRows;

            interface CmpRow {
                group: string;
                metric: string;
                status: Value;
                values: string[];
            }
            const cols: Column<CmpRow>[] = [
                { title: say("Metric"), value: "metric" },
                ...compareReports.map((r, idx): Column<CmpRow> => ({
                    title: r.name,
                    value: (row) => row.values[idx],
                })),
                { title: say("Status"), value: "status" },
            ];
            body.push(
                ui.switch(say("Show only differences"), onlyDiffs, {
                    id: "place-only-diffs",
                    change: (v) => {
                        onlyDiffs = v;
                    },
                }),
                ui.table(
                    cols,
                    shownRows.map((r) => ({
                        group: r.group,
                        metric: r.metric,
                        status: r.differs ? { chip: say("Differs"), tone: "warn" } : { chip: say("Same"), tone: "good" },
                        values: r.values,
                    })),
                    { id: "place-compare", group: (row) => row.group },
                ),
                ui.button(
                    say("Copy Markdown"),
                    async () => {
                        await stay.copy(comparisonToMarkdown(compareReports, shownRows));
                        stay.notify(say("Comparison copied"));
                    },
                    { icon: "copy" },
                ),
            );
        } else if (mode === "files") {
            body.push(
                ui.text(say("Double-click any file to view its full MediaInfo")),
                ui.table(
                    [
                        { title: say("File"), value: "file" },
                        { title: say("Video"), value: "video" },
                        { title: say("Bitrate"), value: "bitrate" },
                        { title: say("Audio"), value: "audio" },
                        { title: say("Subtitles"), value: "subtitles" },
                    ],
                    sessionEntries.map((e) => {
                        const v = e.report.video[0];
                        return {
                            entry: e,
                            file: e.item,
                            video: v ? shortVideoCodec(v) : "—",
                            bitrate: formatBitrate(e.report.container.bitrate) ?? "—",
                            audio: shortAudioSummary(e.report.audio) ?? "—",
                            subtitles: shortSubtitlesSummary(e.report) ?? "—",
                        };
                    }),
                    {
                        id: "place-files",
                        open: (row) => openDetail(row.entry),
                    },
                ),
            );
        } else {
            const rows = sessionEntries.flatMap((e) =>
                ALL_TARGETS.map((target) => {
                    const res = evaluateCompat(e.report, target);
                    return {
                        entry: e,
                        file: e.item,
                        target: targetLabel(target),
                        status: statusChip(res.status),
                        details: res.reasons.join("; "),
                    };
                }),
            );
            body.push(
                ui.table(
                    [
                        { title: say("File"), value: "file" },
                        { title: say("Target"), value: "target" },
                        { title: say("Status"), value: "status" },
                        { title: say("Details"), value: "details" },
                    ],
                    rows,
                    {
                        id: "place-compat",
                        open: (row) => openDetail(row.entry),
                    },
                ),
            );
        }

        return ui.page(
            say("Media Info ({n} files)", { n: sessionEntries.length }),
            dropTarget,
            ui.tabs(
                mode,
                [
                    { value: "compare", label: say("Compare"), icon: "scale" },
                    { value: "files", label: say("Files"), icon: "table" },
                    { value: "compat", label: say("Compatibility"), icon: "tv" },
                ],
                (next) => {
                    mode = next;
                },
            ),
            ...body,
            ui.button(
                say("Clear"),
                () => {
                    sessionEntries = [];
                },
                { icon: "arrow-left" },
            ),
        );
    };
}
