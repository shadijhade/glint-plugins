// Does the same for many things, a few of them at once.

/** Each program and each folder that is measured keeps the disk busy, so more at once wouldn't be faster. */
const AT_ONCE = 4;

/** Calls `work` for each of the `things`. `done` says before each how many are behind it. */
export async function inTurns<Thing>(
    things: readonly Thing[],
    work: (thing: Thing) => Promise<void>,
    done: (count: number, thing: Thing) => Promise<void>,
): Promise<void> {
    const left = things.values();
    let count = 0;
    const next = async () => {
        for (const thing of left) {
            await done(count, thing);
            await work(thing);
            count += 1;
        }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, next));
}
