// The colors, materials and pictures of a 3MF. They stand in groups, and triangles name a group and numbers in it.

import { colorOf } from "../model/colors.ts";
import { PLAIN, WHITE, type Beyond, type Material, type Vector } from "../model/model.ts";
import type { Tags } from "./xml.ts";

/** A group of looks. A triangle has a material of it, colors, or a place on its picture. */
export interface Group {
    /** With a picture there is only one, which has that. */
    readonly materials: Material[];
    readonly colors: number[];
    /** Two for each place on the picture: across and up. */
    readonly uvs: number[];
    /** The number of its picture. */
    readonly picture: number;
    /** For a group of looks that lie on each other, the group of the uppermost, and which one of it each has. */
    readonly upper?: { readonly group: number; readonly numbers: number[] };
}

/** A picture in the package. */
export interface PackedPicture {
    readonly path: string;
    readonly beyond: readonly [Beyond, Beyond];
}

const BEYOND: Record<string, Beyond> = { wrap: "again", mirror: "mirrored", clamp: "edge", none: "edge" };

/** So many numbers in a list take as much memory as an object. */
const NUMBERS = 30;

export class Looks {
    readonly groups = new Map<number, Group>();
    readonly pictures = new Map<number, PackedPicture>();
    #group = emptyGroup();
    /** How many objects there are but for what is in the group. */
    #others = 0;
    /** What is mixed in a group of mixtures: the colors of these materials. */
    #mixed: Vector[] = [];

    /** How many objects all of this is, as far as memory goes. A file of a few kilobytes can have millions. */
    get count(): number {
        const { materials, colors, uvs, upper } = this.#group;
        const numbers = colors.length + uvs.length + (upper?.numbers.length ?? 0);
        return this.#others + materials.length + numbers / NUMBERS;
    }

    /** Looks at a tag of the resources, which can be about something else. */
    take(tags: Tags): void {
        if (tags.is("base")) this.#group.materials.push(materialIn(tags));
        else if (tags.is("color")) this.#group.colors.push(colorOf(...colorIn(tags, "color")));
        else if (tags.is("tex2coord")) this.#group.uvs.push(tags.number("u"), tags.number("v"));
        else if (tags.is("composite")) this.#group.colors.push(colorOf(...mixtureOf(tags, this.#mixed)));
        else if (tags.is("multi")) this.#group.upper?.numbers.push(numbersIn(tags, "pindices").at(-1) ?? 0);
        else if (tags.is("texture2d")) {
            const [across, up] = [tags.text("tilestyleu"), tags.text("tilestylev")];
            const beyond = [BEYOND[across ?? "wrap"] ?? "again", BEYOND[up ?? "wrap"] ?? "again"] as const;
            this.pictures.set(tags.number("id"), { path: tags.text("path") ?? "", beyond });
            this.#others += 1;
        } else this.#beginGroup(tags);
    }

    #beginGroup(tags: Tags): void {
        const id = tags.number("id");
        if (Number.isNaN(id)) return;
        const group = tags.is("multiproperties") ? numbersIn(tags, "pids").at(-1) : undefined;
        this.#others = this.count + 1;
        this.#group = {
            ...emptyGroup(),
            picture: tags.is("texture2dgroup") ? tags.number("texid") : 0,
            upper: group === undefined ? undefined : { group, numbers: [] },
        };
        this.groups.set(id, this.#group);
        if (tags.is("compositematerials")) {
            const materials = this.groups.get(tags.number("matid"))?.materials ?? [];
            this.#mixed = numbersIn(tags, "matindices").map((number) => (materials[number] ?? PLAIN).color);
        }
    }
}

const emptyGroup = (): Group => ({ materials: [], colors: [], uvs: [], picture: 0 });

const numbersIn = (tags: Tags, name: string): number[] => tags.text(name)?.trim().split(/\s+/).map(Number) ?? [];

function materialIn(tags: Tags): Material {
    const [red, green, blue, solid] = colorIn(tags, "displaycolor");
    return { ...WHITE, name: tags.text("name") ?? "", color: [red, green, blue], solid };
}

type Color = readonly [red: number, green: number, blue: number, solid: number];

const colorIn = (tags: Tags, name: string): Color => colorFrom(tags.text(name) ?? "");

/** The parts of a color such as #FF8000 or #FF800080, from 0 to 1. */
export function colorFrom(text: string): Color {
    const [, digits] = /^\s*#([\da-f]{6}(?:[\da-f]{2})?)\s*$/i.exec(text) ?? [];
    if (digits === undefined) return [...PLAIN.color, 1];
    const [red, green, blue, solid = 1] = digits.match(/../g)?.map((part) => Number.parseInt(part, 16) / 255) ?? [];
    return [red, green, blue, solid];
}

/** How a mixture looks: the mean of its materials, each by its share. */
function mixtureOf(tags: Tags, colors: readonly Vector[]): Vector {
    const shares = numbersIn(tags, "values");
    const all = shares.reduce((sum, share) => sum + share, 0) || 1;
    const mean = (part: number) =>
        colors.reduce((sum, color, number) => sum + color[part] * (shares[number] ?? 0), 0) / all;
    return [mean(0), mean(1), mean(2)];
}
