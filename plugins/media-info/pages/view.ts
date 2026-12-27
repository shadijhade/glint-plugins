// Shared four-tab single-file MediaInfo view used by the preview pane, Quick Look, and command drill-downs.

import { format, type Content, type Item, type Showing, ui, type Value } from "glint";
import { evaluateCompat, ALL_TARGETS, statusChip, targetLabel } from "../media/compat.ts";
import {
    formatBitrate,
    formatFlags,
    formatFps,
    formatSampleRate,
    formatTimecode,
    oneLineSummary,
    shortAudioSummary,
    shortSubtitlesSummary,
    shortVideoCodec,
    toMediaInfoJson,
    toMediaInfoText,
    toOgmChapters,
} from "../media/format.ts";
import { languageLabel } from "../media/languages.ts";
import type { AudioTrack, MediaReport, VideoTrack } from "../media/types.ts";
import { say } from "../words.ts";

export type ViewTab = "overview" | "tracks" | "chapters" | "report";
export type ReportFormat = "text" | "json";

export interface SingleViewState {
    tab: ViewTab;
    reportFormat: ReportFormat;
    savedNote?: string;
}

export function createViewState(): SingleViewState {
    return { tab: "overview", reportFormat: "text" };
}

export interface SingleViewOptions {
    /** Pass the chosen `Item` to enable saving reports and chapters beside the file. */
    item?: Item;
    /** Optional Back button when drilling down from a multi-file list. */
    onBack?: () => void;
}

/** Renders the four-tab MediaInfo content for a single inspected file. */
export function renderMediaView(
    report: MediaReport,
    state: SingleViewState,
    showing: Pick<Showing, "copy" | "notify" | "open" | "reveal">,
    options: SingleViewOptions = {},
): Content[] {
    const tabs = ui.tabs(
        state.tab,
        [
            { value: "overview", label: say("Overview"), icon: "info" },
            { value: "tracks", label: say("Tracks"), icon: "layers" },
            { value: "chapters", label: say("Chapters & Tags"), icon: "tag" },
            { value: "report", label: say("Report"), icon: "file-text" },
        ],
        (next) => {
            state.tab = next;
        },
    );

    const body: Content[] =
        state.tab === "overview"
            ? overviewTab(report, showing)
            : state.tab === "tracks"
              ? tracksTab(report, showing)
              : state.tab === "chapters"
                ? chaptersAndTagsTab(report, state, showing, options.item)
                : reportTab(report, state, showing, options.item);

    const footer: Content[] = [];
    if (options.onBack) {
        footer.push(ui.button(say("Back"), options.onBack, { icon: "arrow-left", keys: "Escape" }));
    }
    footer.push(
        ui.button(
            say("Copy summary"),
            async () => {
                await showing.copy(oneLineSummary(report));
                showing.notify(say("Summary copied"));
            },
            { icon: "copy" },
        ),
    );
    if (state.tab !== "report") {
        footer.push(
            ui.button(
                say("Copy MediaInfo"),
                async () => {
                    await showing.copy(toMediaInfoText(report));
                    showing.notify(say("MediaInfo report copied"));
                },
                { icon: "clipboard" },
            ),
        );
    }

    return [
        tabs,
        state.savedNote && ui.note(state.savedNote, "good"),
        ...body,
        ...footer,
    ];
}

