// Where a photo was taken.

import { numberIn, numbersIn, type Directory } from "./directories.ts";
import { exifText } from "./exif.ts";
import type { Said } from "./found.ts";
import type { Property } from "./xmp.ts";

export interface Place {
    /** Degrees to the north and to the east. */
    readonly latitude: number;
    readonly longitude: number;
}

/** The numbers of what EXIF says about it. */
export const PLACE = {
    latitudeSide: 1,
    latitude: 2,
    longitudeSide: 3,
    longitude: 4,
    heightSide: 5,
    height: 6,
    time: 7,
    speedUnit: 12,
    speed: 13,
    direction: 17,
    date: 29,
} as const;

/** The place that EXIF names, or else XMP. */
export async function placeOf({ exif }: Said, properties: readonly Property[]): Promise<Place | undefined> {
    for (const { place } of exif) {
        const latitude = await degreesIn(place, PLACE.latitude, PLACE.latitudeSide);
        const found = real(latitude, await degreesIn(place, PLACE.longitude, PLACE.longitudeSide));
        if (found) return found;
    }
    const inXmp = (...names: string[]) => {
        const [text = ""] = properties.flatMap(({ name, values }) => (names.includes(name) ? values : []));
        return degreesOf(text);
    };
    // Drones write it into their own part, and the one name with a letter too many is theirs.
    const latitude = inXmp("exif:GPSLatitude", "drone-dji:GpsLatitude");
    return real(latitude, inXmp("exif:GPSLongitude", "drone-dji:GpsLongitude", "drone-dji:GpsLongtitude"));
}

/** A phone that didn't know where it was can write zeros, or numbers that no place has. */
function real(latitude: number, longitude: number): Place | undefined {
    const isPlace = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0);
    return isPlace ? { latitude, longitude } : undefined;
}

/** Degrees, minutes and seconds, together with the side of the earth that another entry names. */
async function degreesIn(place: Directory | undefined, tag: number, sideTag: number): Promise<number> {
    const [degrees = NaN, minutes = 0, seconds = 0] = await numbersIn(place, tag, 3);
    return onSide(together(degrees, minutes, seconds), await exifText(place, sideTag));
}

/** The same from a text: "52,30.978N" as XMP has it, or "+52.5163". */
function degreesOf(text: string): number {
    const [degrees = NaN, minutes = 0, seconds = 0] = text
        .replace(/\s*[NSEW]$/i, "")
        .split(",")
        .map(Number);
    return onSide(together(degrees, minutes, seconds), text.at(-1) ?? "");
}

/** Some cameras write only the degrees, or no seconds, and 0 / 0 for the rest. */
const together = (degrees: number, minutes: number, seconds: number): number =>
    degrees + (minutes || 0) / 60 + (seconds || 0) / 3600;

const onSide = (degrees: number, side: string): number => (/^[SW]/i.test(side) ? -Math.abs(degrees) : degrees);

/** How far above the sea it was, in meters. */
export async function heightIn(place: Directory | undefined): Promise<number | undefined> {
    const height = await numberIn(place, PLACE.height);
    const isBelow = (await numberIn(place, PLACE.heightSide)) === 1;
    return height && isBelow ? -height : height;
}

/** The place as maps and other programs read it, with a point in any region. */
export const coordinates = ({ latitude, longitude }: Place, digits: number): string =>
    `${latitude.toFixed(digits)}, ${longitude.toFixed(digits)}`;

/** Where OpenStreetMap shows the place, with a sign on it. */
export function mapOf({ latitude, longitude }: Place): string {
    const [north, east] = [latitude.toFixed(6), longitude.toFixed(6)];
    return `https://www.openstreetmap.org/?mlat=${north}&mlon=${east}#map=16/${north}/${east}`;
}
