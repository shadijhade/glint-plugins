// How a model is drawn: from where it is seen, in what light and colors, and what shows through it.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { View } from "../draw/camera.ts";
import { coatOf } from "../draw/coats.ts";
import { Drawing, type Wish } from "../draw/drawing.ts";
import type { Texels } from "../draw/textures.ts";
import { packedColor } from "../model/colors.ts";
import { WHITE, type Beyond, type Material, type Model, type Texture, type Vector } from "../model/model.ts";
import { box, modelOf, wallsAround, type Triangle } from "./making.ts";

const FRONT: View = { turn: 0, tilt: 0, zoom: 1, across: 0, up: 0 };

interface Few extends Partial<Omit<Wish, "view">> {
    readonly view?: Partial<View>;
    readonly texels?: Map<Texture, Texels>;
}

/** The picture of a model from its front, unless told otherwise. `at` gives a pixel by the parts of the sides. */
function drawn(model: Model, { view, texels = new Map(), ...wish }: Few = {}) {
    const [width, height, coat] = [100, 100, coatOf(model, texels)];
    const drawing = new Drawing(model);
    const { data } = drawing.draw({ view: { ...FRONT, ...view }, up: "z", width, height, coat, ...wish });
    const at = (across: number, down: number): number[] => {
        const from = (Math.trunc(down * height) * width + Math.trunc(across * width)) * 4;
        return [...data.subarray(from, from + 4)];
    };
    return { data, at };
}

const material = (color: Vector, more: Partial<Material> = {}): Material => ({ ...WHITE, color, ...more });

/** A model of these triangles, each two of which have a material of their own. */
const inPairs = (triangles: readonly Triangle[], materials: readonly Material[]): Model => ({
    ...modelOf(triangles),
    materials,
    materialOf: Uint32Array.from(triangles, (_, number) => number >> 1),
});

/** A square of 10 that faces the front, so far away from there. */
const square = (y: number): Triangle[] => box([10, 0, 10], [0, y, 0]).slice(4, 6);

/** Which of red, green and blue there is in a pixel, as letters. */
const huesOf = (pixel: readonly number[]): string =>
    ["r", "g", "b"].filter((_, part) => pixel[part] > Math.max(...pixel.slice(0, 3)) * 0.7).join("");

/** What stands on the sides of a cube, below, above, in front, behind, on the left and on the right. */
const SIDES = ["r", "g", "b", "rg", "gb", "rb"];

const CUBE = inPairs(
    box([10, 10, 10]),
    SIDES.map((hues) => material([hues.includes("r") ? 1 : 0, hues.includes("g") ? 1 : 0, hues.includes("b") ? 1 : 0])),
);

test("a model is seen from its front, its sides, from above and from below", () => {
    const [below, above, front, behind, left, right] = SIDES;
    const seen = (turn: number, tilt: number, up: "y" | "z") =>
        huesOf(drawn(CUBE, { view: { turn, tilt }, up }).at(0.5, 0.5));
    assert.deepEqual(
        [seen(0, 0, "z"), seen(180, 0, "z"), seen(0, 90, "z"), seen(0, -90, "z")],
        [front, behind, above, below],
    );
    assert.deepEqual([seen(90, 0, "z"), seen(-90, 0, "z")], [left, right]);
    // In a glTF, z comes to the viewer and y goes up.
    assert.deepEqual([seen(0, 0, "y"), seen(0, 90, "y"), seen(-90, 0, "y")], [above, behind, right]);
});

/** How much two pixels beside each other differ at most in the middle row of a body with so many sides. */
function jumpOn(sides: number): number {
    const angles = Array.from({ length: sides }, (_, at) => (at / sides) * 2 * Math.PI);
    const outline = angles.map((angle) => [Math.cos(angle) * 5, Math.sin(angle) * 5] as const);
    const { at } = drawn(modelOf(wallsAround(outline)), { isFitted: true });
    const row = Array.from({ length: 80 }, (_, across) => at((across + 10) / 100, 0.5)[1]);
    return Math.max(...row.slice(1).map((one, before) => Math.abs(one - row[before])));
}

test("what has many sides looks round, and what has few has edges", () => {
    assert.ok(jumpOn(24) < 10, String(jumpOn(24)));
    assert.ok(jumpOn(6) > 20, String(jumpOn(6)));
});

test("the outline has no stairs", () => {
    const { data } = drawn(CUBE, { view: { turn: -35, tilt: 28 } });
    const covers = new Set(data.filter((_, at) => at % 4 === 3));
    assert.deepEqual(
        [...covers].sort((one, other) => one - other),
        [0, 64, 128, 191, 255],
    );
});

