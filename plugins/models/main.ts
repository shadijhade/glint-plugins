// Models: what it has in the menus, in the preview and in the columns. Each has a file of its own.

import { plugin } from "glint";
import { dimensions, triangles } from "./columns.ts";
import { convert } from "./pages/convert.ts";
import { model } from "./pages/model.ts";
import { savePictures } from "./pages/pictures.ts";
import { checkForPrinting } from "./pages/printing.ts";

export default plugin({
    commands: { convert, checkForPrinting, savePictures },
    previews: { model },
    columns: { dimensions, triangles },
});
