// Picture Workshop: what it has in the menus. Each command has a file of its own.

import { plugin } from "glint";
import { icons } from "./pages/icons.ts";
import { mark } from "./pages/mark.ts";
import { resize } from "./pages/resize.ts";
import { sheet } from "./pages/sheet.ts";
import { shrink } from "./pages/shrink.ts";

export default plugin({
    commands: { resize, shrink, icons, sheet, mark },
});