test("a model looks the same however large it is, and however far from zero it lies", () => {
    const view = { turn: -35, tilt: 28 };
    const seen = (size: number, x: number) => drawn(modelOf(box([size, size * 2, size * 3], [x, 0, 0])), { view }).data;
    for (const [size, x] of [
        [1e-3, 0],
        [1e6, 0],
        [1, 1e6],
    ])
        assert.deepEqual(seen(size, x), seen(1, 0));
});

test("one sees through glass what is behind it, and the page where there is nothing", () => {
    const [glass, blue] = [material([1, 0, 0], { solid: 0.5 }), material([0, 0, 1])];
    const [red, , ofBlue, solid] = drawn(inPairs([...square(0), ...square(5)], [glass, blue])).at(0.5, 0.5);
    assert.ok(red > 100 && ofBlue > 100 && solid === 255);
    // What is in front of the glass hides it.
    assert.equal(huesOf(drawn(inPairs([...square(0), ...square(5)], [blue, glass])).at(0.5, 0.5)), "b");
    assert.equal(drawn(inPairs(square(0), [glass])).at(0.5, 0.5)[3], 128);
});

/** Nine pixels of a square whose triangles have this `color` at one corner of their three, and `others` at two. */
function cornered(one: Material, corner: number, color: number, others: number): number[][] {
    const model = inPairs(square(0), [one]);
    const colors = model.triangles.map((_, at) => (at % 3 === corner ? color : others));
    const { at } = drawn({ ...model, corners: { colors } }, { isFitted: true });
    const thirds = [0.2, 0.5, 0.8];
    return thirds.flatMap((across) => thirds.map((down) => at(across, down)));
}

test("where only one corner of a triangle has a color, the others have that of the material", () => {
    const glass = material([0, 0, 1], { solid: 0.2 });
    const [red, ofGlass] = [packedColor(255, 0, 0), packedColor(0, 0, 255, 51)];
    for (const corner of [0, 1, 2]) {
        const seen = cornered(glass, corner, red, 0);
        assert.deepEqual(seen, cornered(glass, corner, red, ofGlass));
        assert.notDeepEqual(seen, cornered(glass, corner, 0, 0));
    }
});

test("a triangle fades to nothing at one of its corners, whichever of them comes first", () => {
    const [black, clear] = [packedColor(0, 0, 0), packedColor(0, 0, 0, 0)];
    for (const corner of [0, 1, 2]) {
        const solids = cornered(material([1, 1, 1]), corner, clear, black).map(([, , , solid]) => solid);
        assert.ok(Math.min(...solids) < 100 && Math.max(...solids) > 200, solids.join(" "));
    }
});

/** A square with a picture that lies on it twice from left to right: red on its left side and blue on its right. */
function pictured(beyond: Beyond, more: Partial<Material> = {}, left = 255) {
    const picture: Texture = { name: "", bytes: new Uint8Array(0), beyond: [beyond, beyond] };
    const model = inPairs(square(0), [material([1, 1, 1], { picture, ...more })]);
    const uvs = Float32Array.from(model.triangles, (point) => model.points[point * 3] / 5);
    const data = new Uint8ClampedArray([255, 0, 0, left, 0, 0, 255, 255]);
    const texels = new Map([[picture, { sizes: [{ data, width: 2, height: 1 }], beyond: picture.beyond }]]);
    // One number for each corner is how far across it is. How far down doesn't matter here.
    const corners = { uvs: Float32Array.from({ length: uvs.length * 2 }, (_, at) => uvs[at >> 1]) };
    const { at } = drawn({ ...model, corners }, { texels, isFitted: true });
    return [1, 3, 5, 7].map((eighths) => at(0.03 + (0.94 * eighths) / 8, 0.5));
}

test("a picture lies where the file says, and goes on beyond its edges as it says", () => {
    assert.deepEqual(pictured("again").map(huesOf), ["r", "b", "r", "b"]);
    assert.deepEqual(pictured("mirrored").map(huesOf), ["r", "b", "b", "r"]);
    assert.deepEqual(pictured("edge").map(huesOf), ["r", "b", "b", "b"]);
});

