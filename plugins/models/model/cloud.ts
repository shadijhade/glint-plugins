// Puts a cloud of points together while its file is read: what a scanner saw, without triangles between it.

import { say } from "../words.ts";
import { originOf } from "./builder.ts";
import { hasColors } from "./colors.ts";
import { floatsOf, moreFloats, moreNumbers, numbersOf } from "./growing.ts";
import { WHITE, type About, type Model, type Vector } from "./model.ts";

/** The most points that are kept. Of more only some are taken, evenly. */
const MOST = 12_000_000;

export class Cloud {
    count = 0;
    #places = new Float32Array(3 << 10);
    #colors = new Uint32Array(1 << 10);
    #normals = new Uint32Array(1 << 10);
    #origin: Vector = [0, 0, 0];
    #passed = 0;
    readonly #total: number;
    /** One of so many points is kept. */
    readonly #step: number;

    constructor(total: number) {
        this.#total = total;
        this.#step = Math.ceil(total / MOST);
    }

    /** Adds a point with its packed color and normal. 0 is where there is none. */
    add(x: number, y: number, z: number, color: number, normal: number): void {
        this.#passed += 1;
        if (this.#passed % this.#step !== 0) return;
        const number = this.count;
        if (number === 0) this.#origin = [originOf(x), originOf(y), originOf(z)];
        const places = moreFloats(this.#places, number * 3 + 3);
        this.#places = places;
        places[number * 3] = x - this.#origin[0];
        places[number * 3 + 1] = y - this.#origin[1];
        places[number * 3 + 2] = z - this.#origin[2];
        // One that lies nowhere isn't counted, so the next one takes its room.
        if (!Number.isFinite(places[number * 3] + places[number * 3 + 1] + places[number * 3 + 2])) return;
        this.#colors = moreNumbers(this.#colors, number + 1);
        this.#colors[number] = color;
        this.#normals = moreNumbers(this.#normals, number + 1);
        this.#normals[number] = normal;
        this.count += 1;
    }

    finish(about: Omit<About, "broken" | "notes">): Model {
        if (this.count === 0) throw new Error(say("There is no 3D model in it"));
        const some = say("It has {n} points, and one in {step} of them is shown", { n: this.#total, step: this.#step });
        return {
            points: floatsOf(this.#places, this.count * 3),
            origin: this.#origin,
            triangles: new Uint32Array(0),
            parts: [],
            materials: [WHITE],
            corners: {
                colors: hasColors(this.#colors) ? numbersOf(this.#colors, this.count) : undefined,
                normals: this.#normals.some(Boolean) ? numbersOf(this.#normals, this.count) : undefined,
            },
            about: { ...about, broken: 0, notes: this.#step > 1 ? [some] : [] },
        };
    }
}