function overviewTab(
    report: MediaReport,
    showing: Pick<Showing, "open">,
): Content[] {
    if (report.container.format === "Unknown" && report.video.length === 0 && report.audio.length === 0) {
        return [
            ui.note(say("No supported media headers were found in this file"), "warn"),
            ui.facts([
                [say("File size"), { size: report.size }],
                [say("Extension"), report.extension ? `.${report.extension}` : null],
            ]),
        ];
    }

    const v = report.video[0];
    const a = report.audio[0];
    const summary = oneLineSummary(report);

    const generalFacts: [string, Value][] = [
        [
            say("Container"),
            report.container.profile && report.container.profile !== report.container.format
                ? `${report.container.format} (${report.container.profile})`
                : report.container.format,
        ],
        [say("Duration"), report.container.duration ? formatTimecode(report.container.duration) : null],
        [say("File size"), { size: report.size }],
        [say("Overall bitrate"), formatBitrate(report.container.bitrate)],
        [
            say("Fast Start"),
            report.container.fastStart === undefined
                ? null
                : report.container.fastStart
                  ? { chip: say("Yes"), tone: "good" }
                  : { chip: say("No"), tone: "warn" },
        ],
        [say("Created"), report.container.created ?? null],
        [
            say("Writing app"),
            !v && a && (report.container.writingApp ?? report.container.muxingApp) === a.encoder
                ? null
                : (report.container.writingApp ?? report.container.muxingApp ?? null),
        ],
    ];

    // Scannable stream facts split into short single-line values so both wide Quick Look and narrow overlays stay crisp.
    const streamFacts: [string, Value][] = [];
    if (v) {
        streamFacts.push([
            say("Codec"),
            format.facts([shortVideoCodec(v), v.level && `L${v.level}`]),
        ]);
        if (v.width && v.height) {
            streamFacts.push([
                say("Resolution"),
                format.facts([`${v.displayWidth ?? v.width} × ${v.displayHeight ?? v.height}`, v.dar]),
            ]);
        }
        const fpsLine = format.facts([formatFps(v.fps), v.fpsMode]);
        if (fpsLine) {
            streamFacts.push([say("Frame rate"), fpsLine]);
        }
        if (v.dolbyVision) {
            streamFacts.push([say("Dynamic range"), { chip: v.dolbyVision.label, tone: "good" }]);
        } else if (v.hdr) {
            streamFacts.push([say("Dynamic range"), { chip: v.hdr, tone: "good" }]);
        }
        const colorLine = format.facts([
            v.bitDepth && say("{bits}-bit", { bits: v.bitDepth }),
            v.chroma,
            !v.hdr && !v.dolbyVision && "SDR",
            v.colorPrimaries,
            v.scanType,
        ]);
        if (colorLine) {
            streamFacts.push([say("Color & Depth"), colorLine]);
        }
        if (v.bitrate) {
            streamFacts.push([say("Video bitrate"), formatBitrate(v.bitrate) ?? null]);
        }
        if (a) {
            streamFacts.push([
                report.audio.length > 1 ? say("Audio ({n})", { n: report.audio.length }) : say("Audio"),
                format.facts([
                    shortAudioSummary(report.audio),
                    formatSampleRate(a.sampleRate),
                    a.bitDepth && say("{bits}-bit", { bits: a.bitDepth }),
                    formatBitrate(a.bitrate),
                ]),
            ]);
        } else {
            streamFacts.push([say("Audio"), say("None")]);
        }
    } else if (a) {
        streamFacts.push([say("Codec"), format.facts([a.codec, a.profile])]);
        if (a.spatial) {
            streamFacts.push([say("Spatial audio"), { chip: a.spatial, tone: "good" }]);
        } else if (report.audioTier === "Hi-Res Lossless") {
            streamFacts.push([say("Audio quality tier"), { chip: say("Hi-Res Lossless"), tone: "good" }]);
        }
        streamFacts.push([say("Channels"), a.channelLayout ?? (a.channels ? String(a.channels) : null)]);
        streamFacts.push([say("Sample rate"), formatSampleRate(a.sampleRate)]);
        streamFacts.push([say("Bit depth"), a.bitDepth ? say("{bits}-bit", { bits: a.bitDepth }) : null]);
        streamFacts.push([say("Bitrate"), format.facts([formatBitrate(a.bitrate), a.bitrateMode]) || null]);
        if (a.compressionRatio) {
            streamFacts.push([say("Compression ratio"), `${format.number(a.compressionRatio * 100, 1)}%`]);
        }
        if (a.encoder) {
            streamFacts.push([say("Encoder"), a.encoder]);
        }
    }
    const subSummary = shortSubtitlesSummary(report);
    if (subSummary) {
        streamFacts.push([say("Subtitles"), subSummary]);
    }
    if (report.chapters.length > 0) {
        streamFacts.push([say("Chapters"), report.chapters.length]);
    }
    if (report.attachments.length > 0) {
        streamFacts.push([say("Attachments"), report.attachments.length]);
    }

    // Stream bitrate bar chart when at least two components are known.
    const bars = bitrateBars(report);

    // Compact compatibility matrix right below the two-column specs.
    const compatRows = ALL_TARGETS.map((target) => {
        const res = evaluateCompat(report, target);
        return {
            target: targetLabel(target),
            status: statusChip(res.status),
            note: res.reasons[0] ?? "",
        };
    });

    const notices = report.health.filter(
        (h) => h.severity === "bad" || h.severity === "warn" || h.code === "apple-hev1",
    );

    const streamCol: Content[] = [
        ui.text(`#### ${v ? say("Video") : say("Audio")}`),
        ui.facts(streamFacts),
    ];

    const containerCol: Content[] = [
        report.cover && ui.picture(report.cover.bytes, report.cover.description ?? say("Embedded cover art")),
        ui.text(`#### ${say("Container")}`),
        ui.facts(generalFacts),
        bars.length >= 2 && [ui.text(`#### ${say("Bitrate breakdown")}`), ui.bars(bars)],
        report.gps &&
            ui.button(
                say("Open GPS location on map"),
                () =>
                    showing.open(
                        `https://www.openstreetmap.org/?mlat=${report.gps!.lat}&mlon=${report.gps!.lon}#map=15/${report.gps!.lat}/${report.gps!.lon}`,
                    ),
                { icon: "compass" },
            ),
    ];

    const blocks: Content[] = [
        summary && ui.text`**${summary}**`,
        ...notices.map((n) => ui.note(`${n.label}: ${n.detail}`, n.severity)),
        ui.columns(streamCol, containerCol),
        ui.text(`#### ${say("Playback compatibility")}`),
        ui.table(
            [
                { title: say("Target"), value: "target" },
                { title: say("Status"), value: "status" },
                { title: say("Note"), value: "note" },
            ],
            compatRows,
            { id: "overview-compat" },
        ),
    ];

    return blocks;
}

