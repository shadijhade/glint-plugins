// Takes out the triangles that are none: those that have a corner twice, and those that are there already.

import { join, leaderOf, leadersOf } from "../model/leaders.ts";
import type { Numbers } from "../model/model.ts";
import { nextOf, ringsOf } from "./edges.ts";
import { countOf, without, type Mesh } from "./mesh.ts";

/** A mesh in which all triangles lie between three different points, and none is there twice. */
export interface Clean {
    readonly mesh: Mesh;
    readonly rings: Numbers;
    /** How many triangles had a corner twice, and how many were there already. */
    readonly empty: number;
    readonly doubles: number;
    /** 1 for each triangle that was there from its other side too. */
    readonly hadBack: Uint8Array;
}

export function cleaned(mesh: Mesh): Clean {
    const isEmpty = emptyIn(mesh);
    const whole = without(mesh, isEmpty);
    const rings = ringsOf(whole.triangles, whole.points.length / 3);
    const { isOut, hadBack } = doublesIn(whole, rings);
    const [empty, out] = [countOf(isEmpty), countOf(isOut)];
    if (out === 0) return { mesh: whole, rings, empty, doubles: 0, hadBack };
    const clean = without(whole, isOut);
    return {
        mesh: clean,
        rings: ringsOf(clean.triangles, clean.points.length / 3),
        empty,
        doubles: out - countOf(hadBack),
        hadBack: hadBack.filter((_, number) => isOut[number] === 0),
    };
}

function emptyIn({ triangles }: Mesh): Uint8Array {
    const isEmpty = new Uint8Array(triangles.length / 3);
    for (let number = 0; number < isEmpty.length; number += 1) {
        const [a, b, c] = [triangles[number * 3], triangles[number * 3 + 1], triangles[number * 3 + 2]];
        if (a === b || b === c || a === c) isEmpty[number] = 1;
    }
    return isEmpty;
}

/** Marks those that go of the triangles between the same three points, and those that stay without their back. */
function doublesIn({ triangles }: Mesh, rings: Numbers): { isOut: Uint8Array; hadBack: Uint8Array } {
    const isOut = new Uint8Array(triangles.length / 3);
    const isPair = new Uint8Array(isOut.length);
    for (let number = 0; number < isOut.length; number += 1) {
        const same = isOut[number] === 1 ? undefined : sameAs(triangles, rings, number);
        if (!same) continue;
        const { front, back } = same;
        for (const other of [...front, ...back]) isOut[other] = 1;
        if (front.length === back.length) isPair[number] = 1;
        else isOut[front.length > back.length ? number : back[0]] = 0;
    }
    if (!isPair.includes(1)) return { isOut, hadBack: isPair };
    const hadBack = surfaceIn(rings, isOut, isPair);
    return { isOut: isOut.map((is, number) => is - hadBack[number]), hadBack };
}

/** The triangles with the same points as this one, itself too, by which way they face. Nothing if it is alone. */
function sameAs(triangles: Numbers, rings: Numbers, number: number): { front: number[]; back: number[] } | undefined {
    const edge = number * 3;
    let same: { front: number[]; back: number[] } | undefined;
    for (let other = rings[edge]; other !== edge; other = rings[other]) {
        if (triangles[nextOf(nextOf(other))] !== triangles[edge + 2]) continue;
        same ??= { front: [number], back: [] };
        const side = triangles[other] === triangles[edge] ? same.front : same.back;
        side.push(Math.trunc(other / 3));
    }
    return same;
}

/**
 * Marks the pairs that are a part of the surface: some programs write it from both sides. Without them there would be a
 * hole, or nothing at all. The others are walls between two rooms, which are one without them.
 */
function surfaceIn(rings: Numbers, isOut: Uint8Array, isPair: Uint8Array): Uint8Array {
    const leaders = leadersOf(isPair.length);
    /** How many more edges of the pairs that hang together would be open without them than closed. */
    const open = new Int32Array(isPair.length);
    const pairs = Uint32Array.from(isPair.keys().filter((number) => isPair[number] === 1));
    for (const number of pairs) {
        for (let edge = number * 3; edge < number * 3 + 3; edge += 1) {
            const others: number[] = [];
            let left = 0;
            for (let other = rings[edge]; other !== edge; other = rings[other]) {
                const next = Math.trunc(other / 3);
                left += 1 - isOut[next];
                if (isPair[next] === 1) others.push(next);
            }
            if (left > 0) open[number] += left % 2 === 1 ? 1 : -1;
            else if (others.length === 1) join(leaders, number, others[0]);
        }
    }
    for (const number of pairs) {
        const leader = leaderOf(leaders, number);
        if (leader !== number) open[leader] += open[number];
    }
    return isPair.map((is, number) => (open[leaderOf(leaders, number)] >= 0 ? is : 0));
}
