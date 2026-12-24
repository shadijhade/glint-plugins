// What a model is once it is read, whatever file it comes from: points, triangles between them, and how those look.

/** A point, or a way in space. */
export type Vector = readonly [x: number, y: number, z: number];

export type Floats = Float32Array<ArrayBuffer>;
export type Numbers = Uint32Array<ArrayBuffer>;

/** Which way is up in a file: along its y as in glTF, or along its z as for printers. */
export type Up = "y" | "z";

export interface Model {
    /** Three numbers for each point: its way from the `origin`. No two of a part are equal, and all have triangles. */
    readonly points: Floats;
    /** Where the points begin to count. That is zero, but for a model that is far from there. */
    readonly origin: Vector;
    /** Three points for each triangle, by their numbers. A cloud of points has no triangles. */
    readonly triangles: Numbers;
    readonly parts: readonly Part[];
    readonly materials: readonly Material[];
    /** The material of each triangle, by its number. Without this all have the first. */
    readonly materialOf?: Numbers;
    readonly corners: Corners;
    readonly about: About;
}

/** What each corner of the triangles has, three for each triangle. In a cloud it is what each point has. */
export interface Corners {
    /** Their colors, packed as `packedColor` does it. 0 is where there is none but that of the material. */
    readonly colors?: Numbers;
    /** Where they are on the picture of their material: across and down, from 0 to 1. */
    readonly uvs?: Floats;
    /** Which way the surface faces there, packed as `packedNormal` does it. 0 is where nobody says. */
    readonly normals?: Numbers;
}

/**
 * Triangles that belong together, or points of a cloud: those from `from` on up to `to`, which isn't one of them. No
 * part is empty.
 */
export interface Part {
    readonly name: string;
    readonly from: number;
    readonly to: number;
}

export interface Material {
    readonly name: string;
    /** Red, green and blue from 0 to 1, as a screen shows them. */
    readonly color: Vector;
    /** How solid it is: 0 is clear, and 1 lets nothing through. */
    readonly solid: number;
    readonly picture?: Texture;
    /** From this on, a place on the picture is solid, and else there is nothing: for leaves and fences. */
    readonly cut?: number;
    /** Whether its picture lets something through where that isn't solid. */
    readonly isClear?: boolean;
    /** From 0 for a mirror to 1 for chalk. */
    readonly rough: number;
    /** From 0 to 1 for metal. */
    readonly metal: number;
    /** Whether its colors have their light in them already, as those of a scan. */
    readonly isLit?: boolean;
}

/** A picture that lies on triangles. */
export interface Texture {
    readonly name: string;
    /** Where its file lies beside the model, if it isn't in that: "textures/wood.png". */
    readonly beside?: string;
    /** The bytes of its file, a PNG or a JPEG. */
    readonly bytes: Uint8Array<ArrayBuffer>;
    /** What is beyond its edges, across and down. */
    readonly beyond: readonly [Beyond, Beyond];
}

export type Beyond = "again" | "mirrored" | "edge";

/** What a file says of itself. */
export interface About {
    /** How many millimeters its unit has. Many formats don't say. */
    readonly unit?: number;
    readonly up?: Up;
    readonly madeWith?: string;
    readonly title?: string;
    readonly author?: string;
    /** How many triangles were left out: those with points that don't exist, or lie nowhere. */
    readonly broken: number;
    /** What isn't shown or converted, in words for the person. */
    readonly notes: readonly string[];
    /** What else a new file won't have, as nothing here reads it. */
    readonly unread?: readonly string[];
}

/** What a model looks like whose file doesn't say it. */
export const PLAIN: Material = { name: "", color: [0.68, 0.76, 0.87], solid: 1, rough: 0.4, metal: 0 };

/** What a material is before its file says more. */
export const WHITE: Material = { ...PLAIN, color: [1, 1, 1] };
