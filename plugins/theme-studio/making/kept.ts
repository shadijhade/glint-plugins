// What of a sidebar is kept clear for the stickers that nothing is to lie over, just as Glint does it.

/** What a sticker says of its place, as far as it matters here. */
export interface Stuck {
    readonly on?: string;
    readonly at?: string;
    readonly y?: number;
    readonly room?: number;
    readonly keepsClear?: boolean;
}

/** How much of the sidebar's height is kept clear for one at the most: it isn't there where it would need more. */
const MOST = 0.34;

/** How far into the sidebar nothing else is, from its top or from its foot, for a sticker so `tall`. */
function farOf({ on, at = "bottom-end", y = 24, keepsClear = false }: Stuck, tall: number): number {
    const isAtAnEnd = at.startsWith("top") || at.startsWith("bottom");
    return keepsClear && on === "sidebar" && isAtAnEnd ? Math.max(0, y + tall) : 0;
}

/** Whether a part of the window that is so `wide` and `high` has room for a sticker so `tall`. */
export const hasRoom = (sticker: Stuck, { wide, high }: { wide: number; high: number }, tall: number): boolean =>
    wide >= (sticker.room ?? 0) && farOf(sticker, tall) <= high * MOST;

/** How much of the top and of the foot of a sidebar is kept clear for those of `all`, where each is as tall as that says. */
export function keptClear<One extends Stuck>(
    all: readonly One[],
    sidebar: { wide: number; high: number },
    tallOf: (one: One) => number,
): { top: number; foot: number } {
    const kept = { top: 0, foot: 0 };
    for (const one of all) {
        const tall = tallOf(one);
        if (!hasRoom(one, sidebar, tall)) continue;
        const end = one.at?.startsWith("top") ? "top" : "foot";
        kept[end] = Math.max(kept[end], farOf(one, tall));
    }
    return kept;
}
