// What Media Desk says to the person.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "What is in {n} files": { one: "What is in {n} file", other: "What is in {n} files" },
        "Save {n} copies without tags": { one: "Save a copy without tags", other: "Save {n} copies without tags" },
        "Join {n} files": { one: "Join {n} file", other: "Join {n} files" },
        "The sound of {n} files": { one: "The sound of {n} file", other: "The sound of {n} files" },
        "{n} channels": { one: "{n} channel", other: "{n} channels" },
        "Convert {n} files": { one: "Convert {n} file", other: "Convert {n} files" },
        "Make {n} videos smaller": { one: "Make {n} video smaller", other: "Make {n} videos smaller" },
        "{n} files are made": { one: "The file is made", other: "{n} files are made" },
        "{made} of {n} files are made": { one: "The file isn't made", other: "{made} of {n} files are made" },
    },
});
