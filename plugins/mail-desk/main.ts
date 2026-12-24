// Mail Desk: what it has in the menus, in the pane beside the files, and in the list of files.

import { plugin } from "glint";
import { columns } from "./columns.ts";
import { convert } from "./pages/convert.ts";
import { look } from "./pages/look.ts";
import { mailbox } from "./pages/mailbox.ts";
import { names } from "./pages/names.ts";
import { calendar, contacts, message } from "./pages/previews.ts";
import { save } from "./pages/save.ts";

export default plugin({
    commands: { look, save, convert, names },
    previews: { message, mailbox, contacts, calendar },
    columns,
});
