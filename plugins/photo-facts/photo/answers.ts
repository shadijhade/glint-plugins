// What a photo says, by plain names. Much of it stands in several places, as each program writes where it likes to.

import { textOf } from "./bytes.ts";
import { numberIn } from "./directories.ts";
import { exifText } from "./exif.ts";
import type { Said } from "./found.ts";
import { datasetsOf, propertiesOf } from "./photo.ts";
import type { Property } from "./xmp.ts";

/** Where something can stand: by its number in two directories of EXIF, and by its names in XMP, which IPTC has here, too. */
interface Places {
    readonly main?: number;
    readonly shot?: number;
    readonly xmp?: readonly string[];
}

const KNOWN = {
    taken: { shot: 0x9003, xmp: ["exif:DateTimeOriginal", "photoshop:DateCreated"] },
    takenPart: { shot: 0x9291 },
    zone: { shot: 0x9011 },
    digitized: { shot: 0x9004, xmp: ["exif:DateTimeDigitized", "xmp:CreateDate"] },
    changed: { main: 0x0132, xmp: ["xmp:ModifyDate", "tiff:DateTime"] },

    location: { xmp: ["Iptc4xmpCore:Location"] },
    city: { xmp: ["photoshop:City"] },
    region: { xmp: ["photoshop:State"] },
    country: { xmp: ["photoshop:Country"] },

    make: { main: 0x010f, xmp: ["tiff:Make"] },
    model: { main: 0x0110, xmp: ["tiff:Model"] },
    serial: { shot: 0xa431, main: 0xc62f, xmp: ["exifEX:BodySerialNumber", "aux:SerialNumber"] },
    owner: { shot: 0xa430, xmp: ["exifEX:CameraOwnerName", "aux:OwnerName"] },
    firmware: { shot: 0xa439, xmp: ["aux:Firmware"] },
    lens: { shot: 0xa434, xmp: ["exifEX:LensModel", "aux:Lens"] },
    lensSerial: { shot: 0xa435, xmp: ["exifEX:LensSerialNumber", "aux:LensSerialNumber"] },
    software: { main: 0x0131, xmp: ["xmp:CreatorTool", "tiff:Software"] },
    developedWith: { shot: 0xa43a, xmp: ["exifEX:RAWDevelopingSoftware"] },
    editedWith: { shot: 0xa43b, xmp: ["exifEX:ImageEditingSoftware"] },
    computer: { main: 0x013c },

    time: { shot: 0x829a, xmp: ["exif:ExposureTime"] },
    timeAsPower: { shot: 0x9201, xmp: ["exif:ShutterSpeedValue"] },
    aperture: { shot: 0x829d, xmp: ["exif:FNumber"] },
    apertureAsPower: { shot: 0x9202, xmp: ["exif:ApertureValue"] },
    // Panasonic has a number of its own for it.
    iso: { shot: 0x8827, main: 0x17, xmp: ["exifEX:PhotographicSensitivity", "exif:ISOSpeedRatings"] },
    isoOfOutput: { shot: 0x8831 },
    isoAdvised: { shot: 0x8832 },
    focalLength: { shot: 0x920a, xmp: ["exif:FocalLength"] },
    focalLengthFull: { shot: 0xa405, xmp: ["exif:FocalLengthIn35mmFilm"] },
    program: { shot: 0x8822, xmp: ["exif:ExposureProgram"] },
    correction: { shot: 0x9204, xmp: ["exif:ExposureBiasValue"] },
    mode: { shot: 0xa402, xmp: ["exif:ExposureMode"] },
    metering: { shot: 0x9207, xmp: ["exif:MeteringMode"] },
    flash: { shot: 0x9209 },
    light: { shot: 0x9208, xmp: ["exif:LightSource"] },
    whiteBalance: { shot: 0xa403, xmp: ["exif:WhiteBalance"] },
    contrast: { shot: 0xa408, xmp: ["exif:Contrast"] },
    saturation: { shot: 0xa409, xmp: ["exif:Saturation"] },
    sharpness: { shot: 0xa40a, xmp: ["exif:Sharpness"] },
    distance: { shot: 0x9206, xmp: ["exif:SubjectDistance"] },
    zoom: { shot: 0xa404, xmp: ["exif:DigitalZoomRatio"] },
    scene: { shot: 0xa406, xmp: ["exif:SceneCaptureType"] },
    temperature: { shot: 0x9400 },
    waterDepth: { shot: 0x9403 },

    density: { main: 0x011a, xmp: ["tiff:XResolution"] },
    densityUnit: { main: 0x0128, xmp: ["tiff:ResolutionUnit"] },

    title: { main: 0x9c9b, shot: 0xa436, xmp: ["dc:title"] },
    // Only Windows has a subject beside the title.
    subject: { main: 0x9c9f },
    description: { main: 0x010e, xmp: ["dc:description"] },
    comment: { main: 0x9c9c, shot: 0x9286, xmp: ["exif:UserComment"] },
    keywords: { main: 0x9c9e, xmp: ["dc:subject"] },
    author: { main: 0x013b, shot: 0xa437, xmp: ["dc:creator"] },
    authorOfWindows: { main: 0x9c9d },
    editor: { shot: 0xa438, xmp: ["exifEX:ImageEditor"] },
    copyright: { main: 0x8298, xmp: ["dc:rights"] },
    rating: { main: 0x4746, xmp: ["xmp:Rating"] },
    people: {
        xmp: [
            "Iptc4xmpExt:PersonInImage",
            "mwg-rs:Regions/mwg-rs:RegionList/mwg-rs:Name",
            "MP:RegionInfo/MPRI:Regions/MPReg:PersonDisplayName",
        ],
    },
    document: { main: 0x010d },
    rawName: { main: 0xc68b },
    id: { shot: 0xa420 },
} satisfies Record<string, Places>;

