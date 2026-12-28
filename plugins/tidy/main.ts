// Tidy: smart folder organizer with built-in recipes, topic clusters, custom rules, live desk marks, and your own agent.

import { plugin } from "glint";
import { deskPlace } from "./pages/desk.ts";
import { deskMarks } from "./pages/marks.ts";
import { searchDesks } from "./pages/search.ts";
import { springCleanCommand, tidyCommand } from "./pages/tidy.ts";

export default plugin({
    commands: {
        tidy: tidyCommand,
        springClean: springCleanCommand,
    },
    places: {
        desk: deskPlace,
    },
    marks: {
        deskMarks,
    },
    search: {
        desks: searchDesks,
    },
});
