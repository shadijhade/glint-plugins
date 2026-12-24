// The tab "Stickers": a pad for signs of one's own, what they can be for in the look, and Glint's own stickers.

import { type Content, looks, ui } from "glint";
import { type Begin, BEGINS } from "../making/pixels.ts";
import type { Theme } from "../making/theme.ts";
import { say } from "../words.ts";
import { pickDrawing, takesDrawings } from "./pad/brought.ts";
import { creature, Desk } from "./pad/desk.ts";
import { inkColors } from "./pad/inks.ts";
import { seenAlone } from "./pad/pictures.ts";
import { several } from "./pad/several.ts";
import {
    drawingsForPad,
    ICONS,
    iconIn,
    isFrom,
    isPattern,
    isSign,
    newDrawing,
    stuck,
    withIcon,
    withPattern,
    withSign,
} from "./pad/uses.ts";
import { padSettings, padToDraw } from "./pad.ts";
import type { Side, Studio } from "./studio.ts";

export function stickers({ work }: Studio): Side {
    let desk: Desk;
    /** The signs to begin with, each as it looks in the colors that there are. */
    let begins: (Begin & { picture: Uint8Array<ArrayBuffer> })[] = [];
    /** What stands below the pad. */
    let below: Content;

    const change = (label: string, make: (theme: Theme) => Theme) => {
        desk.isLast = false;
        return work.change(label, make);
    };

    const many = several(work, (make) => change(say("Stickers"), make));

    /** What the drawing can be for besides a sticker. A press puts it there, and the next one takes it away again. */
    function uses(): Content {
        const { drawing } = desk.board;
        const { name } = drawing;
        const { theme } = work;
        const use = (label: string, icon: string, isThere: boolean, put: (theme: Theme, isOn: boolean) => Theme) =>
            ui.button(label, () => change(label, (theme) => put(theme, !isThere)), { icon: isThere ? "check" : icon });
        const icons = ICONS.map((icon) => ({ value: icon.name, label: say(icon.label) }));
        return [
            ui.text(`### ${say("Use it for more")}`),
            use(say("On all folders"), "folder", isSign(theme, "folderSign", name), (theme, isOn) =>
                withSign(theme, "folderSign", drawing, isOn),
            ),
            use(say("In the title bar"), "panel-top", isSign(theme, "emblem", name), (theme, isOn) =>
                withSign(theme, "emblem", drawing, isOn),
            ),
            use(say("As a pattern"), "grid-3x3", isPattern(theme, name), (theme, isOn) =>
                withPattern(theme, drawing, isOn),
            ),
            ui.choice(
                say("As the icon of"),
                iconIn(theme, name) ?? "",
                [{ value: "", label: say("Nothing") }, ...icons],
                { change: (icon) => change(say("Icon"), (theme) => withIcon(theme, drawing, icon || undefined)) },
            ),
        ];
    }

    /** The other drawings of the look. One that is pressed is on the pad again. */
    function others(): Content {
        const colors = inkColors(work.seen);
        const all = drawingsForPad(work.theme).filter(({ name }) => name !== desk.board.drawing.name);
        return (
            all.length > 0 && [
                ui.text(`### ${say("Drawn for this look")}`),
                ui.tiles(all, {
                    id: "drawn",
                    size: "small",
                    pick: "one",
                    picked: [],
                    title: () => say("Go on with this one"),
                    picture: ({ pad }) => seenAlone(pad, colors),
                    change: ([one]) => one && desk.begins(one),
                }),
            ]
        );
    }

    /** The signs that are ready. */
    function ready(): Content {
        const begun = begins.filter(({ id }) => isFrom(desk.board.drawing, id));
        return [
            ui.text(`### ${say("Something to begin with")}`),
            ui.tiles(begins, {
                id: "begins",
                size: "small",
                pick: "one",
                picked: begun,
                title: ({ label }) => say(label),
                picture: ({ picture }) => picture,
                // The one that is there already is taken anew.
                change: ([one = begun[0]]) => one && desk.begins(newDrawing(one.id, one.pad)),
            }),
        ];
    }

    return {
        async opens() {
            desk ??= await Desk.begin(work);
            desk.catchUp();
            const colors = inkColors(work.seen);
            begins = BEGINS.map((begin) => ({ ...begin, picture: seenAlone(begin.pad, colors) }));
        },
        blocks() {
            // It stays as it is while a line goes on, so that nothing holds up the hand.
            if (!desk.isDrawing) below = [uses(), ready(), many(desk), others()];
            return [
                padToDraw(work, desk),
                ui.button(say("Another creature"), () => desk.begins(creature(work)), { icon: "dices" }),
                ui.button(say("A picture…"), () => pickDrawing(work, desk), { icon: "image", small: true }),
                ui.button(
                    say("Stick it on"),
                    () => change(say("Sticker"), (theme) => stuck(theme, desk.board.drawing)),
                    { icon: "sticker", main: true },
                ),
                padSettings(desk),
                below,
                looks.section("stickers"),
                takesDrawings(work, desk),
            ];
        },
    };
}
