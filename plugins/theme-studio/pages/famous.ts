// The colors that people know, each as a small window of the look that is on. A press puts them on it.

import { looks, ui } from "glint";
import { FAMOUS, inFamous } from "../making/famous.ts";
import { isAlikeIn, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import type { Side, Studio } from "./studio.ts";

export const ofFamous = ({ work }: Studio): Side => ({
    blocks() {
        const { theme, isDark } = work;
        // Without the look's own drawings: so the colors can be told apart, and less is sent to Glint.
        const bare = withStyle(theme, { drawings: undefined, stickers: undefined });
        const all = FAMOUS.map((colors) => ({ colors, look: inFamous(bare, colors) }));
        return [
            ui.text(say("Palettes that people know from other programs, for the light and the dark")),
            ui.tiles(all, {
                id: "famous",
                size: "medium",
                pick: "one",
                picked: all.filter(({ look }) => isAlikeIn("colors", look, theme)),
                title: ({ colors }) => colors.name,
                picture: ({ look }) => looks.picture(look, { isDark }),
                change: ([one]) => one && work.change(one.colors.name, (theme) => inFamous(theme, one.colors)),
            }),
        ];
    },
});
