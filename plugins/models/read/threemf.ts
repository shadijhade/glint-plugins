// 3MF: a ZIP with models in it, whose objects are made of others and stand on a plate.

import type { Item } from "glint";
import { MOST_OBJECTS, tooLarge } from "../memory.ts";
import { Builder } from "../model/builder.ts";
import { AS_IT_IS, both, isMirrored, moved, type Matrix } from "../model/matrix.ts";
import { PLAIN, WHITE, type Material, type Model } from "../model/model.ts";
import { NOWHERE } from "../model/points.ts";
import { EVERY, type Pause } from "../pause.ts";
import { say } from "../words.ts";
import { decoded } from "./text.ts";
import { colorFrom, type Group, type PackedPicture } from "./threemf-looks.ts";
import { readPart, type ModelObject, type ModelPart, type Use } from "./threemf-part.ts";
import { readSlicer, type Slicer, type SlicerPart } from "./threemf-slicers.ts";
import { tagsIn } from "./xml.ts";
import { entriesOf, keyOf, unpacked, unpackedParts, type Entry } from "./zip.ts";

export async function readThreeMf(item: Item, pause: Pause): Promise<Model> {
    const entries = await entriesOf(item);
    const reader = new PackageReader(item, entries, await readSlicer(item, entries), pause);
    return reader.read();
}

/** The picture that the program which wrote the 3MF `item` has put into it, if any. */
export async function pictureIn(item: Item): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const entries = await entriesOf(item);
    const picture = entries.get(keyOf((await pathOf("thumbnail", item, entries)) ?? ""));
    return picture && unpacked(item, picture);
}

/** The path of what the package names first as its "3dmodel", or as its "thumbnail". */
async function pathOf(kind: string, item: Item, entries: ReadonlyMap<string, Entry>): Promise<string | undefined> {
    const links = entries.get("_rels/.rels");
    if (!links) return undefined;
    for await (const tags of tagsIn(unpackedParts(item, links))) {
        while (tags.next()) if (tags.text("Type")?.endsWith(`/${kind}`)) return tags.text("Target");
    }
    return undefined;
}

/** Triangles of an object, and how they are to be added: all of them, or those from `from` on up to `to`. */
interface Piece {
    readonly object: ModelObject;
    readonly part: ModelPart;
    readonly matrix: Matrix;
    readonly name: string;
    readonly filament: number;
    readonly from: number;
    readonly to: number;
}

class PackageReader {
    readonly #item: Item;
    readonly #entries: ReadonlyMap<string, Entry>;
    readonly #slicer: Slicer;
    readonly #pause: Pause;
    readonly #parts = new Map<string, Promise<ModelPart>>();
    /** The materials with a picture on them, by its file and how it goes on beyond its edges. */
    readonly #covered = new Map<string, Material>();
    readonly #builder = new Builder();
    readonly #filaments: readonly Material[];
    /** The objects that the one which is added now is in. */
    readonly #above = new Set<ModelObject>();
    /** How many objects are added, each as often as it is used. With few lines, a file can ask for billions. */
    #uses = 0;
    #triangles = 0;

