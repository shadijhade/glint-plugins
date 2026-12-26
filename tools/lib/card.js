// What a plugin needs for its card in the marketplace: a line that fits there, and a picture. Glint's own check doesn't
// ask for them, as whoever makes a plugin can also keep it for themselves.

import { picturesOf } from "../../sdk/check/folder.js";
import { inOneLine } from "../../sdk/check/text.js";

/** So many characters take two or three lines on a card. */
const [SHORTEST, LONGEST] = [60, 140];

const NO_PICTURE =
    "It has no picture. Put one of the plugin at work into the folder `pictures`: PNG, JPEG or WebP, with 1 MB at most";

/** What is missing for the card of a plugin with this `manifest` and these `files`. */
export function cardFaults({ manifest, files }) {
    const faults = picturesOf(files).length === 0 ? [{ text: NO_PICTURE }] : [];
    // One that isn't there, or is no text, is a fault of plugin.json.
    if (typeof manifest?.description !== "string") return faults;
    const length = [...inOneLine(manifest.description)].length;
    const has = `\`description\` has ${length} characters, and`;
    if (length < SHORTEST) {
        const text = `${has} needs at least ${SHORTEST}. Say what the plugin does, and what it is good for`;
        faults.push({ text, file: "plugin.json" });
    } else if (length > LONGEST) {
        faults.push({ text: `${has} there is room for ${LONGEST} on its card`, file: "plugin.json" });
    }
    return faults;
}
