// A place for the person's projects, and what frees the space that their builds take.

import { plugin } from "glint";
import { freeUp } from "./pages/space.ts";
import { projects } from "./pages/projects.ts";
import { search } from "./search.ts";

export default plugin({
    commands: { freeUp },
    places: { projects },
    search: { search },
});
