// The person's own drawings for folders and files: an SVG file takes the place of an icon.

import { type Drawn, files, format, type Item, looks, ui } from "glint";
import { namedBy } from "../making/agent/names.ts";
import { middle } from "../making/color.ts";
import { styleOf, withStyle } from "../making/theme.ts";
import { say } from "../words.ts";
import { FILES, FOLDERS, type Icon } from "./icons.ts";
import { hasIcon, withIconOf } from "./pad/uses.ts";
import type { Side, Studio } from "./studio.ts";
import { bring, DRAWINGS, shapesOf } from "./svg.ts";
import type { Work } from "./work.ts";

/** What this page is called among the tabs of "Files". */
export const OWN_ICONS = "own-icons";

/** How many files are named at the most that are for no icon. */
const NAMED = 3;

/** Whether a drawing that is called so is for an icon, on both sides or on one. */
const isIcon = (name: string): boolean => [...FOLDERS, ...FILES].some((icon) => icon.name === namedBy(name).base);

/** What an icon looks like on its tile: the drawing that the look has for it, or a sign where there is none. */
function pictureOf({ theme, isDark, seen }: Work, { name, sign }: Icon): Drawn {
    const { [name]: both, [`${name}-${isDark ? "dark" : "light"}`]: own = both } = styleOf(theme).drawings ?? {};
    if (!own) return looks.sign(sign, { color: seen.quiet });
    const color = name.startsWith("folder") ? seen.folder : middle(seen.accent);
    return looks.sign(`own:${name}`, { color, theme: withStyle(theme, { drawings: { [name]: own }, stickers: [] }) });
}

export function ownIcons({ work, given }: Studio): Side {
    let [chosen] = FOLDERS;

    /** Has the look have a file as the icon that is chosen, or several as the ones that they are called like. */
    async function takes(items: readonly Item[]): Promise<void> {
        const all = items.map((item) => ({ item, icon: items.length > 1 ? item.stem.toLowerCase() : chosen.name }));
        const drawn = await Promise.all(
            all
                .filter(({ icon }) => isIcon(icon))
                // One for both sides comes before those for one, which it would take away.
                .sort((one, other) => (one.icon < other.icon ? -1 : 1))
                .map(async ({ item, icon }) => ({ icon, svg: await shapesOf(item) })),
        );
        if (drawn.length > 0) {
            await bring(work, drawn.length > 1 ? say("Icons") : say("Icon"), (theme) =>
                drawn.reduce((theme, { icon, svg }) => withIconOf(theme, icon, svg), theme),
            );
        }
        const others = all.filter(({ icon }) => !isIcon(icon)).map(({ item }) => item.name);
        if (others.length === 0) return;
        const names = format.facts([...others.slice(0, NAMED), others.length > NAMED && "…"]);
        given.notify(say("Left out, as no icon is called so: {names}", { names }));
    }

    async function pick(icon: Icon): Promise<void> {
        chosen = icon;
        const item = await files.pick(say("Your drawing"), DRAWINGS);
        if (item) await takes([item]);
    }

    const tiles = (id: string, icons: readonly Icon[]) =>
        ui.tiles(icons, {
            id,
            size: "small",
            pick: "one",
            picked: icons.filter((icon) => icon === chosen),
            picture: (icon) => pictureOf(work, icon),
            title: ({ label }) => say(label),
            change: ([icon = chosen]) => void (chosen = icon),
            open: pick,
        });

    return {
        blocks: () => [
            ui.text(`### ${say("Folders")}`),
            tiles("folder-icons", FOLDERS),
            ui.text(`### ${say("Files")}`),
            tiles("file-icons", FILES),
            ui.text(`### ${say(chosen.label)}`),
            ui.button(say("Choose an SVG…"), () => pick(chosen), { icon: "image-up", main: true }),
            ui.button(say("Take it away"), () => work.change(say("Icon"), (theme) => withIconOf(theme, chosen.name)), {
                icon: "trash-2",
                off: !hasIcon(work.theme, chosen.name),
            }),
            ui.text(
                say("You can also drop files here. Several at once go by their names: for this icon that is {file}", {
                    file: `\`${chosen.name}.svg\``,
                }),
            ),
            ui.dropped(say("Use it as an icon"), takes, { types: DRAWINGS }),
        ],
    };
}
