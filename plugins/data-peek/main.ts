// Data Peek: what it has in the menus and beside the files. Each of them has a page of its own.

import { plugin } from "glint";
import { ask } from "./pages/ask.ts";
import { columns } from "./pages/columns.ts";
import { convert } from "./pages/convert.ts";
import { tables } from "./pages/tables.ts";

export default plugin({
    commands: { ask, convert },
    previews: { tables, columns },
});
