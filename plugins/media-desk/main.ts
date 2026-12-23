// Media Desk: what it has in the menus. Each command has a file of its own.

import { plugin } from "glint";
import { about } from "./pages/about.ts";
import { convert } from "./pages/convert.ts";
import { cut } from "./pages/cut.ts";
import { join } from "./pages/join.ts";
import { shrink } from "./pages/shrink.ts";
import { sound } from "./pages/sound.ts";

export default plugin({
    commands: { cut, shrink, convert, sound, join, about },
});
