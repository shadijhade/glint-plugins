// Subtitle Desk: a preview, an editor, a converter and a column for subtitles.
import { readFileSync } from "node:fs";

import { plugin } from "glint";
import { count } from "./columns.ts";
import { convert } from "./pages/convert.ts";
import { edit } from "./pages/edit.ts";
import { cues } from "./pages/preview.ts";

export default plugin({ commands: { edit, convert }, previews: { cues }, columns: { count } });
