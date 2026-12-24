// glTF, as a text with its data beside it or as a GLB with all in one: a tree of nodes, some of which have a mesh.

import type { Item } from "glint";
import { Builder } from "../model/builder.ts";
import { AS_IT_IS, both, facing, isMirrored, mixed, moved, type Matrix } from "../model/matrix.ts";
import type { Floats, Model, Numbers } from "../model/model.ts";
import { packedNormal } from "../model/normals.ts";
import { EVERY, within, type Pause } from "../pause.ts";
import { say } from "../words.ts";
import { hasOnlyPoints, readPoints } from "./gltf-cloud.ts";
import {
    aboutOf,
    entryAt,
    openGltf,
    weightsOf,
    type Attributes,
    type Entries,
    type GltfFile,
    type Node,
    type Primitive,
} from "./gltf-file.ts";
import { colorsOn, GltfLooks, type Look } from "./gltf-looks.ts";
import { fromColumns, matrixBy, placesIn } from "./gltf-nodes.ts";

/** What packs the shapes themselves, so that they can't be read without it. */
const PACKED = new Map([
    ["KHR_draco_mesh_compression", "Draco"],
    ["EXT_meshopt_compression", "Meshopt"],
    ["KHR_meshopt_compression", "Meshopt"],
]);

/** How triangles are made of points: each three, each with the last two of the one before, or all with the first. */
export const [TRIANGLES, STRIP, FAN] = [4, 5, 6];

export async function readGltf(item: Item, pause: Pause): Promise<Model> {
    const file = await openGltf(item);
    const packed = file.json.extensionsRequired?.map((name) => PACKED.get(name)).find(Boolean);
    if (packed) throw new Error(say("It is packed with {packed}, which can't be read here", { packed }));
    return hasOnlyPoints(file.json) ? readPoints(file, pause) : new SceneReader(file).read(pause);
}

/** Where each point of a mesh is, for one that is all in one place and for one that hangs on bones. */
type MatrixOf = (point: number) => Matrix;

/** The points that primitives have, by the numbers that these know them by. */
interface PrimitivePoints {
    /** Their numbers in the model. */
    readonly numbers: Numbers;
    readonly normals?: Numbers;
    readonly colors?: Entries;
    /** Whether they are seen in a mirror, so that all triangles go around the other way. */
    readonly isTurned: boolean;
}

class SceneReader {
    readonly #file: GltfFile;
    readonly #looks: GltfLooks;
    readonly #builder = new Builder();
    readonly #places: ReadonlyMap<number, Matrix>;
    #hasOthers = false;

    constructor(file: GltfFile) {
        this.#file = file;
        this.#looks = new GltfLooks(file);
        this.#places = placesIn(file.json);
    }

