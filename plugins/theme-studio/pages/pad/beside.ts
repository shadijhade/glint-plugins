// How large the pad and the paint box under it are, and the strip that both leave free on their right. The scroll bar of
// the page lies there, in every language, and what is drawn or chosen with the pointer has to keep clear of it.

/** How many pixels are drawn on from side to side. In a wide panel they are no larger, so that all stays in sight. */
export const WIDE = 448;

/** What part of the width of a picture is free. */
const FREE = 1 / 20;

/** How many pixels are free beside what is drawn, when that is so `wide`. */
export const freeBeside = (wide: number): number => Math.round((wide * FREE) / (1 - FREE));

/** Where on the whole picture that is which is so far `across` what is drawn, from 0 to 1. */
export const onPicture = (across: number): number => across * (1 - FREE);

/** Where on what is drawn that is which is so far `across` the whole picture. */
export const onDrawn = (across: number): number => Math.min(1, across / (1 - FREE));
