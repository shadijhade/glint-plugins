// The tab "Files": the rows and the tiles that they are in, their icons, and the person's own drawings for those.

import { say } from "../words.ts";
import { filesCorner, filesNear, iconsNear } from "./background/near-files.ts";
import { near } from "./background/views.ts";
import { OWN_ICONS, ownIcons } from "./own-icons.ts";
import type { Side, Studio } from "./studio.ts";
import { type Kind, shelved } from "./ways.ts";

export const FILES: Kind = {
    id: "file-ways",
    of: ["marks", "rows", "stripes", "tiles", "names"],
    ways: {
        "Lined paper": { rows: "ruled", marks: "line" },
        "Photo album": { tiles: "polaroid", marks: "outline" },
        "Every file a card": { rows: "cards", tiles: "card" },
        Shelves: { stripes: true, tiles: "shelf" },
        "Colorful names": { names: "kinds", marks: ["fill", "outline"] },
        "Strong marks": { marks: "solid", names: ["plain", "folders"] },

        "Index cards": { rows: "cards", tiles: "card", names: "kinds", marks: "solid" },
        Ledger: { rows: "ruled", stripes: true, marks: "outline", names: "folders" },
        "Prints on cards": { rows: "cards", tiles: "polaroid", marks: "line" },
        Bookcase: { rows: "ruled", tiles: "shelf", names: "kinds", marks: "outline" },
        Striped: { stripes: true, tiles: "card", marks: "solid" },
        "A thin line": { marks: "line" },
    },
    picture: near(filesNear, filesCorner),
};

const ICONS: Kind = {
    id: "icon-ways",
    of: ["icons", "tones", "strokes"],
    ways: {
        Glass: { icons: "glass", strokes: "thin" },
        "Pastel shapes": { icons: "flat", tones: "pastel" },
        "Neon tubes": { icons: "neon", strokes: "thin" },
        Pencil: { icons: "sketch", tones: "muted" },
        "Large pixels": { icons: "pixel", strokes: "sharp" },
        "Ink outlines": { icons: "line", tones: "ink", strokes: ["thin", "regular"] },

        Stamped: { icons: "block", strokes: "thick" },
        "Two colors": { icons: "flat", tones: "two" },
        "Colored outlines": { icons: "line", tones: "kinds" },
        "Old game": { icons: "pixel", tones: "two", strokes: "sharp" },
        Sugared: { icons: "glint", tones: "pastel", strokes: "thick" },
        Silhouettes: { icons: "flat", tones: "ink", strokes: "sharp" },

        "Colored pencils": { icons: "sketch", tones: "kinds", strokes: "thick" },
        "One color": { icons: "glint", tones: "one" },
        "One tube of light": { icons: "neon", tones: "one", strokes: "thin" },
        "Faded prints": { icons: "block", tones: "muted", strokes: "sharp" },
        "Tinted glass": { icons: "glass", tones: "one", strokes: "thin" },
        Quiet: { icons: "glint", tones: "muted", strokes: "thin" },
    },
    picture: near(iconsNear, filesCorner),
};

export const files = (studio: Studio): Side =>
    shelved(
        studio,
        [
            { kind: FILES, label: () => say("Rows and tiles"), sections: ["file-look"] },
            { kind: ICONS, label: () => say("Icons"), sections: ["icons"] },
        ],
        { id: OWN_ICONS, label: () => say("Your own"), side: ownIcons(studio) },
    );