test("where a picture is clear, there is nothing: all or nothing for leaves, and more or less for glass", () => {
    const solids = (more: Partial<Material>, left: number) =>
        pictured("edge", more, left).map(([, , , solid]) => solid);
    assert.deepEqual(solids({ cut: 0.5 }, 100), [0, 255, 255, 255]);
    assert.deepEqual(solids({ cut: 0.5 }, 200), [255, 255, 255, 255]);
    assert.deepEqual(solids({ isClear: true }, 128), [128, 255, 255, 255]);
    // Without either, nobody asks how clear it is.
    assert.deepEqual(solids({}, 0), [255, 255, 255, 255]);
});

/** A sheet of points, so many along each side. */
const sheetOf = (count: number): Vector[] =>
    Array.from({ length: count * count }, (_, at) => [at % count, 0, Math.trunc(at / count)]);

const cloudOf = (points: readonly Vector[], colors?: readonly number[]): Model => ({
    ...modelOf(box([1, 1, 1])),
    ...{ points: Float32Array.from(points.flat()), triangles: new Uint32Array(0), parts: [] },
    corners: { colors: colors && Uint32Array.from(colors) },
});

test("points that lie next to each other are a surface without gaps, colored by how high they are", () => {
    const { at } = drawn(cloudOf(sheetOf(60)), { isFitted: true });
    const inside = Array.from({ length: 80 * 80 }, (_, pixel) =>
        at((10 + (pixel % 80)) / 100, (10 + Math.trunc(pixel / 80)) / 100),
    );
    assert.ok(inside.every(([, , , solid]) => solid === 255));
    assert.notEqual(huesOf(at(0.5, 0.1)), huesOf(at(0.5, 0.9)));
});

test("points have their own colors", () => {
    const { at } = drawn(cloudOf(sheetOf(60), Array(3600).fill(0xff00ff00)), { isFitted: true });
    assert.equal(huesOf(at(0.5, 0.5)), "g");
});

test("the edges of the triangles can be seen", () => {
    const { at } = drawn(CUBE);
    const { at: withEdges } = drawn(CUBE, { hasEdges: true });
    // Along the diagonal of the side in front, but not beside it.
    assert.ok(withEdges(0.5, 0.5)[2] < at(0.5, 0.5)[2] * 0.8);
    assert.deepEqual(withEdges(0.6, 0.6 + 0.1), at(0.6, 0.7));
});

test("a mark is seen in full where it is in front, and faintly through what hides it", () => {
    const blue = inPairs(square(5), [material([0, 0, 1])]);
    const [front, behind] = [0, 10].map((y) => {
        const edges = Float32Array.from([0, y, 5, 10, y, 5]);
        const { at } = drawn(blue, { marks: [{ color: [1, 0, 0], edges }] });
        // The line is less than a pixel wide, and lies on two of them.
        return at(0.5, 0.49)[0] + at(0.5, 0.5)[0];
    });
    assert.ok(front > 180 && Math.abs(behind / front - 0.35) < 0.02, `${front} ${behind}`);
});

test("while it is moved, a model with many triangles is drawn with fewer and in half the size, and looks alike", () => {
    // A hilly sheet of 250 by 250 squares.
    const height = (x: number, y: number) => Math.sin(x / 20) * Math.cos(y / 15) * 12;
    const model = modelOf(
        Array.from({ length: 250 * 250 }, (_, at) => [at % 250, Math.trunc(at / 250)]).flatMap(([x, y]): Triangle[] => {
            const corner = (across: number, along: number): Vector => [
                x + across,
                y + along,
                height(x + across, y + along),
            ];
            return [
                [corner(0, 0), corner(1, 0), corner(1, 1)],
                [corner(0, 0), corner(1, 1), corner(0, 1)],
            ];
        }),
    );
    const drawing = new Drawing(model);
    const wish: Wish = {
        view: { ...FRONT, turn: -35, tilt: 28 },
        up: "z",
        width: 200,
        height: 200,
        coat: coatOf(model, new Map()),
    };
    const [still, moving] = [drawing.draw(wish), drawing.sketch(wish)];
    assert.deepEqual([moving.width, moving.height], [100, 100]);
    let [together, different] = [0, 0];
    for (let pixel = 0; pixel < 100 * 100; pixel += 1) {
        const other = (Math.trunc(pixel / 100) * 200 + (pixel % 100)) * 2;
        const solid = moving.data[pixel * 4 + 3] > 127;
        if (solid !== still.data[other * 4 + 3] > 127) different += 1;
        else if (solid) together += Math.abs(moving.data[pixel * 4] - still.data[other * 4]);
    }
    assert.ok(different < 150 && together / 10_000 < 5, `${different} ${together / 10_000}`);
});
