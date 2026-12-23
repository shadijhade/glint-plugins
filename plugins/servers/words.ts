// The words of the plugin.

import { words } from "glint";

/** Says the plugin's sentences. The languages come in here later. */
export const say = words({
    en: {
        "{n} files and folders so far": {
            one: "{n} file or folder so far",
            other: "{n} files and folders so far",
        },
        "{n} files so far": { one: "{n} file so far", other: "{n} files so far" },
        "{n} files are in “{folder}”": { one: "{n} file is in “{folder}”", other: "{n} files are in “{folder}”" },
        "{n} files sent to “{server}”": { one: "{n} file sent to “{server}”", other: "{n} files sent to “{server}”" },
        "{n} files were there already": { one: "{n} file was there already", other: "{n} files were there already" },
    },
});