function bitrateBars(report: MediaReport): [string, Value][] {
    const bars: [string, Value][] = [];
    for (const v of report.video) {
        if (v.bitrate && v.bitrate > 0) {
            bars.push([
                report.video.length > 1 ? `${say("Video")} #${v.index}` : say("Video"),
                Math.round(v.bitrate / 1000),
            ]);
        }
    }
    for (const a of report.audio) {
        if (a.bitrate && a.bitrate > 0) {
            bars.push([
                report.audio.length > 1 ? `${say("Audio")} #${a.index}` : say("Audio"),
                Math.round(a.bitrate / 1000),
            ]);
        }
    }
    const overallKbps = report.container.bitrate ? Math.round(report.container.bitrate / 1000) : 0;
    const streamSum = bars.reduce((sum, [, val]) => sum + (typeof val === "number" ? val : 0), 0);
    if (overallKbps > streamSum && streamSum > 0) {
        const overhead = overallKbps - streamSum;
        if (overhead / overallKbps >= 0.02) {
            bars.push([say("Container & other"), overhead]);
        }
    }
    return bars;
}

function tracksTab(report: MediaReport, showing: Pick<Showing, "open" | "reveal">): Content[] {
    const blocks: Content[] = [];

    if (report.video.length === 1 && report.audio.length === 1) {
        blocks.push(
            ui.columns(
                [ui.text(`### ${say("Video track")}`), ui.facts(videoFacts(report.video[0], report))],
                [ui.text(`### ${say("Audio tracks ({n})", { n: 1 })}`), ui.facts(audioFacts(report.audio[0]))],
            ),
        );
    } else {
        if (report.video.length > 0) {
            for (const v of report.video) {
                const heading =
                    report.video.length > 1
                        ? say("Video track #{n}", { n: v.index })
                        : say("Video track");
                blocks.push(ui.text(`### ${heading}`), ui.facts(videoFacts(v, report)));
            }
        }

        if (report.audio.length > 0) {
            blocks.push(ui.text(`### ${say("Audio tracks ({n})", { n: report.audio.length })}`));
            if (report.audio.length > 1) {
                blocks.push(
                    ui.table(
                        [
                            { title: "#", value: "index", kind: "number" },
                            { title: say("Codec"), value: "codec" },
                            { title: say("Channels"), value: "channels" },
                            { title: say("Language"), value: "language" },
                            { title: say("Bitrate"), value: "bitrate" },
                        ],
                        report.audio.map((a) => ({
                            index: a.index,
                            codec: a.spatial ? `${a.codec} (${a.spatial})` : a.codec,
                            channels: a.channelLayout ?? (a.channels ? String(a.channels) : "—"),
                            language: languageLabel(a.language) ?? "—",
                            bitrate: formatBitrate(a.bitrate) ?? a.bitrateMode ?? "—",
                        })),
                        { id: "audio-tracks" },
                    ),
                );
            }
            for (const a of report.audio) {
                if (report.audio.length > 1) {
                    blocks.push(ui.text(`#### ${say("Audio track #{n}", { n: a.index })}`));
                }
                blocks.push(ui.facts(audioFacts(a)));
            }
        }
    }

    const totalSubs = report.subtitles.length + report.sidecars.length;
    if (totalSubs > 0) {
        blocks.push(ui.text(`### ${say("Subtitle tracks ({n})", { n: totalSubs })}`));
        const rows = [
            ...report.subtitles.map((s) => ({
                source: say("Embedded"),
                format: s.format,
                language: languageLabel(s.language) ?? "—",
                details: format.facts([
                    s.title,
                    formatFlags(s.flags),
                    s.frameCount && say("{n} cues", { n: s.frameCount }),
                ]),
                path: undefined as string | undefined,
            })),
            ...report.sidecars.map((sc) => ({
                source: say("External"),
                format: sc.format,
                language: languageLabel(sc.language) ?? "—",
                details: format.facts([
                    sc.subfolder ? `${sc.subfolder}/${sc.name}` : sc.name,
                    sc.forced && say("Forced"),
                    sc.sdh && say("SDH"),
                    sc.cueCount && say("{n} cues", { n: sc.cueCount }),
                ]),
                path: sc.path,
            })),
        ];
        blocks.push(
            ui.table(
                [
                    { title: say("Source"), value: "source" },
                    { title: say("Format"), value: "format" },
                    { title: say("Language"), value: "language" },
                    { title: say("Details"), value: "details" },
                ],
                rows,
                {
                    id: "subtitle-tracks",
                    item: (row) => row.path ?? false,
                    menu: [
                        {
                            label: say("Reveal file"),
                            icon: "folder-input",
                            when: (row) => Boolean(row.path),
                            press: (row) => (row.path ? showing.reveal(row.path) : undefined),
                        },
                        {
                            label: say("Open file"),
                            icon: "eye",
                            when: (row) => Boolean(row.path),
                            press: (row) => (row.path ? showing.open(row.path) : undefined),
                        },
                    ],
                },
            ),
        );
    }

    if (report.attachments.length > 0) {
        blocks.push(
            ui.text(`### ${say("Attachments ({n})", { n: report.attachments.length })}`),
            ui.table(
                [
                    { title: say("Name"), value: "name" },
                    { title: say("Type"), value: "mimeType" },
                    { title: say("Size"), value: "size", kind: "size" },
                ],
                report.attachments.map((att) => ({
                    name: att.name,
                    mimeType: att.mimeType ?? "—",
                    size: att.size,
                })),
                { id: "attachments" },
            ),
        );
    }

    if (blocks.length === 0) {
        blocks.push(ui.note(say("No video, audio or subtitle tracks were found"), "warn"));
    }
    return blocks;
}

