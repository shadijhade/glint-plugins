// PLY: points with colors and more, and faces between them. Scanners write it, often without any faces.

import type { Item } from "glint";
import { Builder } from "../model/builder.ts";
import { Cloud } from "../model/cloud.ts";
import { colorOf } from "../model/colors.ts";
import { PLAIN, WHITE, type Corners, type Material, type Model, type Numbers } from "../model/model.ts";
import { packedNormal } from "../model/normals.ts";
import { NOWHERE } from "../model/points.ts";
import { cutPolygon } from "../model/polygon.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import { notesOn, pictureBeside } from "./beside.ts";
import { programIn } from "./made-with.ts";
import { headOf, type Element, type Head } from "./ply-head.ts";
import { Rows, type Row } from "./ply-rows.ts";

export async function readPly(item: Item, pause: Pause): Promise<Model> {
    const head = await headOf(item);
    const rows = new Rows(item, head, pause);
    const points = head.elements.find(({ name }) => name === "vertex");
    if (!points) throw new Error(say("There is no 3D model in it"));
    const hasFaces = head.elements.some(({ name, count }) => count > 0 && (name === "face" || name === "tristrips"));
    const madeWith = programIn(head.comments);
    if (!hasFaces) return readCloud(head, points, rows, madeWith);
    const missing = new Set<string>();
    const mesh = new Mesh(points, await materialsOf(item, head, missing));
    let isWhole = true;
    for (const element of head.elements) isWhole = isWhole && (await rows.each(element, mesh.taker(element)));
    const notes = isWhole ? [] : [say("The file ends too early, so something is missing")];
    return mesh.builder.finish({ madeWith, notes: [...notesOn(missing), ...notes] });
}

async function readCloud({ elements }: Head, points: Element, rows: Rows, madeWith?: string): Promise<Model> {
    const cloud = new Cloud(points.count);
    const [x, y, z] = columnsOf(points, ["x", "y", "z"]);
    const [normalX, normalY, normalZ] = columnsOf(points, ["nx", "ny", "nz"]);
    const color = colorsIn(points);
    const take = ({ values }: Row) => {
        const normal = normalZ < 0 ? 0 : packedNormal(values[normalX], values[normalY], values[normalZ]);
        cloud.add(values[x], values[y], values[z], color?.(values) ?? 0, normal);
    };
    for (const element of elements) {
        if (!(await rows.each(element, element === points ? take : () => {}))) break;
        if (element === points) break;
    }
    return cloud.finish({ madeWith });
}

/** The model that points and faces make. */
class Mesh {
    readonly builder = new Builder();
    /** The number that each point of the file has in the model, and what it has beside its place. */
    readonly #points: Numbers;
    readonly #corners: Corners;
    readonly #materials: readonly Material[];
    #count = 0;

