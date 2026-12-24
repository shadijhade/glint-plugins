// Puts a model into another unit, and turns it for formats that have another side up.

import type { Model, Numbers, Up } from "./model.ts";

/** What the coordinates of a model mean: how many millimeters their unit has, and which of them goes up. */
export interface Frame {
    readonly unit: number;
    readonly up: Up;
}

/** The `model`, whose coordinates mean what `from` says, with those that say the same in the frame `to`. */
export function placed(model: Model, from: Frame, to: Frame): Model {
    const scale = from.unit / to.unit;
    // The front stays the front: it is towards -y where z is up, and towards z where y is up.
    const way = from.up === to.up ? 0 : to.up === "z" ? 1 : -1;
    if (scale === 1 && way === 0) return { ...model, about: { ...model.about, ...to } };
    const { points, origin, corners } = model;
    const placedPoints = new Float32Array(points.length);
    for (let at = 0; at < points.length; at += 3) {
        const [y, z] = [points[at + 1] * scale, points[at + 2] * scale];
        placedPoints[at] = points[at] * scale;
        placedPoints[at + 1] = way === 0 ? y : -way * z;
        placedPoints[at + 2] = way === 0 ? z : way * y;
    }
    const [x, y, z] = origin.map((part) => part * scale);
    return {
        ...model,
        points: placedPoints,
        origin: way === 0 ? [x, y, z] : [x, -way * z, way * y],
        corners: { ...corners, normals: corners.normals && turned(corners.normals, way) },
        about: { ...model.about, ...to },
    };
}

/** The packed `normals` of a model that is turned: ten bits each for x, y and z, with 512 as the middle. */
function turned(normals: Numbers, way: number): Numbers {
    if (way === 0) return normals;
    return normals.map((normal) => {
        if (normal === 0) return 0;
        const [y, z] = [((normal >> 10) & 1023) - 512, ((normal >> 20) & 1023) - 512];
        return ((normal & 1023) | ((512 - way * z) << 10) | ((512 + way * y) << 20)) >>> 0;
    });
}