function videoFacts(v: VideoTrack, report: MediaReport): [string, Value][] {
    const profileLine = [v.profile, v.level && `L${v.level}`, v.tier && `${v.tier} Tier`].filter(Boolean).join(" · ");
    const resLine = v.width && v.height ? `${v.width} × ${v.height}` : null;
    const dispLine =
        v.displayWidth && v.displayHeight && (v.displayWidth !== v.width || v.displayHeight !== v.height)
            ? `${v.displayWidth} × ${v.displayHeight}`
            : null;
    return [
        [say("Codec"), v.codec],
        [say("Codec ID"), v.codecId ? { code: v.codecId } : null],
        [say("Profile & Level"), profileLine || null],
        [say("Resolution"), resLine],
        [say("Display size"), dispLine],
        [say("Aspect ratio"), format.facts([v.dar, v.sar && `SAR ${v.sar}`]) || null],
        [say("Rotation"), v.rotation ? `${v.rotation}°` : null],
        [say("Frame rate"), format.facts([formatFps(v.fps), v.fpsMode]) || null],
        [say("Frame count"), v.frameCount ?? null],
        [say("Bit depth"), v.bitDepth ? say("{bits}-bit", { bits: v.bitDepth }) : null],
        [say("Chroma"), v.chroma ?? null],
        [say("Scan type"), v.scanType ?? null],
        [say("Reference frames"), v.refFrames ?? null],
        [say("Bitrate"), formatBitrate(v.bitrate)],
        [say("Bits/(Pixel×Frame)"), v.index === 1 && report.bpp !== undefined ? format.number(report.bpp, 3) : null],
        [say("Dynamic range"), v.hdr ? { chip: v.hdr, tone: "good" } : "SDR"],
        [say("Color primaries"), v.colorPrimaries ?? null],
        [say("Transfer"), v.transfer ?? null],
        [say("Matrix"), v.matrix ?? null],
        [say("Color range"), v.colorRange ?? null],
        [
            say("Mastering display"),
            v.mastering?.maxLuminance
                ? `${v.mastering.minLuminance ?? 0} – ${format.number(v.mastering.maxLuminance)} cd/m²`
                : null,
        ],
        [
            say("Light levels"),
            v.maxCll || v.maxFall
                ? format.facts([
                      v.maxCll && `MaxCLL ${format.number(v.maxCll)} nits`,
                      v.maxFall && `MaxFALL ${format.number(v.maxFall)} nits`,
                  ])
                : null,
        ],
        [say("Language"), languageLabel(v.language) ?? null],
        [say("Title"), v.title ?? null],
        [say("Flags"), formatFlags(v.flags) || null],
        [say("Encoder"), v.encoder ?? null],
    ];
}

