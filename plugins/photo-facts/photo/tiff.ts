// TIFF, and the raw files that are one inside: those of Adobe, Canon (CR2), Nikon, Olympus, Panasonic, Pentax and Sony.

import { latin } from "./bytes.ts";
import { blockIn, bytesIn, directoriesFrom, numberIn, numbersIn, type Block, type Directory } from "./directories.ts";
import { damaged, type Edit } from "./edit.ts";
import { erased, without } from "./erase.ts";
import { exifIn, MAIN, SHOT, type Exif } from "./exif.ts";
import type { Found, Size } from "./found.ts";
import { inPhotoshop } from "./iptc.ts";
import { readJpeg } from "./jpeg.ts";
import { partOf, type Source } from "./source.ts";

/** What stands for the colors when the pixels are those of a camera's sensor, or almost. */
const SENSOR_COLORS = [32803, 34892];

/** What Panasonic's raw files say in numbers of their own: where the picture is on the sensor, and a photo for a quick look. */
const PANASONIC = { top: 4, left: 5, bottom: 6, right: 7, photo: 0x2e };

/** What says where the pixels are, and how many bytes they have: in strips, in tiles, or as one JPEG. */
const PIXELS = [
    [273, 279],
    [324, 325],
    [513, 514],
];

/** The most colors that are read as ICC. */
const MOST_PROFILE = 4 << 20;

/**
 * The entries that a picture needs: how it is packed, what its colors are, how large it is printed, where others are, and
 * the layers that Photoshop has in it.
 */
const NEEDED = [
    [254, 266],
    [273, 284],
    [288, 301],
    [317, 347],
    [512, 532],
    [34675, 34675],
    [37724, 37724],
];

export async function readTiff(source: Source, isQuick: boolean): Promise<Found | undefined> {
    const block = await blockIn(source);
    const exif = block && (await exifIn(source));
    if (!block || !exif?.main) return undefined;
    const { main } = exif;
    const directories = [main, ...(await belowOf(main))];
    const isRaw = await isRawIn(block, directories);
    // Each page can have texts of its own. EXIF is only read of the first: some programs say a wrong place for that of
    // the others, and what stands there can be the picture.
    const pages = isQuick ? [main] : await Array.fromAsync(directoriesFrom(block, block.first));
    const own = (tag: number) => {
        const found = pages.flatMap(({ entries }) => entries.get(tag) ?? []);
        return found.map(({ at, length }) => partOf(source, at, length));
    };
    const [photo] = own(PANASONIC.photo);
    const blocks = await Promise.all(own(MAIN.photoshop).map(inPhotoshop));
    return {
        format: isRaw ? "Raw" : "TIFF",
        size: isRaw ? await rawSize(exif, directories) : await sizeOf(main),
        exif: [exif],
        xmp: own(MAIN.xmp),
        iptc: [...own(MAIN.iptc), ...blocks.flatMap(({ iptc }) => iptc)],
        profile: await bytesIn(main, MAIN.profile, MOST_PROFILE),
        texts: [],
        unread: blocks.flatMap(({ others }) => others),
        async *others() {
            const found = photo && (await readJpeg(photo, true));
            if (found) yield found;
        },
        bare: isRaw ? undefined : () => bareTiff(block, exif),
        sealed: (edits) => besidePicture(block, edits),
    };
}

/** All directories of a file: its pages, and what is below each. */
async function allIn(block: Block): Promise<Directory[]> {
    const found: Directory[] = [];
    for await (const page of directoriesFrom(block, block.first)) found.push(page, ...(await belowOf(page)));
    return found;
}

/** The directories of other pictures that one has, as the raw one below a small one. */
async function belowOf(directory: Directory): Promise<Directory[]> {
    const found: Directory[] = [];
    for (const at of await numbersIn(directory, MAIN.others)) {
        for await (const below of directoriesFrom(directory.block, at)) found.push(below);
    }
    return found;
}

async function isRawIn({ source }: Block, directories: readonly Directory[]): Promise<boolean> {
    // Canon has its own sign there, and Olympus and Panasonic have another number than 42.
    const head = latin(await source.read(0, 10));
    const isTiff = head.startsWith("II*\0") || head.startsWith("MM\0*");
    if (!isTiff || head.endsWith("CR") || directories[0].entries.has(MAIN.dngVersion)) return true;
    const colors = await Promise.all(directories.map((directory) => numberIn(directory, MAIN.colors)));
    return colors.some((number) => number !== undefined && SENSOR_COLORS.includes(number));
}

/** The size of what a camera makes of a raw picture, or else that of the largest one in the file. */
export async function rawSize({ main, shot }: Exif, directories: readonly Directory[]): Promise<Size | undefined> {
    const [width, height] = [await numberIn(shot, SHOT.width), await numberIn(shot, SHOT.height)];
    if (width && height) return { width, height };
    const onSensor = [PANASONIC.top, PANASONIC.left, PANASONIC.bottom, PANASONIC.right];
    const [top = 0, left = 0, bottom, right] = await Promise.all(onSensor.map((tag) => numberIn(main, tag)));
    if (bottom && right) return { width: right - left, height: bottom - top };
    const sizes = await Promise.all(directories.map(sizeOf));
    return sizes.reduce((best, size) => (size && size.width > (best?.width ?? 0) ? size : best), undefined);
}

async function sizeOf(directory: Directory): Promise<Size | undefined> {
    // In a DNG, there are some pixels around what is to be seen.
    const cropped = await numbersIn(directory, MAIN.cropped, 2);
    const [width, height] = cropped.length
        ? cropped
        : [await numberIn(directory, MAIN.width), await numberIn(directory, MAIN.height)];
    return width && height ? { width: Math.round(width), height: Math.round(height) } : undefined;
}

/** Leaves in each page only what its picture needs. */
async function bareTiff(block: Block, { shot, place }: Exif): Promise<Edit[]> {
    const edits = [...erased(shot), ...erased(place)];
    for (const page of await allIn(block)) edits.push(...(await without(page, (tag) => !isNeeded(tag))));
    return edits;
}

/** The `edits`, if none of them hits a picture. In a damaged file, two things can stand in one place. */
async function besidePicture(block: Block, edits: readonly Edit[]): Promise<Edit[]> {
    const needed = (await Promise.all((await allIn(block)).map(neededBy))).flat();
    const isHit = ({ at, length }: Edit) =>
        needed.some((piece) => at < piece.at + piece.length && piece.at < at + length);
    if (edits.some(isHit)) throw damaged();
    return [...edits];
}

const isNeeded = (tag: number): boolean => NEEDED.some(([first, last]) => tag >= first && tag <= last);

/** Where the pixels of a page are, and the longer values that say how they are packed. */
async function neededBy(page: Directory): Promise<{ at: number; length: number }[]> {
    const pixels = PIXELS.map(async ([places, lengths]) => {
        const [all, sizes] = [await numbersIn(page, places, Infinity), await numbersIn(page, lengths, Infinity)];
        return all.map((at, number) => ({ at, length: sizes[number] ?? 0 }));
    });
    const values = Array.from(page.entries).flatMap(([tag, entry]) =>
        isNeeded(tag) && entry.length > 4 ? [entry] : [],
    );
    return [...values, ...(await Promise.all(pixels)).flat()];
}
