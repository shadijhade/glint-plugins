// Says what color a triangle has at a place of a picture: its material's, in the light that falls on it there.

import { isColored } from "../model/colors.ts";
import type { Floats, Numbers } from "../model/model.ts";
import type { Camera } from "./camera.ts";
import type { Coat, Surface } from "./coats.ts";
import { BRIGHT, FAR, FILL, KEY } from "./light.ts";
import type { Scene } from "./scene.ts";
import { Lookup, type Texels } from "./textures.ts";

/** What is asked for the color at a place. */
export interface Shades {
    /** The answer: three brightnesses, and how solid it is, from 0 to 1. */
    readonly color: Float64Array;
    /** Looks at the triangle, or at the point of a cloud, that has this number, where the sample at `x` and `y` is. */
    shade(number: number, x: number, y: number): void;
}

/** How dark the edges of triangles are, and how many pixels wide. Triangles that are smaller than this have none. */
const [EDGE_DARK, EDGE_WIDE, EDGE_FROM] = [0.7, 1.2, 2.5];

/** How much darker and how much brighter a surface is where it is seen from the side. */
const [RIM_DARK, RIM_BRIGHT] = [0.4, 0.09];

/** How solid something is, from 0 to 1, by the 256 steps that a color has for that. */
const SOLID = Float32Array.from({ length: 256 }, (_, step) => step / 255);

/** How round the edge of the shadow is: it begins that much before a surface faces away from the lamp. */
const ROUND = 0.3;

/** What is known of a place stands in an array. First comes how much each corner of the triangle counts there. */
const [FIRST, SECOND, THIRD] = [0, 1, 2];
/** Twice how large the triangle is, in samples, and how dark the edge is that is near the place, from 0 to 1. */
const [SIZE, EDGE] = [3, 4];
/** Where the place is, in radiuses from the middle: to the right, up, and towards the viewer. */
const [X, Y, Z] = [5, 6, 7];
/** Which way the surface faces there, 1 long. */
const [RIGHT, UP, NEAR] = [8, 9, 10];

/** How much light falls on a surface, by how far it faces the lamp: from 1 for right to it down to -1. */
function fallen(facing: number): number {
    if (facing >= ROUND) return facing;
    return facing <= -ROUND ? 0 : (facing + ROUND) ** 2 / (4 * ROUND);
}

/**
 * All of this runs for each pixel, so nothing in it makes garbage. What changes stands in arrays, and functions tell
 * each other only whole numbers, as V8 often makes an object of any other number in a field or an argument.
 */
export class Shader implements Shades {
    readonly color = new Float64Array(4);
    readonly #triangles: Numbers;
    readonly #numbers?: Numbers;
    readonly #normals: Numbers;
    readonly #places: Floats;
    readonly #coat: Coat;
    readonly #camera: Camera;
    readonly #samples: number;
    readonly #hasEdges: boolean;
    /** Which way is to the right, up, and towards the viewer in the model, each 1 long. */
    readonly #ways: Float64Array;
    readonly #lookup = new Lookup();
    /** What is known of the place that is looked at now. */
    readonly #place = new Float64Array(11);