function audioFacts(a: AudioTrack): [string, Value][] {
    return [
        [say("Codec"), a.codec],
        [say("Codec ID"), a.codecId ? { code: a.codecId } : null],
        [say("Profile"), a.profile ?? null],
        [say("Spatial audio"), a.spatial ? { chip: a.spatial, tone: "good" } : null],
        [say("Channels"), a.channelLayout ?? (a.channels ? String(a.channels) : null)],
        [say("Sample rate"), formatSampleRate(a.sampleRate)],
        [say("Bit depth"), a.bitDepth ? say("{bits}-bit", { bits: a.bitDepth }) : null],
        [say("Bitrate"), format.facts([formatBitrate(a.bitrate), a.bitrateMode]) || null],
        [
            say("Compression ratio"),
            a.compressionRatio ? `${format.number(a.compressionRatio * 100, 1)}%` : null,
        ],
        [
            say("Loudness / Gain"),
            format.facts([
                a.replayGainTrack && `${say("Track")} ${a.replayGainTrack}`,
                a.replayGainAlbum && `${say("Album")} ${a.replayGainAlbum}`,
            ]) || null,
        ],
        [say("Language"), languageLabel(a.language) ?? null],
        [say("Title"), a.title ?? null],
        [say("Flags"), formatFlags(a.flags) || null],
        [say("Encoder"), a.encoder ?? null],
    ];
}

