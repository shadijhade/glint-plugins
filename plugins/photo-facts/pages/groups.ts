// All that a photo says of itself, in groups and with plain names.

import { format } from "glint";
import { isKnown, type Answers } from "../photo/answers.ts";
import { cameraOf, lensOf } from "../photo/camera.ts";
import { isPlace } from "../photo/changes.ts";
import { numberIn, numbersIn, type Directory } from "../photo/directories.ts";
import { exifText, SHOT, SMALL } from "../photo/exif.ts";
import { lookOf, unreadSize, type Photo } from "../photo/photo.ts";
import { coordinates, heightIn, PLACE, placeOf } from "../photo/place.ts";
import { nameOfProfile } from "../photo/profile.ts";
import { takenOf, uprightSize } from "../photo/summary.ts";
import { clockTimeIn, longText } from "../photo/when.ts";
import type { Property } from "../photo/xmp.ts";
import { say, sizeText } from "../words.ts";
import { settingFacts } from "./settings.ts";

/** What a fact is about. */
export type Kind = "when" | "where" | "camera" | "settings" | "picture" | "words" | "others";

/** What isn't there is empty, 0 or `undefined`, and isn't shown. */
export type Fact = readonly [name: string, value: string | number | false | undefined | Date | Amount];

type Amount = { readonly size: number } | { readonly number: number };

export interface Group {
    readonly kind: Kind;
    readonly title: string;
    readonly facts: readonly Fact[];
}

/** The longest text that is shown whole. Some programs write pages of it. */
const LONGEST = 300;

/** What is said already in XMP: the coordinates, and the copies that Windows keeps of the stars and the keywords. */
const SAID = /^(?:exif:GPSL(?:at|ong)itude|MicrosoftPhoto:(?:Rating|LastKeyword\w+))$/;

/** The groups of a photo. One without facts isn't among them. */
export async function groupsOf(photo: Photo, answers: Answers): Promise<Group[]> {
    // What has no place of its own here. Programs write all of EXIF into XMP, too, and that is said already.
    const isSaid = (name: string) =>
        isKnown(name) || SAID.test(name) || (photo.exif.length > 0 && /^(?:exif|exifEX|tiff):/.test(name));
    const rest = answers.properties.filter(({ name }) => !isSaid(name));
    const groups: Group[] = [
        { kind: "when", title: say("When"), facts: await whenFacts(photo, answers) },
        { kind: "where", title: say("Where"), facts: await whereFacts(photo, answers, rest) },
        { kind: "camera", title: say("Camera"), facts: await cameraFacts(photo, answers) },
        { kind: "settings", title: say("Settings"), facts: await settingFacts(answers) },
        { kind: "picture", title: say("Picture"), facts: await pictureFacts(photo, answers) },
        { kind: "words", title: say("Words and people"), facts: await wordFacts(photo, answers) },
        { kind: "others", title: say("Also in the file"), facts: await otherFacts(photo, answers, rest) },
    ];
    return groups
        .map((group) => ({ ...group, facts: group.facts.filter(([, value]) => value) }))
        .filter(({ facts }) => facts.length);
}

async function whenFacts({ exif, changed }: Photo, answers: Answers): Promise<Fact[]> {
    const { created } = answers;
    const taken = await takenOf(answers);
    const zone = await answers.text("zone");
    const other = (text: string) => {
        const time = clockTimeIn(text);
        // Most cameras write the same one three times.
        const isOther = time !== undefined && Math.abs(time - (taken ?? 0)) >= 1000;
        return isOther ? longText(time) : "";
    };
    return [
        [say("Taken"), taken === undefined ? "" : longText(taken) + (zone && ` (UTC${zone})`)],
        [say("Made digital"), other(await answers.text("digitized"))],
        // Many programs write only a day into a PNG, in the order of their region: "5/3/26".
        [say("Created"), clockTimeIn(created) === undefined ? short(created) : other(created)],
        [say("Changed"), other(await answers.text("changed")) || changed],
        [say("Time by GPS"), await satelliteTime(placeIn(exif))],
    ];
}