    constructor(points: Element, materials: readonly Material[]) {
        this.#points = new Uint32Array(points.count).fill(NOWHERE);
        this.#materials = materials;
        const hasUvs = materials.some(({ picture }) => picture) && uvsIn(points)[1] >= 0;
        this.#corners = {
            colors: colorsIn(points) && new Uint32Array(points.count),
            uvs: hasUvs ? new Float32Array(points.count * 2) : undefined,
        };
        this.builder.use(materials[0]);
    }

    /** What is done with each row of an `element`. */
    taker(element: Element): (row: Row) => void {
        if (element.name === "vertex") return this.#takerOfPoints(element);
        if (element.name === "face") return this.#takerOfFaces(element);
        return element.name === "tristrips" ? ({ lists }) => this.#addStrips(lists[0] ?? []) : () => {};
    }

    #takerOfPoints(element: Element): (row: Row) => void {
        const [x, y, z] = columnsOf(element, ["x", "y", "z"]);
        const [across, up] = uvsIn(element);
        const colorOf = colorsIn(element);
        const { colors, uvs } = this.#corners;
        return ({ values }) => {
            const at = this.#count;
            this.#points[at] = this.builder.point(values[x], values[y], values[z]);
            if (colors && colorOf) colors[at] = colorOf(values);
            uvs?.set([values[across], 1 - values[up]], at * 2);
            this.#count += 1;
        };
    }

    #takerOfFaces(element: Element): (row: Row) => void {
        const [corners, otherCorners] = columnsOf(element, ["vertex_indices", "vertex_index"]);
        const [uvs, picture] = columnsOf(element, ["texcoord", "texnumber"]);
        const colorOf = colorsIn(element);
        // The points of a scan have the colors of its picture too, and both together would be too dark.
        const onPicture = (uvs >= 0 || this.#corners.uvs) && { uvs: this.#corners.uvs };
        return ({ values, lists }) => {
            const ring = lists[corners] ?? lists[otherCorners] ?? [];
            const material = this.#materials[values[picture]] ?? this.#materials[0];
            this.builder.use(material);
            if (material.picture && onPicture) this.#addPolygon(ring, onPicture, lists[uvs]);
            else this.#addPolygon(ring, this.#corners, undefined, colorOf?.(values));
        };
    }

    /** Its corners have what the points in `dress` have. It can say itself where they lie on a picture, or a color. */
    #addPolygon(corners: readonly number[], dress: Corners, uvs?: readonly number[], color?: number): void {
        const { builder } = this;
        const ring = corners.map((corner) => this.#points[corner] ?? NOWHERE);
        if (ring.length < 3 || ring.includes(NOWHERE)) {
            builder.broken += 1;
            return;
        }
        const cut = cutPolygon(ring, builder.points.places);
        for (let at = 0; at < cut.length; at += 3) {
            const three = [cut[at], cut[at + 1], cut[at + 2]] as const;
            builder.add(ring[three[0]], ring[three[1]], ring[three[2]]);
            builder.dress(dress, corners[three[0]], corners[three[1]], corners[three[2]]);
            if (color !== undefined) builder.color(color, color, color);
            if (!uvs || uvs.length < corners.length * 2) continue;
            for (const [corner, from] of three.entries()) builder.uv(corner, uvs[from * 2], 1 - uvs[from * 2 + 1]);
        }
    }

    /** Triangles that each have two points of the one before. A -1 ends a strip, and every other goes backwards. */
    #addStrips(strips: readonly number[]): void {
        for (let at = 0, begin = 0; at < strips.length; at += 1) {
            if (strips[at] < 0) begin = at + 1;
            if (at < begin + 2) continue;
            const isBackwards = (at - begin) % 2 === 1;
            const [a, b, c] = [
                strips[isBackwards ? at - 1 : at - 2],
                strips[isBackwards ? at - 2 : at - 1],
                strips[at],
            ];
            const isAdded = this.builder.add(this.#points[a], this.#points[b], this.#points[c]);
            if (isAdded) this.builder.dress(this.#corners, a, b, c);
        }
    }
}

/** Where the properties with these names stand in a row, or -1. */
const columnsOf = ({ properties }: Element, names: readonly string[]): number[] =>
    names.map((name) => properties.findIndex((property) => property.name === name));

/** Where a row says where it is on the picture. Each program has names of its own for that. */
function uvsIn(element: Element): number[] {
    const names = [
        ["s", "t"],
        ["u", "v"],
        ["texture_u", "texture_v"],
    ];
    return names.map((pair) => columnsOf(element, pair)).find((pair) => !pair.includes(-1)) ?? [-1, -1];
}

/** Makes the color of a row, if it has one. */
function colorsIn(element: Element): ((values: Float64Array) => number) | undefined {
    const columns = columnsOf(element, ["red", "green", "blue", "alpha"]);
    const [red, green, blue, solid] = columns;
    if (Math.min(red, green, blue) >= 0) {
        // Some files have bytes for the colors, and a number from 0 to 1 for how solid they are.
        const fulls = columns.map((column) => element.properties[column]?.kind.full ?? 1);
        return (values) =>
            colorOf(
                values[red] / fulls[0],
                values[green] / fulls[1],
                values[blue] / fulls[2],
                solid < 0 ? 1 : values[solid] / fulls[3],
            );
    }
    // The points of a Gaussian splat have the mean color of what is seen of them from all sides.
    const splat = columnsOf(element, ["f_dc_0", "f_dc_1", "f_dc_2", "opacity"]);
    if (splat.includes(-1)) return undefined;
    const shown = (part: number) => 0.5 + 0.2820948 * part;
    return (values) => {
        const [red, green, blue, opacity] = splat.map((column) => values[column]);
        return colorOf(shown(red), shown(green), shown(blue), 1 / (1 + Math.exp(-opacity)));
    };
}

/** The materials of the faces: one for each picture that a comment names, or one for the colors of the points. */
async function materialsOf(item: Item, { comments, elements }: Head, missing: Set<string>): Promise<Material[]> {
    const plain = elements.some(colorsIn) ? WHITE : PLAIN;
    const materials: Material[] = [];
    for (const comment of comments) {
        const named = /^TextureFile\s+(.*\S)/i.exec(comment)?.[1];
        const picture = named && (await pictureBeside(item, named, ["again", "again"], missing));
        if (named) materials.push(picture ? { ...WHITE, picture } : plain);
    }
    return materials.length > 0 ? materials : [plain];
}
