// What the tags of a file say, and what they tell about the one who made it.

import { say } from "../words.ts";
import type { Clip, Stream } from "./clip.ts";

/** What can be told about the one who made a file. */
export type Tale = "place" | "device" | "person" | "time";

export interface Tag {
    name: string;
    value: string | Date;
    tells?: Tale;
}

/** The usual tags: what they are called here, and what they tell. */
const KNOWN = new Map<string, readonly [name: string, tells?: Tale]>([
    ["title", ["Title"]],
    ["artist", ["Artist", "person"]],
    ["album_artist", ["Artist of the album", "person"]],
    ["composer", ["Composer", "person"]],
    ["author", ["Author", "person"]],
    ["copyright", ["Copyright", "person"]],
    ["album", ["Album"]],
    ["track", ["Number on the album"]],
    ["genre", ["Genre"]],
    ["comment", ["Comment"]],
    ["description", ["Description"]],
    ["date", ["Date", "time"]],
    ["creation_time", ["Made at", "time"]],
    ["creationdate", ["Made at", "time"]],
    ["location", ["Place", "place"]],
    ["location.iso6709", ["Place", "place"]],
    ["location.name", ["Place", "place"]],
    ["make", ["Maker of the device", "device"]],
    ["manufacturer", ["Maker of the device", "device"]],
    ["model", ["Device", "device"]],
    ["software", ["Program"]],
    ["firmware", ["Program"]],
    ["encoder", ["Program"]],
    ["timecode", ["Time code"]],
]);

/** What is written for programs. */
const TECHNICAL =
    /^(major_brand|minor_version|compatible_brands|handler_name|vendor_id|language|filename|mimetype|duration|bps|number_of_\w+|_statistics_\w+)$/;

/** What the tags of a clip and of its streams say to a person. The name of a stream isn't among them. */
export function tagsOf({ tags, streams }: Clip): Tag[] {
    const ofStreams = streams.filter(({ kind }) => kind !== "cover").flatMap(({ tags }) => Object.entries(tags));
    const found = new Map<string, Tag>();
    for (const [long, text] of [
        ...Object.entries(tags),
        ...ofStreams.filter(([name]) => !/^(title|encoder)$/i.test(name)),
    ]) {
        const name = shortName(long);
        if (TECHNICAL.test(name) || text === "") continue;
        const tag = tagOf(name, text);
        // Many are there more than once: in English besides, or for each stream.
        found.set(`${tag.name} ${tag.value}`, tag);
    }
    return [...found.values()];
}

/** What a tag is called without the maker of the phone and the language: `com.apple.quicktime.model`, `location-eng`. */
function shortName(name: string): string {
    return name
        .toLowerCase()
        .replace(/^com\.(apple\.quicktime|android)\./, "")
        .replace(/-[a-z]{3}$/, "");
}

function tagOf(name: string, text: string): Tag {
    const [known, tells] = KNOWN.get(name) ?? [];
    return { name: known ? say(known) : name, value: valueOf(text, tells), tells };
}

/** A place as maps take it, "52.5163, 13.3777", and a moment as the person's region writes it. All else stays as it is. */
function valueOf(text: string, tells?: Tale): string | Date {
    const [, latitude, longitude] = /^([+-]\d\d(?:\.\d+)?)([+-]\d{3}(?:\.\d+)?)/.exec(text) ?? [];
    if (tells === "place" && latitude) return `${Number(latitude)}, ${Number(longitude)}`;
    const moment = new Date(text);
    const isMoment = tells === "time" && /^\d{4}-\d\d-\d\dT/.test(text) && !Number.isNaN(moment.getTime());
    return isMoment ? moment : text;
}

/** Whether a stream is what a camera writes all along: where it is, how it moves. DJI's stands among the subtitles. */
export function isOfCamera({ kind, codec, tags }: Stream): boolean {
    if (kind === "subtitle") return /DJI/.test(tags.handler_name ?? "");
    return kind === "data" && /^(gpmd|mebx|camm|rtmd|djmd|dbgi)$/.test(codec);
}
