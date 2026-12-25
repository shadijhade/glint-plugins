// The names that drawings of a theme have a use by, and what each of them is a picture of.

/** What some folders, files and places are, by what stands behind `folder-`, `file-` and `place-`. */
export const KINDS = {
    folder: {
        home: "the person's own folder",
        desktop: "Desktop",
        documents: "Documents",
        downloads: "Downloads",
        pictures: "Pictures",
        music: "Music",
        videos: "Videos",
    },
    file: {
        image: "pictures",
        video: "videos",
        audio: "music and sounds",
        text: "documents and texts",
        sheet: "tables",
        slides: "slides",
        book: "books",
        archive: "archives",
        code: "code",
        data: "data",
        script: "scripts",
        settings: "settings",
        font: "fonts",
        database: "databases",
        disc: "disc images",
        key: "keys and certificates",
        link: "shortcuts",
        app: "programs",
    },
    place: {
        recent: "Recent",
        gallery: "Gallery",
        home: "Home",
        desktop: "Desktop",
        documents: "Documents",
        downloads: "Downloads",
        pictures: "Pictures",
        music: "Music",
        videos: "Videos",
        drive: "a disk",
        bin: "Recycle Bin",
        pc: "This PC",
        usb: "a USB stick",
        network: "the network",
        disc: "a disc",
        cloud: "a cloud drive",
        linux: "Linux",
        search: "a search",
        workspaces: "saved sets of tabs",
        settings: "Settings",
    },
} as const satisfies Record<string, Record<string, string>>;

/** The drawings behind the parts of a window. */
export const GROUNDS = ["scene", "head", "pattern"] as const;

export type Ground = (typeof GROUNDS)[number];

/** What a drawing is for by its name alone. All others are for stickers and signs. */
export type Use = Ground | keyof typeof KINDS;

/** What a drawing is for, and for which side alone or which kind, if it is for one. */
export interface Named {
    readonly use: Use | "sticker";
    /** Its name without the side. */
    readonly base: string;
    readonly side?: "light" | "dark";
    readonly kind?: string;
}

/** What the drawing `name` is for. */
export function namedBy(name: string): Named {
    const side = (["light", "dark"] as const).find((one) => name.endsWith(`-${one}`));
    const base = side ? name.slice(0, -side.length - 1) : name;
    const [first, ...rest] = base.split("-");
    const more = rest.join("-");
    const ground = GROUNDS.find((one) => one === first);
    if (ground && !more) return { use: ground, base, side };
    const use = Object.keys(KINDS).find((one): one is keyof typeof KINDS => one === first);
    if (use && (!more || Object.hasOwn(KINDS[use], more))) return { use, base, side, kind: more || undefined };
    return { use: "sticker", base, side };
}

/** Whether a drawing can be called so. */
export const isName = (name: string): boolean => /^[a-z][a-z\d-]{0,39}$/.test(name);

/** All names that have a use of their own. With "-light" or "-dark" after it each is for that side alone. */
export const NAMES: readonly string[] = [
    ...GROUNDS,
    ...Object.entries(KINDS).flatMap(([use, kinds]) => [use, ...Object.keys(kinds).map((kind) => `${use}-${kind}`)]),
];
