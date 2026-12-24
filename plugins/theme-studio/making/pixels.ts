// A pad to draw small signs on by hand: a sticker for the window, a sign for every folder, or one for the title bar.

export { type Begin, BEGINS } from "./pixels/begins.ts";
export { padFrom } from "./pixels/brought.ts";
export { svgOf } from "./pixels/drawing.ts";
export {
    emptyPad,
    flipped,
    type Ink,
    isAlike,
    moved,
    outlined,
    type Pad,
    resized,
    SIZES,
    turned,
} from "./pixels/pad.ts";
export { pictureOf } from "./pixels/picture.ts";
export { padIn } from "./pixels/read.ts";
export { chanceSign } from "./pixels/sign.ts";
export { drawnOn, type Mirror, MIRRORS, type Tool, TOOLS } from "./pixels/tools.ts";
