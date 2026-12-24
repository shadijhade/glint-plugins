// Functions that remember what they gave.

/** `load` with a memory for what it gave last, for `most` keys. */
export function remembering<Key, Loaded>(
    most: number,
    load: (key: Key) => Promise<Loaded>,
): (key: Key) => Promise<Loaded> {
    const kept = new Map<Key, Promise<Loaded>>();
    return (key) => {
        let loaded = kept.get(key);
        if (loaded) kept.delete(key);
        else {
            loaded = load(key);
            // The person may have stopped it, and go on later.
            loaded.catch(() => kept.delete(key));
        }
        // What was asked for last is at the end, so the first is the one to forget.
        kept.set(key, loaded);
        for (const [oldest] of kept) {
            if (kept.size <= most) break;
            kept.delete(oldest);
        }
        return loaded;
    };
}

/** `load` with a memory for as long as the things live that it is asked about. */
export function oncePer<Thing extends object, Loaded>(
    load: (thing: Thing) => Promise<Loaded>,
): (thing: Thing) => Promise<Loaded> {
    const kept = new WeakMap<Thing, Promise<Loaded>>();
    return (thing) => {
        let loaded = kept.get(thing);
        if (!loaded) {
            loaded = load(thing);
            loaded.catch(() => kept.delete(thing));
            kept.set(thing, loaded);
        }
        return loaded;
    };
}