    constructor({ shape, normals, coat, camera, places, samples, hasEdges }: Scene) {
        this.#triangles = shape.triangles;
        this.#numbers = shape.numbers;
        this.#normals = normals;
        this.#places = places;
        this.#coat = coat;
        this.#camera = camera;
        this.#samples = samples;
        this.#hasEdges = hasEdges;
        const { right, up, near } = camera;
        const size = Math.hypot(right[0], right[1], right[2]);
        this.#ways = Float64Array.from(
            [right, up, near].flatMap((way) => way.slice(0, 3)),
            (length) => length / size,
        );
    }

    shade(number: number, x: number, y: number): void {
        const { surfaces, surfaceOf, colors, uvs, back } = this.#coat;
        const color = this.color;
        const own = this.#numbers ? this.#numbers[number] : number;
        this.#weigh(number * 3, x, y);
        if (this.#hasEdges) this.#findEdge(number * 3);
        this.#locate(number * 3, x, y);
        this.#face(own * 3);
        const surface = back && this.#place[SIZE] < 0 ? back : surfaces[surfaceOf ? surfaceOf[own] : 0];
        color[0] = surface.red;
        color[1] = surface.green;
        color[2] = surface.blue;
        color[3] = surface.solid;
        if (colors && isColored(colors, own * 3)) this.#mix(colors, own * 3);
        if (uvs && surface.texels) this.#cover(surface.texels, uvs, own * 6);
        if (!surface.isLit) this.#light(surface);
        if (!this.#hasEdges) return;
        for (let part = 0; part < 3; part += 1) color[part] *= 1 - this.#place[EDGE];
    }

    /** Whether there is something of a triangle at a place, for one whose picture has holes. */
    isThere(number: number, x: number, y: number): boolean {
        const { surfaces, surfaceOf, uvs } = this.#coat;
        const own = this.#numbers ? this.#numbers[number] : number;
        const { texels, cut } = surfaces[surfaceOf ? surfaceOf[own] : 0];
        if (!texels || !uvs) return true;
        this.#weigh(number * 3, x, y);
        this.#locate(number * 3, x, y);
        this.color[3] = 1;
        this.#cover(texels, uvs, own * 6);
        return this.color[3] >= cut;
    }

    /** Finds how much the corners from `corner` on count at a sample, as far as the picture alone says that. */
    #weigh(corner: number, column: number, row: number): void {
        const triangles = this.#triangles;
        const places = this.#places;
        const place = this.#place;
        const a = triangles[corner] * 3;
        const b = triangles[corner + 1] * 3;
        const c = triangles[corner + 2] * 3;
        const x = column + 0.5 - places[a];
        const y = row + 0.5 - places[a + 1];
        const bx = places[b] - places[a];
        const by = places[b + 1] - places[a + 1];
        const cx = places[c] - places[a];
        const cy = places[c + 1] - places[a + 1];
        const size = bx * cy - cx * by;
        const second = Math.min(Math.max((x * cy - cx * y) / size, 0), 1);
        const third = Math.min(Math.max((bx * y - x * by) / size, 0), 1 - second);
        place[FIRST] = 1 - second - third;
        place[SECOND] = second;
        place[THIRD] = third;
        // Down is more in a picture, so what goes around to the left there has less than nothing before this.
        place[SIZE] = -size;
    }

    /** Finds where the place is in the model. The nearer a corner is, the less of what is around it is on a pixel. */
    #locate(corner: number, column: number, row: number): void {
        const { middle, focus, distance } = this.#camera;
        const triangles = this.#triangles;
        const places = this.#places;
        const place = this.#place;
        const nearA = place[FIRST] * places[triangles[corner] * 3 + 2];
        const nearB = place[SECOND] * places[triangles[corner + 1] * 3 + 2];
        const nearC = place[THIRD] * places[triangles[corner + 2] * 3 + 2];
        const near = nearA + nearB + nearC;
        place[FIRST] = nearA / near;
        place[SECOND] = nearB / near;
        place[THIRD] = nearC / near;
        place[X] = (column + 0.5 - middle[0]) / (focus * near);
        place[Y] = (middle[1] - row - 0.5) / (focus * near);
        place[Z] = distance - 1 / near;
    }

    /** Finds how near the next edge is, by how much the corner across from it counts, and by how long the edges are. */
    #findEdge(corner: number): void {
        const triangles = this.#triangles;
        const places = this.#places;
        const place = this.#place;
        const a = triangles[corner] * 3;
        const b = triangles[corner + 1] * 3;
        const c = triangles[corner + 2] * 3;
        const acrossA = hypot(places[c] - places[b], places[c + 1] - places[b + 1]);
        const acrossB = hypot(places[a] - places[c], places[a + 1] - places[c + 1]);
        const acrossC = hypot(places[b] - places[a], places[b + 1] - places[a + 1]);
        const size = Math.abs(place[SIZE]) / this.#samples;
        const [toA, toB, toC] = [
            (place[FIRST] * size) / acrossA,
            (place[SECOND] * size) / acrossB,
            (place[THIRD] * size) / acrossC,
        ];
        const shown = (size / Math.max(acrossA, acrossB, acrossC) - EDGE_FROM) / (EDGE_FROM * 2);
        const dark = Math.min(Math.max(shown, 0), 1) * Math.min(Math.max(EDGE_WIDE - Math.min(toA, toB, toC), 0), 1);
        place[EDGE] = EDGE_DARK * dark;
    }

    /** Finds which way the surface faces, by the packed normals from `at` on. What is seen always faces the viewer. */
    #face(at: number): void {
        const normals = this.#normals;
        const ways = this.#ways;
        const place = this.#place;
        let [x, y, z] = [0, 0, 0];
        for (let corner = 0; corner < 3; corner += 1) {
            const normal = normals[at + corner];
            const share = place[FIRST + corner];
            x += share * ((normal & 1023) - 512);
            y += share * (((normal >>> 10) & 1023) - 512);
            z += share * (((normal >>> 20) & 1023) - 512);
        }
        const near = x * ways[6] + y * ways[7] + z * ways[8];
        const scale = (near < 0 ? -1 : 1) / (Math.sqrt(x * x + y * y + z * z) || 1);
        place[RIGHT] = (x * ways[0] + y * ways[1] + z * ways[2]) * scale;
        place[UP] = (x * ways[3] + y * ways[4] + z * ways[5]) * scale;
        place[NEAR] = near * scale;
    }

    /** Takes the packed colors of the corners, from `at` on, in place of the material's. One without any keeps that. */
    #mix(colors: Numbers, at: number): void {
        const place = this.#place;
        const color = this.color;
        const [a, b, c] = [colors[at], colors[at + 1], colors[at + 2]];
        for (let part = 0; part < 4; part += 1) {
            const from = part * 8;
            const steps = part < 3 ? BRIGHT : SOLID;
            const own = color[part];
            color[part] =
                place[FIRST] * (a === 0 ? own : steps[(a >> from) & 255]) +
                place[SECOND] * (b === 0 ? own : steps[(b >> from) & 255]) +
                place[THIRD] * (c === 0 ? own : steps[(c >> from) & 255]);
        }
    }

    /** Lays the picture on the color, where the corners say in `uvs` from `at` on. */
    #cover(texels: Texels, uvs: Floats, at: number): void {
        const { width, height } = texels.sizes[0];
        const place = this.#place;
        const color = this.color;
        const lookup = this.#lookup;
        const bx = uvs[at + 2] - uvs[at];
        const by = uvs[at + 3] - uvs[at + 1];
        const cx = uvs[at + 4] - uvs[at];
        const cy = uvs[at + 5] - uvs[at + 1];
        const covered = Math.sqrt(Math.abs((bx * cy - cx * by) / place[SIZE]) * width * height);
        lookup.at[0] = uvs[at] + place[SECOND] * bx + place[THIRD] * cx;
        lookup.at[1] = uvs[at + 1] + place[SECOND] * by + place[THIRD] * cy;
        lookup.at[2] = covered * this.#samples;
        lookup.find(texels);
        for (let part = 0; part < 4; part += 1) color[part] *= lookup.color[part];
    }

    #light({ metal, shine, power }: Surface): void {
        const { sky, distance } = this.#camera;
        const place = this.#place;
        const color = this.color;
        const x = place[RIGHT];
        const y = place[UP];
        const z = place[NEAR];
        // From here to the lamp, to the viewer, and halfway between them: what faces there shines.
        const lampX = KEY[0] * FAR - place[X];
        const lampY = KEY[1] * FAR - place[Y];
        const lampZ = KEY[2] * FAR - place[Z];
        const lamp = 1 / hypot(lampX, lampY, lampZ);
        const eyeZ = distance - place[Z];
        const eye = 1 / hypot(place[X], place[Y], eyeZ);
        const halfX = lampX * lamp - place[X] * eye;
        const halfY = lampY * lamp - place[Y] * eye;
        const halfZ = lampZ * lamp + eyeZ * eye;
        const half = (x * halfX + y * halfY + z * halfZ) / hypot(halfX, halfY, halfZ);
        const highlight = half > 0.4 ? shine * half ** power : 0;
        const key = fallen((x * lampX + y * lampY + z * lampZ) * lamp) * lamp * FAR;
        const fill = Math.max(0, x * FILL[0] + y * FILL[1] + z * FILL[2]);
        const above = 0.5 + 0.5 * (y * sky[1] + z * sky[2]);
        const soft = 0.1 + 0.74 * key + 0.1 * fill + 0.16 * above;
        // What faces to the side is darker if it is bright, and brighter if it is dark: so it stands out on any ground.
        const side = 1 - Math.max(0, z * eyeZ - x * place[X] - y * place[Y]) * eye;
        const rim = side * side * side;
        // Metal has no color of its own. It shows what is around it: the sky, and the ground.
        const mirrored = 0.5 + 0.5 * (2 * z * y * sky[1] + (2 * z * z - 1) * sky[2]);
        const ofMetal = 0.12 + 0.6 * mirrored * mirrored + 0.25 * key + highlight;
        const own = (metal * ofMetal + (1 - metal) * soft) * (1 - RIM_DARK * rim);
        const white = (1 - metal) * highlight + RIM_BRIGHT * rim;
        for (let part = 0; part < 3; part += 1) color[part] = color[part] * own + white;
    }
}

/** The length of a way. `Math.hypot` takes much longer. */
const hypot = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);