const placeIn = (exif: Photo["exif"]): Directory | undefined => exif.find(({ place }) => place)?.place;

/** The time that came from the satellites. It is the same all over the world, so it is a real moment. */
async function satelliteTime(place: Directory | undefined): Promise<Date | undefined> {
    const [hours = NaN, minutes = 0, seconds = 0] = await numbersIn(place, PLACE.time, 3);
    const day = clockTimeIn(await exifText(place, PLACE.date)) ?? NaN;
    const time = day + ((hours * 60 + minutes) * 60 + seconds) * 1000;
    return Number.isFinite(time) ? new Date(time) : undefined;
}

async function whereFacts(photo: Photo, answers: Answers, rest: readonly Property[]): Promise<Fact[]> {
    const directory = placeIn(photo.exif);
    const place = await placeOf(photo, answers.properties);
    return [
        [say("Coordinates"), place && coordinates(place, 5)],
        [say("Height"), heightText(await heightIn(directory))],
        [say("Direction"), directionText(await numberIn(directory, PLACE.direction))],
        [say("Speed"), await speedText(directory)],
        [say("Location"), await answers.text("location")],
        [say("City"), await answers.text("city")],
        [say("Region"), await answers.text("region")],
        [say("Country"), await answers.text("country")],
        ...merged(rest.filter(({ name }) => isPlace(name))),
    ];
}

function heightText(height: number | undefined): string {
    if (height === undefined) return "";
    const n = Math.round(Math.abs(height));
    return height < 0 ? say("{n} m below the sea", { n }) : say("{n} m above the sea", { n });
}

function directionText(degrees: number | undefined): string {
    if (degrees === undefined) return "";
    const n = Math.round(degrees);
    const sides = [
        say("North ({n}°)", { n }),
        say("Northeast ({n}°)", { n }),
        say("East ({n}°)", { n }),
        say("Southeast ({n}°)", { n }),
        say("South ({n}°)", { n }),
        say("Southwest ({n}°)", { n }),
        say("West ({n}°)", { n }),
        say("Northwest ({n}°)", { n }),
    ];
    return sides[Math.round(degrees / 45) % 8];
}

async function speedText(place: Directory | undefined): Promise<string> {
    const speed = await numberIn(place, PLACE.speed);
    if (!speed) return "";
    const n = Math.round(speed);
    const unit = await exifText(place, PLACE.speedUnit);
    if (unit === "M") return say("{n} mph", { n });
    return unit === "N" ? say("{n} knots", { n }) : say("{n} km/h", { n });
}

async function cameraFacts(photo: Photo, answers: Answers): Promise<Fact[]> {
    return [
        [say("Camera"), await cameraOf(answers)],
        [say("Serial number"), await answers.text("serial")],
        [say("Owner"), await answers.text("owner")],
        [say("Lens"), await lensOf(photo, answers)],
        [say("Serial number of the lens"), await answers.text("lensSerial")],
        [say("Firmware"), await answers.text("firmware")],
        [say("Software"), await answers.text("software")],
        [say("Developed with"), await answers.text("developedWith")],
        [say("Edited with"), await answers.text("editedWith")],
        [say("Computer"), await answers.text("computer")],
    ];
}

