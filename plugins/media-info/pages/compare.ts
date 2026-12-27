// "Compare media…" command: side-by-side technical diff of 2 to 10 media files with bitrate bars and Markdown export.

import { type Call, type Column, type Page, ui, type Value, type View } from "glint";
import { buildComparison, comparisonToMarkdown } from "../media/compare.ts";
import { say } from "../words.ts";
import { gatherAndInspect } from "./gather.ts";

export async function compareCommand(call: Call): Promise<View> {
    const gathered = await gatherAndInspect(call.items, call, { quick: false, cover: false, sidecars: true });
    if (gathered.entries.length < 2) {
        throw new Error(say("Choose at least two media files to compare"));
    }
    const entries = gathered.entries.slice(0, 10);
    const reports = entries.map((e) => e.report);
    const allRows = buildComparison(reports);

    let onlyDiffs = false;
    let savedNote: string | undefined;

    const saveMarkdown = async () => {
        const rows = onlyDiffs ? allRows.filter((r) => r.differs) : allRows;
        const md = comparisonToMarkdown(reports, rows);
        const written = await entries[0].item.beside("media-comparison.md").write(md);
        savedNote = say("Saved {name}", { name: written.name });
    };

    const copyMarkdown = async () => {
        const rows = onlyDiffs ? allRows.filter((r) => r.differs) : allRows;
        await call.copy(comparisonToMarkdown(reports, rows));
        call.notify(say("Comparison copied"));
    };

    return (): Page => {
        const shownRows = onlyDiffs ? allRows.filter((r) => r.differs) : allRows;
        const diffCount = allRows.filter((r) => r.differs).length;

        interface TableRow {
            group: string;
            metric: string;
            status: Value;
            values: string[];
        }

        const tableRows: TableRow[] = shownRows.map((r) => ({
            group: r.group,
            metric: r.metric,
            status: r.differs ? { chip: say("Differs"), tone: "warn" } : { chip: say("Same"), tone: "good" },
            values: r.values,
        }));

        const columns: Column<TableRow>[] = [
            { title: say("Metric"), value: "metric" },
            ...reports.map((report, idx): Column<TableRow> => ({
                title: report.name,
                value: (row) => row.values[idx],
            })),
            { title: say("Status"), value: "status" },
        ];

        const bitrateBars: [string, Value][] = reports
            .filter((r) => r.container.bitrate && r.container.bitrate > 0)
            .map((r) => [r.name, Math.round(r.container.bitrate! / 1000)]);

        const sizeBars: [string, Value][] = reports.map((r) => [r.name, { size: r.size }]);

        return ui.page(
            say("Compare {n} media files", { n: reports.length }),
            ui.text(
                diffCount === 0
                    ? say("All inspected technical specs match across these files.")
                    : say("{n} technical differences found.", { n: diffCount }),
            ),
            savedNote && ui.note(savedNote, "good"),
            ui.switch(say("Show only differences"), onlyDiffs, {
                id: "only-diffs",
                change: (v) => {
                    onlyDiffs = v;
                },
            }),
            ui.table(columns, tableRows, {
                id: "compare-table",
                group: (row) => row.group,
            }),
            ui.columns(
                [ui.text(`### ${say("File size")}`), ui.bars(sizeBars)],
                bitrateBars.length >= 2 && [ui.text(`### ${say("Overall bitrate (kbit/s)")}`), ui.bars(bitrateBars)],
            ),
            ui.button(say("Copy Markdown"), copyMarkdown, { icon: "copy" }),
            ui.button(say("Save comparison (.md)"), saveMarkdown, { main: true, icon: "download" }),
        );
    };
}
