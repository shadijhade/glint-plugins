// What Picture Workshop says to the person.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "Resize and convert {n} pictures": {
            one: "Resize and convert a picture",
            other: "Resize and convert {n} pictures",
        },
        "Make {n} pictures": { one: "Make the picture", other: "Make {n} pictures" },
        "{n} pictures are made": { one: "The picture is made", other: "{n} pictures are made" },
        "{made} of {n} pictures are made": {
            one: "The picture isn't made",
            other: "{made} of {n} pictures are made",
        },
        "Make {n} pictures smaller": { one: "Make {n} picture smaller", other: "Make {n} pictures smaller" },
        "It has only {n} pixels on its longest side, so the large icons are soft": {
            one: "It has only {n} pixel, so the icons are soft",
            other: "It has only {n} pixels on its longest side, so the large icons are soft",
        },
        "Make {n} sheets": { one: "Make the sheet", other: "Make {n} sheets" },
        "{n} sheets are made": { one: "The sheet is made", other: "{n} sheets are made" },
        "Mark {n} pictures": { one: "Mark the picture", other: "Mark {n} pictures" },
    },
});
