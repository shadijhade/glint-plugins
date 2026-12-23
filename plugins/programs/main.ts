// Programs: a place in the sidebar that has winget and Scoop update, install and remove what is on the PC.

import { plugin } from "glint";
import { programs } from "./page.ts";

export default plugin({ places: { programs } });