function chaptersAndTagsTab(
    report: MediaReport,
    state: SingleViewState,
    showing: Pick<Showing, "copy" | "notify">,
    item?: Item,
): Content[] {
    const blocks: Content[] = [];

    if (report.chapters.length > 0) {
        blocks.push(
            ui.text(`### ${say("Chapters ({n})", { n: report.chapters.length })}`),
            ui.table(
                [
                    { title: "#", value: "index", kind: "number" },
                    { title: say("Start"), value: "start", kind: "code" },
                    { title: say("Title"), value: "title" },
                ],
                report.chapters.map((ch) => ({
                    index: ch.index,
                    start: formatTimecode(ch.start),
                    title: ch.title ?? say("Chapter {n}", { n: ch.index }),
                })),
                { id: "chapters-table" },
            ),
            ui.button(
                say("Copy chapters"),
                async () => {
                    await showing.copy(toOgmChapters(report.chapters));
                    showing.notify(say("Chapters copied"));
                },
                { icon: "copy" },
            ),
        );
        if (item) {
            blocks.push(
                ui.button(
                    say("Save chapters (.txt)"),
                    async () => {
                        const written = await item
                            .beside(`${item.stem}.chapters.txt`)
                            .write(toOgmChapters(report.chapters));
                        state.savedNote = say("Saved {name}", { name: written.name });
                    },
                    { icon: "download" },
                ),
            );
        }
    }

    if (report.tags.length > 0) {
        blocks.push(
            ui.text(`### ${say("Metadata tags ({n})", { n: report.tags.length })}`),
            ui.table(
                [
                    { title: say("Scope"), value: "scope" },
                    { title: say("Tag"), value: "key" },
                    { title: say("Value"), value: "value" },
                ],
                report.tags,
                { id: "tags-table" },
            ),
        );
    }

    if (report.chapters.length === 0 && report.tags.length === 0) {
        blocks.push(ui.note(say("This file has no embedded chapters or metadata tags"), "info"));
    }

    return blocks;
}

function reportTab(
    report: MediaReport,
    state: SingleViewState,
    showing: Pick<Showing, "copy" | "notify">,
    item?: Item,
): Content[] {
    const fullText = state.reportFormat === "json" ? toMediaInfoJson([report]) : toMediaInfoText(report);
    const previewText = fullText.length > 60_000 ? `${fullText.slice(0, 60_000)}\n…` : fullText;

    const blocks: Content[] = [
        ui.choice(
            say("Format"),
            state.reportFormat,
            [
                { value: "text", label: say("MediaInfo text") },
                { value: "json", label: "JSON" },
            ],
            {
                id: "report-format",
                change: (val) => {
                    state.reportFormat = val;
                },
            },
        ),
        ui.code(previewText, state.reportFormat === "json" ? "json" : undefined),
        ui.button(
            state.reportFormat === "json" ? say("Copy JSON") : say("Copy MediaInfo"),
            async () => {
                await showing.copy(fullText);
                showing.notify(say("Report copied"));
            },
            { icon: "copy" },
        ),
    ];

    if (item) {
        const ext = state.reportFormat === "json" ? "mediainfo.json" : "mediainfo.txt";
        blocks.push(
            ui.button(
                say("Save report beside file"),
                async () => {
                    const written = await item.beside(`${item.stem}.${ext}`).write(fullText);
                    state.savedNote = say("Saved {name}", { name: written.name });
                },
                { icon: "download" },
            ),
        );
    }

    return blocks;
}