async function pictureFacts(photo: Photo, answers: Answers): Promise<Fact[]> {
    const { format: name, profile, item } = photo;
    const size = await uprightSize(photo);
    const { orientation, isAdobeRgb } = await lookOf(photo);
    const millions = size ? (size.width * size.height) / 1e6 : 0;
    const n = Math.round((await answers.number("density")) ?? 0);
    const isPerCentimeter = (await answers.number("densityUnit")) === 3;
    const colors = profile?.length ? nameOfProfile(profile) : isAdobeRgb && "Adobe RGB";
    return [
        [say("Format"), name === "Raw" ? say("Raw ({type})", { type: item.type.toUpperCase() }) : name],
        [say("Pixels"), size && sizeText(size)],
        [say("Megapixels"), millions >= 0.1 ? { number: Math.round(millions * 10) / 10 } : ""],
        [say("Stored"), storedText(orientation)],
        [say("Colors"), colors],
        [say("Density"), n && (isPerCentimeter ? say("{n} dots per cm", { n }) : say("{n} dots per inch", { n }))],
    ];
}

/** How the picture lies in the file when it isn't upright there. It is turned by this number of EXIF when it is shown. */
const storedText = (orientation: number): string =>
    [
        "",
        say("Mirrored"),
        say("Upside down"),
        say("Upside down and mirrored"),
        say("On its side and mirrored"),
        say("On its side"),
        say("On its side and mirrored"),
        say("On its side"),
    ][orientation - 1];

async function wordFacts(photo: Photo, answers: Answers): Promise<Fact[]> {
    const rating = await answers.number("rating");
    return [
        [say("Title"), short(await answers.text("title"))],
        [say("Subject"), short(await answers.text("subject"))],
        [say("Description"), short(await answers.text("description"))],
        [say("Comment"), short(await answers.text("comment"))],
        // Windows writes them into EXIF with semicolons.
        [say("Keywords"), short((await answers.text("keywords")).replace(/;\s*/g, ", "))],
        [say("People"), short(await answers.text("people"))],
        [say("Author"), (await answers.text("author")) || (await answers.text("authorOfWindows"))],
        [say("Copyright"), short(await answers.text("copyright"))],
        [say("Edited by"), await answers.text("editor")],
        [say("Document"), short(await answers.text("document"))],
        [say("Rating"), rating && rating > 0 ? say("{n} of 5 stars", { n: rating }) : ""],
        ...photo.texts.map(([name, text]) => [name, short(text)] as const),
    ];
}

async function otherFacts(photo: Photo, answers: Answers, rest: readonly Property[]): Promise<Fact[]> {
    const { exif } = photo;
    const [small] = await Promise.all(exif.map(({ small }) => numberIn(small, SMALL.length)));
    const notes = exif.map(({ shot }) => shot?.entries.get(SHOT.notes)?.length).find(Boolean);
    const sized = (size: number | undefined) => (size ? { size } : "");
    return [
        [say("Small picture"), sized(small)],
        [say("Notes of the camera"), sized(notes)],
        [say("Number of the photo"), await answers.text("id")],
        [say("Name of the raw file"), await answers.text("rawName")],
        ...merged(rest.filter(({ name }) => !isPlace(name))),
        [say("Parts that can't be read here"), sized(unreadSize(photo))],
    ];
}

/** A value as Glint writes it on the page. */
export function valueText(value: Fact[1]): string {
    if (value instanceof Date) return format.date(value);
    if (typeof value !== "object") return String(value);
    return "size" in value ? format.size(value.size) : format.number(value.number);
}

/** Properties with names that a person can read. Those with the same name are one, as the steps of a history. */
function merged(properties: readonly Property[]): Fact[] {
    const found = Map.groupBy(properties, ({ name }) => name);
    return Array.from(found, ([name, same]) => [
        plainName(name),
        short(same.flatMap(({ values }) => values).join(", ")),
    ]);
}

/** `xmpMM:History/stEvt:softwareAgent` as "History, software agent". */
function plainName(name: string): string {
    const parts = name.split("/").map((part) => {
        const words = part.replace(/^.*:/, "").match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lo}+|\d+/gu) ?? [part];
        return words.map((word) => (/^\p{Lu}\p{Ll}/u.test(word) ? word.toLowerCase() : word)).join(" ");
    });
    const plain = parts.join(", ");
    return plain.slice(0, 1).toUpperCase() + plain.slice(1);
}

const short = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text);
