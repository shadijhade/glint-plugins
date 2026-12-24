// Joins things to groups. Each group has a leader, which is the lowest number in it.

import type { Numbers } from "./model.ts";

/** For each of `count` things the leader that is asked next. At first each leads itself. */
export const leadersOf = (count: number): Numbers => Uint32Array.from({ length: count }, (_, number) => number);

/** The leader of the group that a thing is in. */
export function leaderOf(leaders: Numbers, number: number): number {
    let leader = number;
    // Each that is asked on the way skips one from now on, so that no way stays long.
    while (leaders[leader] !== leader) leader = leaders[leader] = leaders[leaders[leader]];
    return leader;
}

/** Makes one group of the two that these things are in. */
export function join(leaders: Numbers, one: number, other: number): void {
    const [first, second] = [leaderOf(leaders, one), leaderOf(leaders, other)];
    leaders[Math.max(first, second)] = Math.min(first, second);
}
