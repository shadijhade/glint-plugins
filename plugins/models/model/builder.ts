// Puts a model together while its file is read.

import { say } from "../words.ts";
import { hasColors } from "./colors.ts";
import { floatsOf, moreFloats, moreNumbers, numbersOf } from "./growing.ts";
import {
    PLAIN,
    type About,
    type Corners,
    type Floats,
    type Material,
    type Model,
    type Numbers,
    type Part,
    type Vector,
} from "./model.ts";
import { Points } from "./points.ts";
import { used } from "./used.ts";

/** How far from zero a model can lie before 32 bits are too few to say where its points are. */
const FAR = 8192;

export class Builder {
    readonly points = new Points();
    /** How many triangles there are, and how many were left out as one of their points is nowhere. */
    count = 0;
    broken = 0;
    /** The materials with their numbers, and the one that is used now. */
    readonly #materials = new Map<Material, number>();
    #material = 0;
    #triangles: Numbers;
    #parts: Part[] = [];
    #part = { name: "", from: 0 };
    #origin: Vector = [0, 0, 0];
    #materialOf?: Numbers;
    #colors?: Numbers;
    #normals?: Numbers;
    #uvs?: Floats;

    /** `expected` is how many triangles there will be, as far as the file says that. */
    constructor(expected = 1 << 10) {
        this.#triangles = new Uint32Array(expected * 3);
    }

    /** The number of the point that is there in the file. */
    point(x: number, y: number, z: number): number {
        if (this.points.count === 0) this.#origin = [originOf(x), originOf(y), originOf(z)];
        return this.points.add(x - this.#origin[0], y - this.#origin[1], z - this.#origin[2]);
    }

    /** Where the point with this `number` is in the file. */
    placeOf(number: number): Vector {
        const { places } = this.points;
        const [x, y, z] = this.#origin;
        return [places[number * 3] + x, places[number * 3 + 1] + y, places[number * 3 + 2] + z];
    }

    /** Adds the triangle between three points, unless one of them is nowhere. It says whether it has. */
    add(a: number, b: number, c: number): boolean {
        const known = this.points.count;
        // Written so that it is right for what is no number too: broken files name points that they don't have.
        if (!(a < known && b < known && c < known)) {
            this.broken += 1;
            return false;
        }
        const at = this.count * 3;
        const triangles = moreNumbers(this.#triangles, at + 3);
        triangles[at] = a;
        triangles[at + 1] = b;
        triangles[at + 2] = c;
        this.#triangles = triangles;
        if (this.#material !== 0) this.#keepMaterial();
        this.count += 1;
        return true;
    }

    #keepMaterial(): void {
        this.#materialOf = moreNumbers(this.#materialOf ?? new Uint32Array(1 << 10), this.count + 1);
        this.#materialOf[this.count] = this.#material;
    }

    /** The triangles from here on have this `material`. */
    use(material: Material): void {
        // Those before the first one have none.
        if (this.count > 0 && this.#materials.size === 0) this.#materials.set(PLAIN, 0);
        const number = this.#materials.get(material) ?? this.#materials.size;
        this.#materials.set(material, number);
        this.#material = number;
    }

    /** Gives colors to the corners of the triangle that was added last. */
    color(a: number, b: number, c: number): void {
        const at = this.count * 3 - 3;
        const colors = moreNumbers(this.#colors ?? new Uint32Array(3 << 10), at + 3);
        colors[at] = a;
        colors[at + 1] = b;
        colors[at + 2] = c;
        this.#colors = colors;
    }

    /** Says for a corner (0, 1 or 2) of the triangle that was added last where it is on the picture. */
    uv(corner: number, across: number, down: number): void {
        const at = this.count * 6 - 6;
        const uvs = moreFloats(this.#uvs ?? new Float32Array(6 << 10), at + 6);
        uvs[at + corner * 2] = placeOf(across);
        uvs[at + corner * 2 + 1] = placeOf(down);
        this.#uvs = uvs;
    }

    /** Gives the triangle that was added last the packed normals of its corners. */
    normal(a: number, b: number, c: number): void {
        const at = this.count * 3 - 3;
        const normals = moreNumbers(this.#normals ?? new Uint32Array(3 << 10), at + 3);
        normals[at] = a;
        normals[at + 1] = b;
        normals[at + 2] = c;
        this.#normals = normals;
    }

    /** Gives the corners of the triangle that was added last what the points `a`, `b` and `c` have of all this. */
    dress({ colors, normals, uvs }: Corners, a: number, b: number, c: number): void {
        if (colors) this.color(colors[a], colors[b], colors[c]);
        if (normals) this.normal(normals[a], normals[b], normals[c]);
        if (!uvs) return;
        this.uv(0, uvs[a * 2], uvs[a * 2 + 1]);
        this.uv(1, uvs[b * 2], uvs[b * 2 + 1]);
        this.uv(2, uvs[c * 2], uvs[c * 2 + 1]);
    }

    /** What is added from here on belongs to a part called `name`. */
    beginPart(name: string): void {
        this.#endPart();
        this.#part = { name, from: this.count };
    }

    #endPart(): void {
        const { name, from } = this.#part;
        if (this.count > from) this.#parts.push({ name, from, to: this.count });
    }

    /** The model, and what its file says `about` it. Nothing can be added any more. */
    finish(about: Omit<About, "broken" | "notes"> & { notes?: readonly string[] }): Model {
        if (this.count === 0) throw new Error(say("There is no 3D model in it"));
        this.#endPart();
        const corners = this.count * 3;
        const colors = this.#colors && hasColors(this.#colors) ? this.#colors : undefined;
        const points = floatsOf(this.points.places, this.points.count * 3);
        return {
            ...used({ points, triangles: numbersOf(this.#triangles, corners) }),
            origin: this.#origin,
            parts: this.#parts,
            materials: this.#materials.size > 0 ? [...this.#materials.keys()] : [PLAIN],
            materialOf: this.#materialOf && numbersOf(this.#materialOf, this.count),
            corners: {
                colors: colors && numbersOf(colors, corners),
                normals: this.#normals && numbersOf(this.#normals, corners),
                uvs: this.#uvs && floatsOf(this.#uvs, corners * 2),
            },
            about: { notes: [], ...about, broken: this.broken },
        };
    }
}

/** A place on a picture, which is at its edge when a broken file has no number for it, or none that has room. */
const placeOf = (number: number): number => (Number.isFinite(Math.fround(number)) ? number : 0);

/** Where a coordinate begins to count in a model with a point at `first`, unless that has no room in 32 bits. */
export const originOf = (first: number): number =>
    Math.abs(first) < FAR || !Number.isFinite(Math.fround(first)) ? 0 : Math.round(first);
