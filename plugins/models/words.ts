// What Models says to the person.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{n} holes": { one: "{n} hole", other: "{n} holes" },
        "{n} files are written": { one: "The file is written", other: "{n} files are written" },
        "{done} of {n} files are written": {
            one: "The file isn't written",
            other: "{done} of {n} files are written",
        },
        "Check {n} models for printing": {
            one: "Check a model for printing",
            other: "Check {n} models for printing",
        },
        "Repair {n} models": { one: "Repair", other: "Repair {n} models" },
        "Convert {n} models": { one: "Convert a model", other: "Convert {n} models" },
        "Convert {n} files": { one: "Convert", other: "Convert {n} files" },
        "Save pictures of {n} models": { one: "Save a picture of a model", other: "Save pictures of {n} models" },
        "Save {n} pictures": { one: "Save the picture", other: "Save {n} pictures" },
        "{n} pictures aren't there": {
            one: "The picture “{name}” isn't there",
            other: "{n} pictures aren't there, such as “{name}”",
        },
        "{n} pictures on it can't be read": {
            one: "A picture on it can't be read",
            other: "{n} pictures on it can't be read",
        },
        "{n} broken triangles are left out": {
            one: "{n} broken triangle is left out",
            other: "{n} broken triangles are left out",
        },
    },
});
