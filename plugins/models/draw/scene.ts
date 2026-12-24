// What a picture of a model is drawn from.

import type { Floats, Numbers } from "../model/model.ts";
import type { Camera } from "./camera.ts";
import type { Coat } from "./coats.ts";

/** What is drawn of a model: its triangles, or fewer and larger ones that stand for them. */
export interface Shape {
    readonly points: Floats;
    readonly triangles: Numbers;
    /** Which triangle of the model each of the fewer ones was, for what its corners have. */
    readonly numbers?: Numbers;
}

export interface Scene {
    readonly shape: Shape;
    /** Which way the surface faces at each corner of the model's triangles, packed. */
    readonly normals: Numbers;
    readonly coat: Coat;
    readonly camera: Camera;
    /** Where the points of the shape are in the picture. */
    readonly places: Floats;
    /** So many times this many places are looked at for each pixel. */
    readonly samples: number;
    /** Whether the edges of the triangles are drawn too. */
    readonly hasEdges: boolean;
}