    async read(pause: Pause): Promise<Model> {
        const { json } = this.#file;
        let done = 0;
        for (const [number, matrix] of this.#places) {
            const step = within(pause, done / this.#places.size, (done + 1) / this.#places.size);
            const node = entryAt(json.nodes, number);
            const places = await this.#placesOf(node, matrix);
            for (const [at, place] of places.entries()) {
                await this.#addNode(node, place, within(step, at / places.length, (at + 1) / places.length));
            }
            done += 1;
        }
        const others = say("The points and lines in it aren't shown");
        const notes = [...this.#looks.notes(), ...(this.#hasOthers ? [others] : [])];
        return this.#builder.finish({ ...aboutOf(json), notes });
    }

    /** Where the mesh of a node is that stands at `matrix`: there, or in many places from there. */
    async #placesOf({ extensions }: Node, matrix: Matrix): Promise<Matrix[]> {
        const { attributes } = extensions?.EXT_mesh_gpu_instancing ?? {};
        if (!attributes) return [matrix];
        const [moves, turns, scales] = [
            await this.#entriesOf(attributes, "TRANSLATION"),
            await this.#entriesOf(attributes, "ROTATION"),
            await this.#entriesOf(attributes, "SCALE"),
        ];
        const { values, size } = moves ?? turns ?? scales ?? { values: [], size: 1 };
        const own = (all: Entries | undefined, at: number) => all?.values.subarray(at * all.size, (at + 1) * all.size);
        return Array.from({ length: values.length / size }, (_, at) =>
            both(matrixBy(own(moves, at), own(turns, at), own(scales, at)), matrix),
        );
    }

    async #addNode(node: Node, matrix: Matrix, pause: Pause): Promise<void> {
        const { mesh, name } = node;
        if (mesh === undefined) return;
        const { name: nameOfMesh = "", primitives = [] } = entryAt(this.#file.json.meshes, mesh);
        this.#builder.beginPart(name ?? nameOfMesh);
        this.#builder.points.beginPart();
        /** Often all primitives of a mesh share their points, and each has a material of its own. */
        const known = new Map<string, Promise<PrimitivePoints>>();
        for (const [number, primitive] of primitives.entries()) {
            const { attributes = {}, mode = TRIANGLES } = primitive;
            if (mode < TRIANGLES) this.#hasOthers = true;
            if (mode < TRIANGLES || attributes.POSITION === undefined) continue;
            const step = within(pause, number / primitives.length, (number + 1) / primitives.length);
            const key = JSON.stringify([attributes, primitive.targets]);
            const points = known.get(key) ?? this.#pointsOf(primitive, node, matrix, within(step, 0, 0.5));
            known.set(key, points);
            await this.#addPrimitive(primitive, await points, within(step, 0.5, 1));
        }
    }

    async #pointsOf(
        { attributes = {}, targets = [] }: Primitive,
        node: Node,
        matrix: Matrix,
        pause: Pause,
    ): Promise<PrimitivePoints> {
        const bones = node.skin === undefined ? undefined : await this.#bonesOf(node.skin, attributes);
        const matrixOf = bones ?? (() => matrix);
        const { values, size } = await this.#file.entries(attributes.POSITION);
        const normals = await this.#entriesOf(attributes, "NORMAL");
        for (const [at, weight] of weightsOf(this.#file.json, node).entries()) {
            const target = weight === 0 ? {} : (targets[at] ?? {});
            addTo(values, await this.#entriesOf(target, "POSITION"), weight);
            if (normals) addTo(normals.values, await this.#entriesOf(target, "NORMAL"), weight);
        }
        const numbers = new Uint32Array(values.length / size);
        for (let point = 0; point < numbers.length; point += 1) {
            if (point % EVERY === 0) await pause(point, numbers.length);
            numbers[point] = this.#builder.point(...moved(values, point * size, matrixOf(point)));
        }
        const colors = await this.#entriesOf(attributes, "COLOR_0");
        return { numbers, normals: normals && normalsBy(matrixOf, normals), colors, isTurned: isMirrored(matrixOf(0)) };
    }

    async #entriesOf(attributes: Attributes, name: string): Promise<Entries | undefined> {
        return attributes[name] === undefined ? undefined : this.#file.entries(attributes[name]);
    }

    /** Where each point is by the bones that it hangs on: in the mean of up to four places. */
    async #bonesOf(number: number, attributes: Attributes): Promise<MatrixOf | undefined> {
        const { joints, inverseBindMatrices } = entryAt(this.#file.json.skins, number);
        const bones = (await this.#entriesOf(attributes, "JOINTS_0"))?.values;
        const weights = (await this.#entriesOf(attributes, "WEIGHTS_0"))?.values;
        if (!bones || !weights) return undefined;
        const back = inverseBindMatrices === undefined ? undefined : await this.#file.entries(inverseBindMatrices);
        const matrices = joints.map((joint, at) => {
            const place = this.#places.get(joint) ?? AS_IT_IS;
            return back ? both(fromColumns(back.values.subarray(at * 16, at * 16 + 16)), place) : place;
        });
        return (point) =>
            mixed([0, 1, 2, 3].map((at) => [matrices[bones[point * 4 + at]] ?? AS_IT_IS, weights[point * 4 + at]]));
    }

    async #addPrimitive(primitive: Primitive, points: PrimitivePoints, pause: Pause): Promise<void> {
        const { numbers, normals, colors, isTurned } = points;
        const { attributes = {}, indices, material, mode = TRIANGLES } = primitive;
        const look = await this.#looks.of(material);
        const uvs = look.material.picture && (await this.#entriesOf(attributes, look.places));
        const corners = { colors: colors && colorsOn(look.material, colors), normals, uvs: uvs && uvsBy(look, uvs) };
        const order = indices === undefined ? undefined : (await this.#file.entries(indices)).values;
        const count = order?.length ?? numbers.length;
        const builder = this.#builder;
        builder.use(look.material);
        for (let at = 0; at + 2 < count; at += mode === TRIANGLES ? 3 : 1) {
            if (at % EVERY === 0) await pause(at, count);
            const first = mode === FAN ? 0 : at;
            // Every other triangle of a strip goes around the other way.
            const isSwapped = isTurned !== (mode === STRIP && at % 2 === 1);
            const second = isSwapped ? at + 2 : at + 1;
            const third = isSwapped ? at + 1 : at + 2;
            const [a, b, c] = order ? [order[first], order[second], order[third]] : [first, second, third];
            if (builder.add(numbers[a], numbers[b], numbers[c])) builder.dress(corners, a, b, c);
        }
    }
}

/** Adds so much of what a target has for each point to the `values` of these. */
function addTo(values: Floats | Numbers, target: Entries | undefined, weight: number): void {
    for (const [at, more] of target?.values.entries() ?? []) values[at] += more * weight;
}

/** Which way the surface faces at the points, once they are where they belong. */
function normalsBy(matrixOf: MatrixOf, { values, size }: Entries): Numbers {
    let matrix = matrixOf(0);
    let way = facing(matrix);
    return Uint32Array.from({ length: values.length / size }, (_, point) => {
        const own = matrixOf(point);
        if (own !== matrix) [matrix, way] = [own, facing(own)];
        return packedNormal(...moved(values, point * size, way));
    });
}

/** Where points are on the picture of a `look`. */
function uvsBy({ move }: Look, { values }: Entries): Floats {
    const uvs = new Float32Array(values);
    if (!move) return uvs;
    for (let at = 0; at < uvs.length; at += 2) uvs.set(move(uvs[at], uvs[at + 1]), at);
    return uvs;
}
