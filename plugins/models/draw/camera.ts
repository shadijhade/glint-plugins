// From where a model is looked at, and where its points are in the picture then.

import type { Floats, Up, Vector } from "../model/model.ts";

/** How a person has turned a model. */
export interface View {
    /** How far around: 0 shows its front, and 90 its left. */
    readonly turn: number;
    /** How far from above: 90 is right above it, and -90 below it. */
    readonly tilt: number;
    /** How many times as large it is as when all of it is in the picture. */
    readonly zoom: number;
    /** What is in the middle of the picture: so far right and up from the model's middle, in radiuses of it. */
    readonly across: number;
    readonly up: number;
}

/** What is to be in a picture: a ball around the `middle` with this `radius`. */
export interface Ball {
    readonly middle: Vector;
    readonly radius: number;
}

/** Where a camera has each point: to the right, up, and towards the viewer, three factors and what is added. */
export interface Camera {
    readonly right: Row;
    readonly up: Row;
    readonly near: Row;
    /** Where the sky is as the viewer sees it: to the right, up, and towards them. */
    readonly sky: Vector;
    /** How far the camera is from the middle, in radiuses. */
    readonly distance: number;
    /** How many samples of the picture a radius has at the distance 1. */
    readonly focus: number;
    /** What is in the middle of the picture. */
    readonly middle: readonly [x: number, y: number];
}

type Row = readonly [x: number, y: number, z: number, added: number];

/** Far enough that things keep their shape, and near enough that one sees what is in front. */
const DISTANCE = 5;

/** The camera for a picture that is `width` and `height` large. */
export function cameraFor(view: View, { middle, radius }: Ball, up: Up, width: number, height: number): Camera {
    const [turn, tilt] = [(view.turn * Math.PI) / 180, (view.tilt * Math.PI) / 180];
    const [sine, cosine] = [Math.sin(turn), Math.cos(turn)];
    const [above, level] = [Math.sin(tilt), Math.cos(tilt)];
    // To the right, away from the viewer and up, as the model has them when nobody has turned it.
    const right = [cosine, -sine, 0];
    const top = [sine * above, cosine * above, level];
    const near = [-sine * level, -cosine * level, above];
    const row = (way: readonly number[]): Row => {
        const [x, y, z] = up === "z" ? way : [way[0], way[2], -way[1]];
        const added = -(x * middle[0] + y * middle[1] + z * middle[2]) / radius;
        return [x / radius, y / radius, z / radius, added];
    };
    // A ball of radius 1 at this distance fills the shorter side.
    const focus = (Math.min(width, height) / 2) * Math.sqrt(DISTANCE ** 2 - 1) * view.zoom;
    return {
        right: row(right),
        up: row(top),
        near: row(near),
        sky: [0, level, above],
        distance: DISTANCE,
        focus,
        middle: [width / 2 - (view.across * focus) / DISTANCE, height / 2 + (view.up * focus) / DISTANCE],
    };
}

/** So much of a picture is filled by a model that is fitted into it. */
const FILLED = 0.94;

/** Moves the `places` from `project` into the middle of the picture, as large as they can be, and the camera too. */
export function fit(places: Floats, camera: Camera, width: number, height: number): Camera {
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let at = 0; at < places.length; at += 3) {
        left = Math.min(left, places[at]);
        right = Math.max(right, places[at]);
        top = Math.min(top, places[at + 1]);
        bottom = Math.max(bottom, places[at + 1]);
    }
    const scale = Math.min(width / (right - left || 1), height / (bottom - top || 1)) * FILLED;
    const [moreX, moreY] = [width / 2 - ((left + right) / 2) * scale, height / 2 - ((top + bottom) / 2) * scale];
    for (let at = 0; at < places.length; at += 3) {
        places[at] = places[at] * scale + moreX;
        places[at + 1] = places[at + 1] * scale + moreY;
    }
    const middle = [camera.middle[0] * scale + moreX, camera.middle[1] * scale + moreY] as const;
    return { ...camera, focus: camera.focus * scale, middle };
}

/**
 * Where the points are in the picture: across, down, and one by how far from the camera, so that 0 is endlessly far.
 * What is `into` is filled, if there is room in it.
 */
export function project(points: Floats, camera: Camera, into?: Floats): Floats {
    const places = into?.length === points.length ? into : new Float32Array(points.length);
    const { right, up, near, distance, focus, middle } = camera;
    const [rightX, rightY, rightZ, rightMore] = right;
    const [upX, upY, upZ, upMore] = up;
    const [nearX, nearY, nearZ, nearMore] = near;
    const [middleX, middleY] = middle;
    for (let at = 0; at < points.length; at += 3) {
        const x = points[at];
        const y = points[at + 1];
        const z = points[at + 2];
        const closeness = 1 / (distance - (x * nearX + y * nearY + z * nearZ + nearMore));
        places[at] = middleX + focus * closeness * (x * rightX + y * rightY + z * rightZ + rightMore);
        places[at + 1] = middleY - focus * closeness * (x * upX + y * upY + z * upZ + upMore);
        places[at + 2] = closeness;
    }
    return places;
}