type Known = keyof typeof KNOWN;

const KNOWN_IN_XMP = new Set(Object.values<Places>(KNOWN).flatMap(({ xmp = [] }) => xmp));

/** Whether something with this name in XMP is asked for by a name here. */
export const isKnown = (name: string): boolean => KNOWN_IN_XMP.has(name);

/** Answers what is asked about a photo. */
export interface Answers {
    /** What each place says that says something, first of all EXIF. */
    texts(what: Known): Promise<string[]>;
    /** What the first of them says. It is empty when there is none. */
    text(what: Known): Promise<string>;
    number(what: Known): Promise<number | undefined>;
    /** What stands where the format itself has a place for the time. It is empty when there is none. */
    readonly created: string;
    /** All that XMP says, and what only IPTC does. */
    readonly properties: readonly Property[];
}

export async function answersOf(photo: Said): Promise<Answers> {
    const [inXmp, datasets] = await Promise.all([propertiesOf(photo), datasetsOf(photo)]);
    // Most programs that write IPTC write the same into XMP, where a text can be longer.
    const inIptc = datasets.filter(({ name }) => !inXmp.some((property) => property.name === name));
    const properties = [...inXmp, ...inIptc.map(({ name, text }) => ({ name, values: [text] }))];
    const named = ({ xmp = [] }: Places) => xmp.map((wanted) => properties.filter(({ name }) => name === wanted));
    const created = photo.created ? textOf(await photo.created.read(0, photo.created.size)) : "";

    async function texts(what: Known): Promise<string[]> {
        const places: Places = KNOWN[what];
        const inExif = photo.exif.flatMap(({ main, shot }) => [
            exifText(shot, places.shot),
            exifText(main, places.main),
        ]);
        const all = [
            ...(await Promise.all(inExif)),
            ...named(places).map((found) => listed(found.flatMap(({ values }) => values))),
        ];
        return all.filter(Boolean);
    }

    async function number(what: Known): Promise<number | undefined> {
        const places: Places = KNOWN[what];
        for (const { main, shot } of photo.exif) {
            const found = (await numberIn(shot, places.shot ?? 0)) ?? (await numberIn(main, places.main ?? 0));
            if (found !== undefined) return found;
        }
        const [found] = named(places).flat();
        return found && numberOf(found.values[0] ?? "");
    }

    return { texts, text: async (what) => (await texts(what))[0] ?? "", number, created, properties };
}

const listed = (texts: readonly string[]): string => Array.from(new Set(texts.filter(Boolean))).join(", ");

/** The number that a text in XMP says. A part of 1 is written as it is in EXIF: "1/250". */
function numberOf(text: string): number | undefined {
    const [above, below = 1] = text.split("/").map(Number);
    return text && Number.isFinite(above / below) ? above / below : undefined;
}
