// MTL: the materials of an OBJ, in a file of their own.

import type { Item } from "glint";
import { WHITE, type Material, type Texture, type Vector } from "../model/model.ts";
import { pictureBeside } from "./beside.ts";
import { textOf } from "./text.ts";

/** A material of an OBJ, and how a place on it is moved before it is looked up on its picture. */
export interface ObjMaterial extends Material {
    readonly scale: Pair;
    readonly move: Pair;
    /** Whether it has pictures of other things than its colors. */
    readonly hasMore?: boolean;
}

type Pair = readonly [across: number, up: number];

/** The options of a map stand before its name, some with numbers and some with a word. */
const NUMBERS = /^-(o|s|t|mm)((?:\s+[-+]?[\d.]+(?:e[-+]?\d+)?(?=\s)){1,3})\s+/i;
const WORD = /^-(blendu|blendv|boost|texres|clamp|bm|imfchan|type|cc|colorspace)\s+(\S+)\s+/i;

/** The pictures that nothing here reads. */
const MORE = /^(map_(bump|ke|ks|ns|pm|pr)|bump|disp|norm|refl)$/;

/** How rough something is that has no highlight. */
const MATTE = 1;

/** Reads the materials in `file`, which belong to the model `item`. Pictures that aren't there go into `missing`. */
export async function readMaterials(file: Item, item: Item, missing: Set<string>): Promise<ObjMaterial[]> {
    const materials: ObjMaterial[] = [];
    const pictures = new Map<string, Promise<Texture | undefined>>();
    for (const [key, text] of statementsIn(textOf(await file.bytes()))) {
        if (key === "newmtl") {
            materials.push({ ...WHITE, name: text, scale: [1, 1], move: [0, 0] });
            continue;
        }
        const material = materials.pop();
        if (!material) continue;
        if (key === "map_kd") {
            const { name, isClamped, ...map } = mapIn(text);
            const beyond = isClamped ? "edge" : "again";
            const use = `${beyond} ${name}`;
            if (!pictures.has(use)) pictures.set(use, pictureBeside(item, name, [beyond, beyond], missing));
            const picture = await pictures.get(use);
            // Many files have a black color beside the picture, which isn't meant to go with it.
            materials.push(picture ? { ...material, ...map, color: WHITE.color, picture } : material);
        } else {
            const change = MORE.test(key) ? { hasMore: true } : changeBy(key, text, material);
            materials.push({ ...material, ...change });
        }
    }
    return materials;
}

function* statementsIn(text: string): Generator<[key: string, text: string]> {
    for (const line of text.split(/[\r\n]+/)) {
        const [, key, rest] = /^\s*([^\s#]\S*)\s+(.*?)\s*$/.exec(line) ?? [];
        if (key !== undefined) yield [key.toLowerCase(), rest];
    }
}

/** What a statement with numbers changes about its `material`. */
function changeBy(key: string, text: string, material: Material): Partial<Material> {
    const numbers = text.split(/\s+/).map(Number);
    const [first] = numbers;
    if (!Number.isFinite(first) && key !== "map_d") return {};
    const part = Math.min(Math.max(first, 0), 1);
    switch (key) {
        case "kd":
            return material.picture ? {} : { color: colorOf(numbers) };
        case "d":
            return { solid: part };
        case "tr":
            // MeshLab writes 1 for what is solid. For others that is something that nobody can see.
            return { solid: part === 1 ? 1 : 1 - part };
        case "map_d":
            // What isn't there on the picture is cut out, such as what is between leaves.
            return { cut: 0.5 };
        case "ns":
            return material.rough === MATTE ? {} : { rough: (2 / (Math.max(first, 0) + 2)) ** 0.25 };
        case "ks":
            return numbers.every((number) => number === 0) ? { rough: MATTE } : {};
        case "illum":
            // The first two ways of lighting have no highlights.
            return first < 2 ? { rough: MATTE } : {};
        case "pr":
            return { rough: part };
        case "pm":
            return { metal: part };
        default:
            return {};
    }
}

/** A color of three numbers. One alone is a gray. */
function colorOf([red, green = red, blue = red]: readonly number[]): Vector {
    const within = (part: number) => Math.min(Math.max(part, 0), 1);
    return [within(red), within(green), within(blue)];
}

function mapIn(text: string): { name: string; scale: Pair; move: Pair; isClamped: boolean } {
    let [name, isClamped] = [text, false];
    let [scale, move]: [Pair, Pair] = [
        [1, 1],
        [0, 0],
    ];
    for (;;) {
        const [option, key, value] = NUMBERS.exec(name) ?? WORD.exec(name) ?? [];
        if (option === undefined) return { name, scale, move, isClamped };
        const kind = key.toLowerCase();
        // The number for up can be left out.
        const [across, up] = value.trim().split(/\s+/).map(Number);
        if (kind === "s") scale = [across, up ?? 1];
        if (kind === "o") move = [across, up ?? 0];
        if (kind === "clamp") isClamped = value.toLowerCase() === "on";
        name = name.slice(option.length);
    }
}
