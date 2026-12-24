// Two pictures that look alike, one over the other, to see which of them is better.

import { ui, type Content, type Page } from "glint";
import type { Photo } from "../finding/photos.ts";
import { say } from "../words.ts";
import { isTicked, type Choices } from "./removing.ts";

/** The most pixels that a picture has on a side here. */
const LARGE = 1_600;

/** Shows a `photo` beside the best one of its `group`, and that one beside the next. */
export function closeUp(photo: Photo, group: readonly Photo[], choices: Choices, back: () => void): Page {
    const [best, next] = group;
    const [one, other] = photo === best ? [best, next] : [best, photo];
    const files = group.map(({ file }) => file);
    const about = ({ file, width, height }: Photo): Content => [
        ui.facts([
            [say("Name"), file],
            [say("Folder"), file.parent],
            [say("Pixels"), `${width} × ${height}`],
            [say("Size"), { size: file.size }],
            [say("Changed"), file.modified],
        ]),
        ui.switch(say("Recycle it"), isTicked(file, files, choices), {
            id: file.path,
            change: (goes) => {
                choices.own.set(file, goes);
                choices.mayLoseAll = false;
            },
        }),
    ];
    return ui.page(
        say("“{one}” and “{other}”", { one: one.file, other: other.file }),
        ui.compare(
            one.file.picture().fit(LARGE),
            other.file.picture().fit(LARGE),
            say("“{one}” and “{other}”, one over the other", { one: one.file, other: other.file }),
        ),
        ui.columns(about(one), about(other)),
        ui.button(say("Back"), back, { main: true, icon: "arrow-left", keys: "Escape" }),
    );
}
