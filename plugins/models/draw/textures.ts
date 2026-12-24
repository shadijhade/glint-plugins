// The pictures that lie on a model. Each is kept in several sizes: one that is seen from afar would flicker otherwise.

import { isForPerson, pictureOf } from "glint";
import type { Beyond, Material, Texture } from "../model/model.ts";
import { BRIGHT } from "./light.ts";

/** A picture in all its sizes: each has half the pixels of the one before, across and down. */
export interface Texels {
    readonly sizes: readonly Size[];
    readonly beyond: readonly [Beyond, Beyond];
}

interface Size {
    readonly data: Uint8ClampedArray<ArrayBuffer>;
    readonly width: number;
    readonly height: number;
}

/** How solid each of the 256 steps is. */
const SOLID = Float32Array.from({ length: 256 }, (_, step) => step / 255);

/** How many pixels all pictures of a model can have together, before each is made smaller. */
const ROOM = 16 << 20;

/** Reads the pictures of all `materials`. Where there is none, or one that can't be read, there is nothing. */
export async function texelsOf(materials: readonly Material[]): Promise<Map<Texture, Texels>> {
    const textures = new Set(materials.flatMap(({ picture }) => picture ?? []));
    const most = Math.min(2048, Math.max(256, 2 ** Math.floor(Math.log2(Math.sqrt(ROOM / textures.size)))));
    const all = new Map<Texture, Texels>();
    for (const texture of textures) {
        try {
            const pixels = await pictureOf(texture.bytes).fit(most).pixels();
            all.set(texture, { sizes: [...smallerAndSmaller(pixels)], beyond: texture.beyond });
        } catch (error) {
            if (!isForPerson(error)) throw error;
        }
    }
    return all;
}

function* smallerAndSmaller(size: Size): Generator<Size> {
    for (let last = size; ; last = halfOf(last)) {
        yield last;
        if (last.width < 2 || last.height < 2) return;
    }
}

/** A picture with the mean of each four pixels. */
function halfOf({ data, width, height }: Size): Size {
    const half = { width: width >> 1, height: height >> 1 };
    const mean = new Uint8ClampedArray(half.width * half.height * 4);
    for (let y = 0, to = 0; y < half.height; y += 1) {
        for (let x = 0, from = y * 2 * width * 4; x < half.width; x += 1, from += 4) {
            for (let part = 0; part < 4; part += 1, from += 1, to += 1) {
                mean[to] = (data[from] + data[from + 4] + data[from + width * 4] + data[from + width * 4 + 4] + 2) >> 2;
            }
        }
    }
    return { ...half, data: mean };
}

/** Looks up a place on a picture. It runs for each pixel, so what goes into it and what comes out stands in arrays. */
export class Lookup {
    /** Where to look, across and down, and how many pixels of the picture lie on one of the screen along each side. */
    readonly at = new Float64Array(3);
    /** What was found: three brightnesses, and how solid it is, from 0 to 1. */
    readonly color = new Float64Array(4);

    /** Takes the mean of the four pixels around the place, by how near they are. */
    find({ sizes, beyond }: Texels): void {
        const pixels = this.at[2];
        const step = pixels > 1 ? Math.min(sizes.length - 1, Math.round(Math.log2(pixels))) : 0;
        const { data, width, height } = sizes[step];
        const x = this.at[0] * width - 0.5;
        const y = this.at[1] * height - 0.5;
        const left = Math.floor(x);
        const top = Math.floor(y);
        const right = x - left;
        const lower = y - top;
        const line = within(top, height, beyond[1]) * width;
        const next = within(top + 1, height, beyond[1]) * width;
        const column = within(left, width, beyond[0]);
        const nextColumn = within(left + 1, width, beyond[0]);
        for (let part = 0; part < 4; part += 1) {
            const bright = part === 3 ? SOLID : BRIGHT;
            const above = mixed(
                bright[data[(line + column) * 4 + part]],
                bright[data[(line + nextColumn) * 4 + part]],
                right,
            );
            const below = mixed(
                bright[data[(next + column) * 4 + part]],
                bright[data[(next + nextColumn) * 4 + part]],
                right,
            );
            this.color[part] = mixed(above, below, lower);
        }
    }
}

const mixed = (one: number, other: number, share: number): number => one + (other - one) * share;

/** Where a place is on a picture that goes on `beyond` its edges, for one along a side with so many pixels. */
function within(place: number, count: number, beyond: Beyond): number {
    if (place >= 0 && place < count) return place;
    if (beyond === "edge" || !Number.isFinite(place)) return place > 0 ? count - 1 : 0;
    const round = beyond === "again" ? count : count * 2;
    const rest = ((place % round) + round) % round;
    return rest < count ? rest : round - 1 - rest;
}
