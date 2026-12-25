// How the triangles of a 3MF look: each names a group, and what its corners have of that. It is a material, a color or
// a place on a picture.

import { colorOfMaterial, isColored } from "../model/colors.ts";
import { bitsOf, columnsOf, joinRows } from "../model/joined.ts";
import type { Beyond, Floats, Model, Numbers, Texture } from "../model/model.ts";
import { colorsOfCorners, isPlain } from "./colors.ts";
import type { Picture } from "./pictures.ts";
import { inXml, numbersUpTo } from "./text.ts";

const BEYOND: Record<Beyond, string> = { again: "wrap", mirrored: "mirror", edge: "clamp" };

/** The numbers of the groups. Each picture has two from the last one on: its own, and that of the places on it. */
const [MATERIALS, COLORS, PICTURES] = [1, 2, 3];

export interface Looks {
    /** The groups, as lines of XML. */
    readonly groups: Iterable<string>;
    /** The first number that nothing has. */
    readonly next: number;
    /** What stands in an object about all triangles in it that say nothing else: they look as the one named `first`. */
    readonly ofObject: (first: number) => string;
    readonly ofTriangle: (number: number, first: number) => string;
}

/** The places on pictures: for each picture the corners that have them, and for each corner the number of its own. */
interface Places {
    readonly on: readonly (readonly number[])[];
    readonly numbers: Numbers;
}

/** Where a picture is in the package. */
export const pathOf = (number: number, { type }: Picture): string => `3D/Textures/${number + 1}.${type}`;

export function looksOf(model: Model, pictures: Map<Texture, Picture>): Looks {
    if (isPlain(model)) return { groups: [], next: 1, ofObject: () => "", ofTriangle: () => "" };
    const { materials, triangles, corners } = model;
    const materialOf = (number: number) => (model.materialOf ? model.materialOf[number] : 0);
    const textures = [...pictures.keys()];
    const pictureOf = materials.map(({ picture }) => textures.findIndex((texture) => texture === picture));
    const colors = corners.colors && colorsOfCorners(model);
    const joined = colors && joinRows(columnsOf(colors), triangles.length);
    const places = corners.uvs && placesOn(corners.uvs, (number) => pictureOf[materialOf(number)], textures.length);
    const groups = function* () {
        yield* materialLines(model);
        if (joined) yield* colorLines(Array.from(joined.firsts, (corner) => colors[corner]));
        if (places) yield* pictureLines(pictures, places, corners.uvs);
    };
    return {
        groups: groups(),
        next: PICTURES + textures.length * 2,
        ofObject: (first) => ` pid="${MATERIALS}" pindex="${materialOf(first)}"`,
        ofTriangle(number, first) {
            const material = materialOf(number);
            if (places && pictureOf[material] >= 0) {
                return numbersOf(PICTURES + 1 + pictureOf[material] * 2, places.numbers, number);
            }
            if (joined && corners.colors && isColored(corners.colors, number * 3)) {
                return numbersOf(COLORS, joined.numbers, number);
            }
            return material === materialOf(first) ? "" : ` pid="${MATERIALS}" p1="${material}"`;
        },
    };
}

/** What a triangle says of itself: a group, and the numbers of what its corners have there. */
function numbersOf(group: number, numbers: Numbers, triangle: number): string {
    const [first, second, third] = numbers.subarray(triangle * 3, triangle * 3 + 3);
    return ` pid="${group}" p1="${first}" p2="${second}" p3="${third}"`;
}

function placesOn(uvs: Floats, pictureOf: (triangle: number) => number, count: number): Places {
    const pictures = Uint32Array.from({ length: uvs.length / 2 }, (_, corner) => pictureOf(Math.trunc(corner / 3)) + 1);
    const joined = joinRows([...columnsOf(pictures), ...columnsOf(bitsOf(uvs), 2)], pictures.length);
    // Each group counts its own places. The first one is for the corners that have no picture, and isn't written.
    const on: number[][] = Array.from({ length: count + 1 }, () => []);
    const own = Uint32Array.from(joined.firsts, (corner) => on[pictures[corner]].push(corner) - 1);
    return { on: on.slice(1), numbers: joined.numbers.map((number) => own[number]) };
}

const hexOf = (color: number): string =>
    `#${[0, 8, 16, 24].map((from) => ((color >>> from) & 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

function* materialLines({ materials }: Model): Generator<string> {
    yield `<basematerials id="${MATERIALS}">\n`;
    for (const [number, material] of materials.entries()) {
        const name = inXml(material.name) || String(number + 1);
        yield `<base name="${name}" displaycolor="${hexOf(colorOfMaterial(material))}"/>\n`;
    }
    yield "</basematerials>\n";
}

function* colorLines(colors: readonly number[]): Generator<string> {
    yield `<m:colorgroup id="${COLORS}">\n`;
    for (const color of colors) yield `<m:color color="${hexOf(color)}"/>\n`;
    yield "</m:colorgroup>\n";
}

function* pictureLines(pictures: Map<Texture, Picture>, { on }: Places, uvs: Floats | undefined): Generator<string> {
    if (!uvs) return;
    const write = numbersUpTo(1);
    for (const [number, [{ beyond }, picture]] of [...pictures].entries()) {
        const id = PICTURES + number * 2;
        const type = picture.type === "png" ? "image/png" : "image/jpeg";
        const styles = `tilestyleu="${BEYOND[beyond[0]]}" tilestylev="${BEYOND[beyond[1]]}"`;
        yield `<m:texture2d id="${id}" path="/${pathOf(number, picture)}" contenttype="${type}" ${styles}/>\n`;
        yield `<m:texture2dgroup id="${id + 1}" texid="${id}">\n`;
        // Here a picture begins at its lower edge.
        for (const corner of on[number]) {
            yield `<m:tex2coord u="${write(uvs[corner * 2])}" v="${write(1 - uvs[corner * 2 + 1])}"/>\n`;
        }
        yield "</m:texture2dgroup>\n";
    }
}
