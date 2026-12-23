// Finds files that are there twice, pictures that look alike, and what differs between two folders.

import { plugin } from "glint";
import { alike } from "./pages/alike.ts";
import { compare } from "./pages/compare.ts";
import { twins } from "./pages/twins.ts";

export default plugin({
    commands: { twins, alike, compare },
});
