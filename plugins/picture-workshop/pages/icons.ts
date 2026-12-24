// "Make icons…": one picture as an icon for Windows, and as the icons of a website.

import { ui, type Call, type Content, type Item, type Picture, type View } from "glint";
import { bitmap, ico, type IconPicture } from "../making/ico.ts";
import { clear, plain } from "../making/plain.ts";
import { scaled, type Size } from "../making/recipe.ts";
import { FAVICON_SIDES, HTML, WEB_ICONS, webManifest, type WebIcon } from "../making/website.ts";
import { say } from "../words.ts";
import { pictureField } from "./settings.ts";

/** All sizes in which Windows shows an icon, at each scale of the screen. */
const WINDOWS_SIDES = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256];

/** From this size on, a picture in an icon is a PNG. */
const PNG_SIDE = 256;

/** Those that the page shows, which are as many as stand in one row. */
const SHOWN_SIDES = [256, 96, 48, 32, 16];

/** What makes up for the sharpness that a picture loses when it becomes so small. */
const SHARPNESS = 20;

interface State {
    items: Item[];
    item: Item;
    size: Size;
    /** What becomes of a picture that isn't square. */
    shape: "whole" | "cut";
    isForWindows: boolean;
    isForWebsite: boolean;
    /** What is behind the icons of phones. */
    color: string;
    /** The folder with the icons of the website, once it is there. */
    folder?: Item;
}

export async function icons(call: Call): Promise<View> {
    const [item] = call.items;
    const state: State = {
        items: call.items,
        item,
        size: await item.picture().size(),
        shape: "whole",
        isForWindows: true,
        isForWebsite: true,
        color: "#ffffff",
    };
    return () => (state.folder ? madeForWebsite(state.folder, call) : view(state, call));
}

function view(state: State, call: Call) {
    const { items, item, size, shape, isForWindows, isForWebsite, color } = state;
    const choose = async (item: Item) => {
        state.size = await item.picture().size();
        state.item = item;
    };
    const longest = Math.max(size.width, size.height);
    const shapes = [
        { value: "whole", label: say("Leave room beside it") },
        { value: "cut", label: say("Cut off the edges") },
    ] as const;
    return ui.page(
        say("Icons of “{name}”", { name: item }),
        pictureField(items, item, choose),
        longest < PNG_SIDE &&
            ui.note(say("It has only {n} pixels on its longest side, so the large icons are soft", { n: longest })),
        ui.tiles(SHOWN_SIDES, {
            picture: (side) => iconOf(state, side),
            title: (side) => `${side} × ${side}`,
        }),
        size.width !== size.height &&
            ui.choice(say("It isn't square"), shape, shapes, { change: (shape) => void (state.shape = shape) }),
        ui.switch(say("Icon for Windows"), isForWindows, {
            hint: say("“{name}.ico” with {n} sizes", { name: item.stem, n: WINDOWS_SIDES.length }),
            change: (isOn) => void (state.isForWindows = isOn),
        }),
        ui.switch(say("Icons for a website"), isForWebsite, {
            hint: say("A folder “{name}” with what browsers and phones look for", { name: folderFor(item) }),
            change: (isOn) => void (state.isForWebsite = isOn),
        }),
        isForWebsite &&
            ui.color(say("Color behind them on phones"), color, { change: (color) => void (state.color = color) }),
        ui.button(say("Make the icons"), () => makeIcons(state, call), {
            main: true,
            off: !isForWindows && !isForWebsite,
        }),
    );
}

/** What the folder for the icons of the website is called. */
const folderFor = (item: Item): string => say("{name} icons", { name: item.stem });

/** What to do with the icons of the website, which are in this `folder`. */
function madeForWebsite(folder: Item, { copy, open }: Call): Content {
    return [
        ui.note(say("The icons are in “{name}”", { name: folder }), "good"),
        say("Put the files into the top folder of the website, and these lines into the head of its pages:"),
        ui.code(HTML, "html"),
        ui.button(say("Copy the lines"), () => copy(HTML), { main: true, icon: "copy" }),
        ui.button(say("Open the folder"), () => open(folder), { icon: "folder-open" }),
    ];
}

async function makeIcons(state: State, call: Call): Promise<void> {
    const { item, isForWindows, isForWebsite } = state;
    if (isForWindows) {
        const file = await item.beside(`${item.stem}.ico`).write(await icoOf(state, WINDOWS_SIDES, call));
        call.notify(say("“{name}” is made", { name: file }));
    }
    if (isForWebsite) state.folder = await makeWebsite(state, call);
    else call.close();
}

async function makeWebsite(state: State, call: Call): Promise<Item> {
    const { item, color } = state;
    const folder = await item.beside(folderFor(item)).makeFolder();
    await folder.inside("favicon.ico").write(await icoOf(state, FAVICON_SIDES, call));
    for (const icon of WEB_ICONS) {
        await call.progress(icon.name);
        await folder.inside(icon.name).write(await webIcon(state, icon).encode("png"));
    }
    await folder.inside("site.webmanifest").write(webManifest(item.stem, color));
    return folder;
}

/** An `.ico` with the picture in all these sizes. */
async function icoOf(state: State, sides: readonly number[], { progress }: Call): Promise<Uint8Array<ArrayBuffer>> {
    const pictures: IconPicture[] = [];
    for (const side of sides) {
        await progress(pictures.length, sides.length);
        const icon = iconOf(state, side);
        const bytes = side < PNG_SIDE ? bitmap(await icon.pixels()) : await icon.encode("png");
        pictures.push({ side, bytes });
    }
    return ico(pictures);
}

/** The picture as a square with so many pixels on a side. */
function iconOf({ item, size, shape }: State, side: number): Picture {
    const picture = item.picture();
    const { width, height } = size;
    if (shape === "cut") {
        const edge = Math.min(width, height);
        const [x, y] = [Math.floor((width - edge) / 2), Math.floor((height - edge) / 2)];
        return sharpened(picture.crop(x, y, edge, edge).resize(side, side), side < edge);
    }
    const longest = Math.max(width, height);
    const inner = scaled(size, side / longest);
    const small = sharpened(picture.resize(inner.width, inner.height), side < longest);
    return width === height ? small : inTheMiddle(clear(side, side), side, small, inner);
}

function sharpened(picture: Picture, isSmaller: boolean): Picture {
    return isSmaller ? picture.sharpen(SHARPNESS) : picture;
}

function webIcon(state: State, { side, part = 1, isSolid }: WebIcon): Picture {
    if (!isSolid) return iconOf(state, side);
    const inner = Math.floor(side * part);
    return inTheMiddle(plain(side, side, state.color), side, iconOf(state, inner), { width: inner, height: inner });
}

function inTheMiddle(ground: Picture, side: number, picture: Picture, { width, height }: Size): Picture {
    return ground.put(picture, Math.floor((side - width) / 2), Math.floor((side - height) / 2));
}
