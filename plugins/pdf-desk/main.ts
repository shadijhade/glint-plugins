// PDF Desk: what it has in the menus. Each command has a page of its own.

import { plugin } from "glint";
import { about } from "./pages/about.ts";
import { arrange } from "./pages/arrange.ts";
import { pictures } from "./pages/pictures.ts";
import { smaller } from "./pages/smaller.ts";
import { split } from "./pages/split.ts";

export default plugin({
    commands: { arrange, split, pictures, smaller, about },
});
