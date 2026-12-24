// How little light gets into hollows and corners. That is what makes a model look solid, and it is told from the depths
// in the picture alone.

import type { Floats } from "../model/model.ts";
import type { Seen } from "./seen.ts";

/** How far around itself a place is hidden from the light by others, in radiuses of the model. */
const REACH = 0.16;

/** How far something can stand out and still hide a place behind it. What is further in front has air behind it. */
const DEEP = REACH * 2.5;

/** How many places around each pixel are looked at. */
const LOOKS = 8;

/** The pattern of pixels that look into other directions. */
const PATTERN = 4;

/** Where each pixel of the pattern looks: across and down, within a circle of radius 1. */
const AROUND = Float32Array.from({ length: PATTERN * PATTERN * LOOKS * 2 }, (_, at) => {
    const look = Math.floor(at / 2) % LOOKS;
    const pixel = Math.floor(at / 2 / LOOKS);
    const turned = ((pixel * 7) % 16) / 16;
    const angle = (look + turned) * 2.399963;
    const far = Math.sqrt((look + 0.3 + 0.7 * turned) / LOOKS);
    return at % 2 === 0 ? Math.cos(angle) * far : Math.sin(angle) * far;
});

/** How much light each pixel gets, from 0 to 1. `focus` is how many samples a radius has at the distance 1. */
export function lightIn(seen: Seen, focus: number, samples: number): Floats {
    const [width, height] = [seen.width / samples, seen.height / samples];
    const depths = depthsOf(seen, width, height, samples);
    const light = new Float32Array(depths.length).fill(1);
    for (let y = 0; y < height; y += 1) findLight(light, depths, width, y, focus / samples);
    return softened(light, depths, width, height);
}

/** How far away what is seen at each pixel is. */
function depthsOf({ width: across, depths }: Seen, width: number, height: number, samples: number): Floats {
    const own = new Float32Array(width * height);
    for (let y = 0, at = 0; y < height; y += 1) {
        for (let x = 0, from = y * samples * across; x < width; x += 1, at += 1, from += samples) {
            own[at] = depths[from];
        }
    }
    return own;
}

/**
 * Finds how much light there is at the pixels of a row, by what stands out around each over the plane that it is on. It
 * takes a whole row, as V8 makes garbage of most numbers that go from one function to another.
 */
function findLight(light: Floats, depths: Floats, width: number, y: number, focus: number): void {
    const height = depths.length / width;
    for (let x = 0, at = y * width; x < width; x += 1, at += 1) {
        const depth = depths[at];
        if (depth === 0) continue;
        const reach = REACH * focus * depth;
        const scale = 1 / (focus * depth);
        const slopeX = slope(depths[at - 1], depth, depths[at + 1]);
        const slopeY = slope(depths[at - width], depth, depths[at + width]);
        const pattern = ((y % PATTERN) * PATTERN + (x % PATTERN)) * LOOKS * 2;
        let hidden = 0;
        for (let look = pattern; look < pattern + LOOKS * 2; look += 2) {
            const moveX = Math.round(AROUND[look] * reach);
            const moveY = Math.round(AROUND[look + 1] * reach);
            const toX = x + moveX;
            const toY = y + moveY;
            if (toX < 0 || toY < 0 || toX >= width || toY >= height) continue;
            const there = depths[toY * width + toX];
            const flat = depth + slopeX * moveX + slopeY * moveY;
            if (there <= flat || flat <= 0) continue;
            // How far it stands out, and how far away it is, both in radiuses.
            const high = 1 / flat - 1 / there;
            if (high >= DEEP || high < 0.004) continue;
            const far = (moveX * moveX + moveY * moveY) * scale * scale;
            hidden += ((high - 0.004) / Math.sqrt(high * high + far)) * (1 - high / DEEP);
        }
        light[at] = 1 - Math.min(1, (hidden / LOOKS) * 1.5);
    }
}

/** How a depth changes from one pixel to the next: as on the side where it changes less, as there is no edge. */
function slope(before: number, here: number, after: number): number {
    const back = before > 0 ? here - before : Infinity;
    const on = after > 0 ? after - here : Infinity;
    const less = Math.abs(back) < Math.abs(on) ? back : on;
    return less === Infinity ? 0 : less;
}

/** The mean of the pattern around each pixel, so that it isn't seen. */
function softened(light: Floats, depths: Floats, width: number, height: number): Floats {
    const soft = new Float32Array(light.length);
    for (let y = 0, at = 0; y < height; y += 1) {
        const [first, last] = [Math.max(0, y - 2), Math.min(height, y + 2)];
        for (let x = 0; x < width; x += 1, at += 1) {
            if (depths[at] === 0) {
                soft[at] = 1;
                continue;
            }
            const [left, right] = [Math.max(0, x - 2), Math.min(width, x + 2)];
            let sum = 0;
            let count = 0;
            for (let row = first; row < last; row += 1) {
                for (let near = row * width + left; near < row * width + right; near += 1) {
                    if (depths[near] === 0) continue;
                    sum += light[near];
                    count += 1;
                }
            }
            soft[at] = sum / count;
        }
    }
    return soft;
}
