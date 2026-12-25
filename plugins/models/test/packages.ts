// Makes 3MF files for the tests of them: packages with one model in them.

import { zipped, type Packed } from "./making.ts";

const HEAD = `<?xml version="1.0"?>\n<!-- <object id="9"> isn't one -->\n`;

/** A package with one model, which has these resources and these things on the plate. */
export const packageOf = (
    resources: string,
    items: string,
    { unit = "millimeter", ...files }: Packed & { unit?: string } = {},
) =>
    zipped({
        "3D/3dmodel.model": `${HEAD}<model unit="${unit}"><resources>${resources}</resources><build>${items}</build></model>`,
        ...files,
    });

/** A corner of a box with sides of 1: four triangles that are closed and face outwards. `more` is what each has too. */
export const corner = (more: readonly string[] = []): string => {
    const points = ["0 0 0", "1 0 0", "0 1 0", "0 0 1"].map((point) => {
        const [x, y, z] = point.split(" ");
        return `<vertex x="${x}" y="${y}" z="${z}"/>`;
    });
    const triangles = ["0 2 1", "0 1 3", "0 3 2", "1 2 3"].map((triangle, number) => {
        const [a, b, c] = triangle.split(" ");
        return `<triangle v1="${a}" v2='${b}' v3 = "${c}" ${more[number] ?? ""}/>`;
    });
    return `<mesh><vertices>${points.join("")}</vertices><triangles>${triangles.join("\n")}</triangles></mesh>`;
};
