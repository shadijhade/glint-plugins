// Media Info: deep technical preview, file-list columns, badges, audit, comparison, compatibility check, and spec organizer.

import { plugin } from "glint";
import { columns } from "./columns.ts";
import { mediaMarks } from "./marks.ts";
import { compatCommand } from "./pages/compat.ts";
import { compareCommand } from "./pages/compare.ts";
import { exportCommand } from "./pages/export.ts";
import { inspectCommand } from "./pages/inspect.ts";
import { organizeCommand } from "./pages/organize.ts";
import { mediaPlace } from "./pages/place.ts";
import { mediaPreview } from "./pages/preview.ts";

export default plugin({
    previews: {
        info: mediaPreview,
    },
    columns,
    marks: {
        badges: mediaMarks,
    },
    commands: {
        inspect: inspectCommand,
        compare: compareCommand,
        compat: compatCommand,
        organize: organizeCommand,
        exportReport: exportCommand,
    },
    places: {
        workbench: mediaPlace,
    },
});
