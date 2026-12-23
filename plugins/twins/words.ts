// What Twins says to the person.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{n} files so far": { one: "{n} file so far", other: "{n} files so far" },
        "{n} pictures so far": { one: "{n} picture so far", other: "{n} pictures so far" },
        "{n} files are only online, such as “{name}”": {
            one: "“{name}” is only online. Keep it on this PC to have it compared",
            other: "{n} files are only online, such as “{name}”. Keep them on this PC to have them compared",
        },
        "{n} items can't be read, such as “{name}”": {
            one: "“{name}” can't be read",
            other: "{n} items can't be read, such as “{name}”",
        },
        "In {n} groups all files are ticked, so nothing would be left of “{name}”": {
            one: "All copies of “{name}” are ticked, so nothing would be left of it",
            other: "In {n} groups all files are ticked, so nothing would be left of “{name}” and others",
        },
        "Recycle {n} files": { one: "Recycle {n} file", other: "Recycle {n} files" },
        "Recycle {n} files and free {size}": {
            one: "Recycle {n} file and free {size}",
            other: "Recycle {n} files and free {size}",
        },
        "{n} files have changed since they were compared, such as “{name}”. They stay": {
            one: "“{name}” has changed since it was compared, and stays",
            other: "{n} files have changed since they were compared, such as “{name}”. They stay",
        },
        "Copy {n} files ({size}) to “{name}”": {
            one: "Copy {n} file ({size}) to “{name}”",
            other: "Copy {n} files ({size}) to “{name}”",
        },
    },
});