    constructor(item: Item, entries: ReadonlyMap<string, Entry>, slicer: Slicer, pause: Pause) {
        this.#item = item;
        this.#entries = entries;
        this.#slicer = slicer;
        this.#pause = pause;
        this.#filaments = slicer.filaments.map((text, number) => {
            const [red, green, blue] = colorFrom(text);
            return { ...PLAIN, name: say("Filament {n}", { n: number + 1 }), color: [red, green, blue] };
        });
    }

    async read(): Promise<Model> {
        const path = await pathOf("3dmodel", this.#item, this.#entries);
        const main = await this.#part(path ?? "3D/3dmodel.model");
        const plate = main.plate.length > 0 ? main.plate : unusedIn(main);
        for (const use of plate) await this.#add(use, main, AS_IT_IS, this.#slicer.objects.get(use.id) ?? []);
        return this.#builder.finish({
            unit: main.unit,
            up: "z",
            madeWith: main.about.get("Application"),
            title: main.about.get("Title"),
            author: main.about.get("Designer"),
        });
    }

    #part(path: string): Promise<ModelPart> {
        const key = keyOf(path);
        const part = this.#parts.get(key) ?? this.#readPart(key);
        this.#parts.set(key, part);
        return part;
    }

    async #readPart(key: string): Promise<ModelPart> {
        const entry = this.#entries.get(key);
        if (!entry) throw new Error(say("There is no 3D model in it"));
        const part = await readPart(this.#item, entry, this.#pause);
        const { groups, pictures } = part.looks;
        for (const { picture, materials } of groups.values()) {
            const packed = pictures.get(picture);
            const material = packed && (await this.#coveredWith(packed));
            if (material) materials.push(material);
        }
        return part;
    }

    /** The material with a picture on it, or nothing when that isn't there. Many groups can have the same one. */
    async #coveredWith({ path, beyond }: PackedPicture): Promise<Material | undefined> {
        const file = this.#entries.get(keyOf(path));
        const use = `${beyond} ${file?.at}`;
        const known = this.#covered.get(use);
        if (known || !file) return known;
        const bytes = await unpacked(this.#item, file);
        const material = { ...WHITE, picture: { name: decoded(file.name).replace(/^.*\//, ""), bytes, beyond } };
        this.#covered.set(use, material);
        return material;
    }

    /** Adds an object with all that is in it. `sliced` is what a slicer says of the parts that it has. */
    async #add(use: Use, from: ModelPart, around: Matrix, sliced: readonly SlicerPart[]): Promise<void> {
        const part = use.path ? await this.#part(use.path) : from;
        const object = part.objects.get(use.id);
        // One that is in itself would have no end.
        if (!object || this.#above.has(object)) return;
        this.#uses += 1;
        if (this.#uses > MOST_OBJECTS) throw tooLarge();
        const matrix = both(use.matrix, around);
        const isInner = this.#above.size > 0;
        const own = isInner ? sliced.find(({ id }) => id === use.id) : undefined;
        if (own?.isPrinted === false) return;
        const count = object.triangles.to - object.triangles.from;
        const ranges = isInner ? [] : sliced.filter(({ to }) => to <= count);
        const whole = { from: 0, to: count, name: own?.name || object.name, filament: own?.filament ?? 0 };
        for (const range of ranges.length > 0 ? ranges.filter(({ isPrinted }) => isPrinted) : [whole]) {
            await this.#addPiece({ object, part, matrix, ...range });
        }
        this.#above.add(object);
        for (const inner of object.parts) await this.#add(inner, part, matrix, sliced);
        this.#above.delete(object);
    }

    async #addPiece({ object, part, matrix, name, filament, from, to }: Piece): Promise<void> {
        const builder = this.#builder;
        builder.beginPart(name);
        builder.points.beginPart();
        const { points, triangles } = object;
        const numbers = new Uint32Array(points.to - points.from).fill(NOWHERE);
        const pointOf = (corner: number): number => {
            const point = part.triangles[corner];
            if (numbers[point] === NOWHERE) {
                numbers[point] = builder.point(...moved(part.points, (points.from + point) * 3, matrix));
            }
            return numbers[point] ?? NOWHERE;
        };
        // Two corners change their places where the matrix swaps left and right.
        const [second, third] = isMirrored(matrix) ? [2, 1] : [1, 2];
        const colored = this.#filaments[filament - 1] ?? PLAIN;
        for (let triangle = triangles.from + from; triangle < triangles.from + to; triangle += 1) {
            this.#triangles += 1;
            // All of it is read by now, and put together in a moment.
            if (this.#triangles % EVERY === 0) await this.#pause(1, 1);
            const [group, looks] = lookOf(part, triangle);
            const painted = this.#filaments[(part.filaments?.[triangle] ?? 0) - 1];
            const material =
                group && !group.colors.length ? group.materials[group.uvs.length ? 0 : looks[0]] : undefined;
            builder.use(painted ?? material ?? colored);
            const at = triangle * 3;
            const isAdded = builder.add(pointOf(at), pointOf(at + second), pointOf(at + third));
            if (isAdded && group && !painted) this.#dress(group, looks[0], looks[second], looks[third]);
        }
    }

    /** Gives the corners of the last triangle their colors or their places on the picture. */
    #dress({ colors, uvs }: Group, ...looks: readonly [number, number, number]): void {
        const builder = this.#builder;
        if (colors.length > 0) builder.color(colors[looks[0]] ?? 0, colors[looks[1]] ?? 0, colors[looks[2]] ?? 0);
        if (uvs.length === 0) return;
        for (const [corner, look] of looks.entries()) builder.uv(corner, uvs[look * 2], 1 - uvs[look * 2 + 1]);
    }
}

/** The group of looks that a triangle has, and which of them its corners have. */
function lookOf({ looks, looksOf }: ModelPart, triangle: number): [Group | undefined, readonly number[]] {
    const at = triangle * 4;
    const [number = 0, ...corners] = looksOf?.subarray(at, at + 4) ?? [];
    const group = looks.groups.get(number);
    if (!group?.upper) return [group, corners];
    const { upper } = group;
    return [looks.groups.get(upper.group), corners.map((corner) => upper.numbers[corner] ?? 0)];
}

/** The objects that no other one has in it, for a model that puts nothing on the plate. */
function unusedIn({ objects }: ModelPart): Use[] {
    const used = new Set(objects.values().flatMap(({ parts }) => parts.map(({ id }) => id)));
    return [...objects.keys()].filter((id) => !used.has(id)).map((id) => ({ id, matrix: AS_IT_IS }));
}
