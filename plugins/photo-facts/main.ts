// Photo Facts: what it has in the menus and in the list of files. Each command has a page of its own.

import { plugin } from "glint";
import { columns } from "./columns.ts";
import { clock } from "./pages/clock.ts";
import { facts } from "./pages/facts.ts";
import { folders } from "./pages/folders.ts";
import { names } from "./pages/names.ts";
import { takeOut } from "./pages/take-out.ts";

export default plugin({
    commands: { facts, takeOut, clock, names, folders },
    columns,
});
