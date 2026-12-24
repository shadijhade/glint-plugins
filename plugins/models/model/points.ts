// Gives points their numbers, and those that are equal the same one. An STL has each corner of each triangle by itself:
// only once equal ones are joined, it is known which triangles lie next to each other.

import { moreFloats } from "./growing.ts";
import type { Floats } from "./model.ts";

/** The number of a point that lies nowhere, as one of its coordinates is no number. */
export const NOWHERE = 0xffffffff;

/**
 * What is nearer to 0 than this is 0. A program that makes a round shape gets 1e-16 where it comes back to its begin,
 * and the shape would be open there.
 */
const NEARLY_ZERO = 1e-9;

/** What the bits of each coordinate are multiplied with, and then all of them, so that near points land far apart. */
const MIX = [0x9e3779b1, 0x85ebca77, 0xc2b2ae3d, 0x2c1b3c6d] as const;

/** How many slots a part begins with. */
const FIRST_SLOTS = 1 << 8;

export class Points {
    /** Three coordinates for each point, with room for more behind them. */
    places: Floats = new Float32Array(3 << 10);
    count = 0;
    /** The number of a point and 1, in the slot that its hash gives or the next one that is free. 0 is free. */
    #slots = new Uint32Array(FIRST_SLOTS);
    /** The points before this one belong to other parts. */
    #first = 0;
    readonly #exact = new Float32Array(3);
    readonly #bits = new Uint32Array(this.#exact.buffer);

    /** The number of the point at these coordinates, which is a new one if there was none. */
    add(x: number, y: number, z: number): number {
        const exact = this.#exact;
        exact[0] = Math.abs(x) < NEARLY_ZERO ? 0 : x;
        exact[1] = Math.abs(y) < NEARLY_ZERO ? 0 : y;
        exact[2] = Math.abs(z) < NEARLY_ZERO ? 0 : z;
        if (!Number.isFinite(exact[0] + exact[1] + exact[2])) return NOWHERE;
        const slots = this.#slots;
        const places = this.places;
        const mask = slots.length - 1;
        let slot = hashAt(this.#bits, 0) & mask;
        for (let there = slots[slot]; there !== 0; there = slots[slot]) {
            const at = there * 3 - 3;
            if (places[at] === exact[0] && places[at + 1] === exact[1] && places[at + 2] === exact[2]) return there - 1;
            slot = (slot + 1) & mask;
        }
        const number = this.count;
        slots[slot] = this.count = number + 1;
        this.places = moreFloats(places, number * 3 + 3);
        this.places.set(exact, number * 3);
        if ((this.count - this.#first) * 2 > slots.length) this.#makeRoom();
        return number;
    }

    /** From here on, a point is a new one though there is one of another part where it is. */
    beginPart(): void {
        this.#first = this.count;
        this.#slots = new Uint32Array(FIRST_SLOTS);
    }

    #makeRoom(): void {
        const slots = new Uint32Array(this.#slots.length * 2);
        const mask = slots.length - 1;
        const bits = new Uint32Array(this.places.buffer);
        for (let number = this.#first; number < this.count; number += 1) {
            let slot = hashAt(bits, number * 3) & mask;
            while (slots[slot] !== 0) slot = (slot + 1) & mask;
            slots[slot] = number + 1;
        }
        this.#slots = slots;
    }
}

function hashAt(bits: Uint32Array, at: number): number {
    const sum = Math.imul(bits[at], MIX[0]) ^ Math.imul(bits[at + 1], MIX[1]) ^ Math.imul(bits[at + 2], MIX[2]);
    // The low bits of round numbers are all 0, and only the high ones tell them apart.
    const hash = Math.imul(sum ^ (sum >>> 15), MIX[3]);
    return hash ^ (hash >>> 13);
}
