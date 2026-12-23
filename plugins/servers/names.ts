// Names of files, as not each system takes what another one has.

/** What Windows has for devices, with any type behind it. */
const DEVICES = /^(?:con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i;

/** What a name can't have in it on Windows, and at its end. */
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]|[. ]$/g;

/** A name as Windows takes it. */
export function windowsName(name: string): string {
    const plain = name.replace(FORBIDDEN, "_");
    return DEVICES.test(plain) ? `_${plain}` : plain;
}

/** Things by their names. Two that some servers take for one are the same here. */
export interface Names<Of> {
    has(name: string): boolean;
    /** What has the `name`, and of several the one that is called just so. It gives each only once. */
    take(name: string): Of | undefined;
    add(one: Of): void;
}

export function namesOf<Of extends { name: string }>(all: Iterable<Of>): Names<Of> {
    const keyOf = (name: string) => name.normalize("NFC").toLowerCase();
    const names = Map.groupBy(all, ({ name }) => keyOf(name));
    return {
        has: (name) => names.has(keyOf(name)),
        take(name) {
            const those = names.get(keyOf(name)) ?? [];
            const same = those.findIndex((one) => one.name === name);
            const [one] = those.splice(Math.max(same, 0), 1);
            if (!those.length) names.delete(keyOf(name));
            return one;
        },
        add: (one) => void names.set(keyOf(one.name), [...(names.get(keyOf(one.name)) ?? []), one]),
    };
}

/** The name of a file or a folder, or where that is taken the first one that is free: "cat (2).jpg". */
export function freeName({ name, isFolder }: { name: string; isFolder: boolean }, taken: Names<unknown>): string {
    const [, stem = name, type = ""] = (isFolder ? undefined : /^(.+)(\.[^.]*)$/s.exec(name)) ?? [];
    let free = name;
    for (let number = 2; taken.has(free); number += 1) free = `${stem} (${number})${type}`;
    return free;
}
