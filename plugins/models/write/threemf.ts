// Writes 3MF: a ZIP with a model as XML in it, and the pictures on that.

import { join, leaderOf, leadersOf } from "../model/leaders.ts";
import { boxOf } from "../model/measure.ts";
import type { Model, Numbers, Texture } from "../model/model.ts";
import type { Pause } from "../pause.ts";
import { say } from "../words.ts";
import type { Picture } from "./pictures.ts";
import { inXml, joinedLines, mostOf, numbersUpTo } from "./text.ts";
import { looksOf, pathOf, type Looks } from "./threemf-looks.ts";
import { zipOf, type NewEntry } from "./zip.ts";

const CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const MATERIALS = "http://schemas.microsoft.com/3dmanufacturing/material/2015/02";
const KINDS = "http://schemas.microsoft.com/3dmanufacturing/2013/01";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

/** What the files in the package are, by what their names end in. */
const TYPES = `${HEAD}<Types xmlns="${PACKAGE}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
<Default Extension="png" ContentType="image/png"/>
<Default Extension="jpg" ContentType="image/jpeg"/>
</Types>
`;

/** Says which files of the package something needs. */
function relationsTo(kind: string, paths: readonly string[]): string {
    const lines = paths.map(
        (path, number) => `<Relationship Target="/${path}" Id="rel${number}" Type="${KINDS}/${kind}"/>\n`,
    );
    return `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">\n${lines.join("")}</Relationships>\n`;
}

/** The bytes of a 3MF with a `model` whose unit is the millimeter, and whose z goes up. */
export function threeMfOf(model: Model, pictures: Map<Texture, Picture>, pause: Pause): AsyncGenerator<Uint8Array> {
    const files = [...pictures.values()].map((picture, number) => ({
        name: pathOf(number, picture),
        parts: [picture.bytes],
    }));
    const text = (name: string, text: string): NewEntry => ({ name, parts: [new TextEncoder().encode(text)] });
    const lines = joinedLines(
        linesOf(model, looksOf(model, pictures)),
        (model.points.length + model.triangles.length) / 3,
        pause,
    );
    const entries = [
        text("[Content_Types].xml", TYPES),
        text("_rels/.rels", relationsTo("3dmodel", ["3D/3dmodel.model"])),
        { name: "3D/3dmodel.model", parts: encoded(lines) },
    ];
    if (files.length > 0) {
        const paths = files.map(({ name }) => name);
        entries.push(text("3D/_rels/3dmodel.model.rels", relationsTo("3dtexture", paths)), ...files);
    }
    return zipOf(entries);
}

async function* encoded(texts: AsyncIterable<string>): AsyncGenerator<Uint8Array<ArrayBuffer>> {
    for await (const text of texts) yield new TextEncoder().encode(text);
}

/** What all objects need while they are written. */
interface Writing {
    readonly model: Model;
    readonly looks: Looks;
    /** The number that each point has in the object that is written, and 1. 0 is none. */
    readonly numbers: Numbers;
    readonly textOf: (value: number) => string;
}

function* linesOf(model: Model, looks: Looks): Generator<string> {
    const { about, points } = model;
    const textOf = numbersUpTo(mostOf(points));
    const writing = { model, looks, numbers: new Uint32Array(points.length / 3), textOf };
    yield `${HEAD}<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}" xmlns:m="${MATERIALS}">\n`;
    yield '<metadata name="Application">Models for Glint</metadata>\n';
    if (about.title) yield `<metadata name="Title">${inXml(about.title)}</metadata>\n`;
    if (about.author) yield `<metadata name="Designer">${inXml(about.author)}</metadata>\n`;
    yield "<resources>\n";
    yield* looks.groups;
    const objects = objectsIn(model);
    for (const [number, object] of objects.entries()) yield* objectLines(writing, object, looks.next + number);
    const last = looks.next + objects.length - 1;
    if (objects.length > 1) {
        // Together they are one thing, so that nothing moves them against each other.
        yield `<object id="${last + 1}" type="model"${nameIn(about.title)}><components>\n`;
        for (let id = looks.next; id <= last; id += 1) yield `<component objectid="${id}"/>\n`;
        yield "</components></object>\n";
    }
    yield "</resources>\n";
    const built = objects.length > 1 ? last + 1 : last;
    // It is moved to stand on the plate, at its left front corner.
    const move = boxOf(model).low.map((place) => textOf(-place));
    yield `<build><item objectid="${built}" transform="1 0 0 0 1 0 0 0 1 ${move.join(" ")}"/></build>\n`;
    yield "</model>\n";
}

/** What becomes an object: a name, and the numbers of its triangles. */
interface NewObject {
    readonly name: string;
    readonly whole: number[];
}

/** An object has to be closed by itself. So parts of one surface, which share points, become one. */
function objectsIn({ points, triangles, parts }: Model): NewObject[] {
    /** For each point the number of the object that has it, and 1. */
    const owners = new Uint32Array(points.length / 3);
    const objects = parts.map(({ name }): NewObject => ({ name, whole: [] }));
    const leaders = leadersOf(parts.length);
    for (const [number, { from, to }] of parts.entries()) {
        for (const point of triangles.subarray(from * 3, to * 3)) {
            if (owners[point] === 0) owners[point] = number + 1;
            if (owners[point] !== number + 1) join(leaders, owners[point] - 1, number);
        }
    }
    for (const [number, { from, to }] of parts.entries()) {
        const { whole } = objects[leaderOf(leaders, number)];
        for (let triangle = from; triangle < to; triangle += 1) {
            const [a, b, c] = [triangles[triangle * 3], triangles[triangle * 3 + 1], triangles[triangle * 3 + 2]];
            // The format has no room for a triangle that has a point twice.
            if (a !== b && b !== c && a !== c) whole.push(triangle);
        }
    }
    const full = objects.filter(({ whole }) => whole.length > 0);
    if (full.length === 0) throw new Error(say("None of its triangles has an area, and 3MF has no room for those"));
    return full;
}

const nameIn = (name: string | undefined): string => (name ? ` name="${inXml(name)}"` : "");

function* objectLines(writing: Writing, { name, whole }: NewObject, id: number): Generator<string> {
    const { looks, numbers, textOf } = writing;
    const { points, triangles } = writing.model;
    const used: number[] = [];
    for (const number of whole) {
        for (const point of triangles.subarray(number * 3, number * 3 + 3)) {
            if (numbers[point] === 0) numbers[point] = used.push(point);
        }
    }
    yield `<object id="${id}" type="model"${nameIn(name)}${looks.ofObject(whole[0])}><mesh>\n<vertices>\n`;
    for (const point of used) {
        const [x, y, z] = [points[point * 3], points[point * 3 + 1], points[point * 3 + 2]];
        yield `<vertex x="${textOf(x)}" y="${textOf(y)}" z="${textOf(z)}"/>\n`;
    }
    yield "</vertices>\n<triangles>\n";
    for (const number of whole) {
        const [a, b, c] = triangles.subarray(number * 3, number * 3 + 3);
        const look = looks.ofTriangle(number, whole[0]);
        yield `<triangle v1="${numbers[a] - 1}" v2="${numbers[b] - 1}" v3="${numbers[c] - 1}"${look}/>\n`;
    }
    yield "</triangles>\n</mesh></object>\n";
    for (const point of used) numbers[point] = 0;
}
