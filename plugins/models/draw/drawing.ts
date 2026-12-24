// Draws a model: at its best when it stands still, and fast while somebody turns it.

import type { Pixels } from "glint";
import { boxOf, middleOf, reachOf, sizeOf, type Box } from "../model/measure.ts";
import type { Floats, Model, Numbers, Up } from "../model/model.ts";
import { normalsFor } from "../model/normals.ts";
import { cameraFor, fit, project, type Ball, type Camera, type View } from "./camera.ts";
import { CloudShader } from "./cloud-shader.ts";
import type { Coat } from "./coats.ts";
import { fewer } from "./fewer.ts";
import { lightIn } from "./hollows.ts";
import { kindsOf, type Kinds } from "./kinds.ts";
import { drawMarks, type Mark } from "./marks.ts";
import { paint } from "./paint.ts";
import type { Shape } from "./scene.ts";
import { closeGaps, look, lookAtPoints, nothingSeen, type Seen } from "./seen.ts";
import { Shader } from "./shader.ts";

/** What a picture of a model is to show. */
export interface Wish {
    readonly view: View;
    /** Which way is up in the model. */
    readonly up: Up;
    /** How large the picture is, in pixels. */
    readonly width: number;
    readonly height: number;
    readonly coat: Coat;
    /** Whether the model fills the picture, whatever its shape is. Else it has room to turn in. */
    readonly isFitted?: boolean;
    /** Whether the edges of the triangles are drawn too. */
    readonly hasEdges?: boolean;
    /** What is marked on it. */
    readonly marks?: readonly Mark[];
}

/** So many places are looked at for each pixel, across and down. */
const SAMPLES = 2;

/** A model with more triangles than this gets fewer while it is turned. */
const FAST = 120_000;

/** So many cells the grid has for that, along the longest side. */
const CELLS = 150;

/** So many points of a cloud are drawn while it is turned. */
const FEW_POINTS = 400_000;

export class Drawing {
    readonly model: Model;
    readonly box: Box;
    /** What the model turns in. */
    readonly ball: Ball;
    readonly #whole: Shape;
    readonly #normals: Numbers;
    #fewer?: Shape;
    /** The triangles of a shape by what they let through, for the coat that it wore last. */
    readonly #kinds = new Map<Shape, { coat: Coat; kinds: Kinds }>();

    constructor(model: Model) {
        this.model = model;
        this.box = boxOf(model);
        const middle = middleOf(this.box);
        this.ball = { middle, radius: reachOf(model, middle) || 1 };
        this.#whole = model;
        this.#normals = normalsFor(model);
    }

    /** The model at its best. */
    draw(wish: Wish): Pixels {
        return this.#paint(this.#whole, wish, 1);
    }

    /** The same in half the size and with fewer triangles. */
    sketch(wish: Wish): Pixels {
        const { model } = this;
        if (model.triangles.length > FAST * 3) this.#fewer ??= fewer(model, Math.max(...sizeOf(this.box)), CELLS);
        const step = Math.ceil(model.points.length / 3 / FEW_POINTS);
        const size = { width: Math.ceil(wish.width / 2), height: Math.ceil(wish.height / 2) };
        return this.#paint(this.#fewer ?? this.#whole, { ...wish, ...size }, step);
    }

    #paint(shape: Shape, wish: Wish, step: number): Pixels {
        const { view, up, marks = [] } = wish;
        const [width, height] = [wish.width * SAMPLES, wish.height * SAMPLES];
        let camera = cameraFor(view, this.ball, up, width, height);
        const places = project(shape.points, camera);
        if (wish.isFitted) camera = fit(places, camera, width, height);
        const seen = nothingSeen(width, height);
        const isCloud = shape.triangles.length === 0;
        const picture = isCloud
            ? this.#paintCloud(seen, places, camera, up, step)
            : this.#paintSurface(seen, places, camera, shape, wish);
        drawMarks(picture, marks, camera, seen, SAMPLES);
        return picture;
    }

    /** Paints the triangles of a `shape`. What is `solid` of them is in there then. */
    #paintSurface(solid: Seen, places: Floats, camera: Camera, shape: Shape, wish: Wish): Pixels {
        const { coat, hasEdges = false } = wish;
        const shader = new Shader({ shape, normals: this.#normals, coat, camera, places, samples: SAMPLES, hasEdges });
        const kinds = this.#kindsOf(shape, coat);
        const isThere = (number: number, x: number, y: number) => shader.isThere(number, x, y);
        look(solid, places, shape.triangles, kinds.solid && { numbers: kinds.solid });
        look(solid, places, shape.triangles, { numbers: kinds.cut, isThere });
        const light = lightIn(solid, camera.focus, SAMPLES);
        if (kinds.clear.length === 0) return paint({ solid, light }, shader, SAMPLES);
        // Only what is in front of the solid ones can be seen of these.
        const clear = { ...solid, triangles: new Uint32Array(solid.triangles.length), depths: solid.depths.slice() };
        look(clear, places, shape.triangles, { numbers: kinds.clear, isThere });
        return paint({ solid, clear, light }, shader, SAMPLES);
    }

    #paintCloud(seen: Seen, places: Floats, camera: Camera, up: Up, step: number): Pixels {
        const { low, high } = this.box;
        const axis = up === "y" ? 1 : 2;
        // The points that are seen lie on about half of a ball. Each gets the room it has there, and a little more.
        const radius = camera.focus / camera.distance;
        const room = Math.sqrt((2 * Math.PI * radius * radius * step) / (places.length / 3)) * 1.3;
        const size = Math.min(Math.max(Math.round(room), 2), 6 * SAMPLES);
        lookAtPoints(seen, places, size, step);
        closeGaps(seen, size);
        const shader = new CloudShader(this.model, axis, low[axis], high[axis]);
        return paint({ solid: seen, light: lightIn(seen, camera.focus, SAMPLES) }, shader, SAMPLES);
    }

    #kindsOf(shape: Shape, coat: Coat): Kinds {
        const known = this.#kinds.get(shape);
        if (known?.coat === coat) return known.kinds;
        const kinds = kindsOf(shape, coat);
        this.#kinds.set(shape, { coat, kinds });
        return kinds;
    }
}
