// "Export MediaInfo…" command: copy or save structured reports in MediaInfo text, JSON, CSV, or Markdown.

import { type Call, type Page, ui, type View } from "glint";
import { toMediaInfoCsv, toMediaInfoJson, toMediaInfoMarkdown, toMediaInfoText } from "../media/format.ts";
import { say } from "../words.ts";
import { gatherAndInspect } from "./gather.ts";

type ExportFormat = "txt" | "json" | "csv" | "md";

export async function exportCommand(call: Call): Promise<View> {
    const gathered = await gatherAndInspect(call.items, call, { quick: false, cover: false, sidecars: true });
    const reports = gathered.entries.map((e) => e.report);

    let formatKind: ExportFormat = reports.length === 1 ? "txt" : "csv";
    let includeExtras = true;
    let savedNote: string | undefined;

    const buildOutput = (): string => {
        if (formatKind === "txt") {
            return reports.map((r) => toMediaInfoText(r, includeExtras)).join("\n" + "=".repeat(60) + "\n\n");
        }
        if (formatKind === "json") return toMediaInfoJson(reports, includeExtras);
        if (formatKind === "csv") return toMediaInfoCsv(reports);
        return toMediaInfoMarkdown(reports);
    };

    const save = async () => {
        const text = buildOutput();
        const baseName = reports.length === 1 ? `${gathered.entries[0].item.stem}.mediainfo` : "mediainfo-report";
        const fileName = `${baseName}.${formatKind}`;
        const place = gathered.anchor.isFolder
            ? gathered.anchor.inside(fileName)
            : gathered.anchor.beside(fileName);
        const written = await place.write(text);
        savedNote = say("Saved {name}", { name: written.name });
    };

    return (): Page => {
        const full = buildOutput();
        const snippet = full.length > 40_000 ? `${full.slice(0, 40_000)}\n…` : full;

        return ui.page(
            say("Export MediaInfo ({n} files)", { n: reports.length }),
            ui.choice(
                say("Export format"),
                formatKind,
                [
                    { value: "txt", label: say("MediaInfo text (.txt)") },
                    { value: "json", label: "JSON (.json)" },
                    { value: "csv", label: "CSV (.csv)" },
                    { value: "md", label: "Markdown (.md)" },
                ],
                {
                    id: "export-format",
                    change: (v) => {
                        formatKind = v;
                        savedNote = undefined;
                    },
                },
            ),
            (formatKind === "txt" || formatKind === "json") &&
                ui.switch(say("Include chapters and metadata tags"), includeExtras, {
                    id: "export-extras",
                    change: (v) => {
                        includeExtras = v;
                    },
                }),
            savedNote && ui.note(savedNote, "good"),
            ui.code(snippet, formatKind === "json" ? "json" : undefined),
            ui.button(
                say("Copy to clipboard"),
                async () => {
                    await call.copy(full);
                    call.notify(say("Report copied"));
                },
                { icon: "copy" },
            ),
            ui.button(say("Save report"), save, { main: true, icon: "download" }),
        );
    };
}
