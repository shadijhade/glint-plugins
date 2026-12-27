// Preview pane & Quick Look view ("Media Info"): instant, tabbed technical inspection for any video or audio file.

import { type Look, type View, ui } from "glint";
import { inspectMedia } from "../media/inspect.ts";
import { say } from "../words.ts";
import { createViewState, renderMediaView } from "./view.ts";

export async function mediaPreview(look: Look): Promise<View> {
    const { item } = look;
    if (item.size === 0) {
        return ui.page(say("Media Info"), ui.note(say("This file is empty"), "warn"));
    }

    const report = await inspectMedia(item, { quick: false, cover: true, sidecars: true });
    const state = createViewState();

    return () => renderMediaView(report, state, look, { item });
}
