// Copies a file without what tells about the one who made it.

import type { Clip, Stream } from "../ffmpeg/clip.ts";
import { containerOf, streamArgs, streamsFor } from "../ffmpeg/containers.ts";
import type { Command } from "../ffmpeg/run.ts";
import { takenAlong } from "../ffmpeg/sounds.ts";
import { isOfCamera } from "../ffmpeg/tags.ts";

/** The tags without which one couldn't tell sounds and subtitles apart, or couldn't have fonts at all. */
const NEEDED: Record<Stream["kind"], readonly string[]> = {
    video: ["language"],
    audio: ["language", "title"],
    subtitle: ["language", "title"],
    attachment: ["filename", "mimetype"],
    cover: [],
    data: [],
};

/** Copies a clip without its tags and without what its camera wrote besides. Languages and chapters stay. */
export function untagged(whole: Clip): Command {
    const { file, tagsAt } = whole;
    const to = containerOf(file.type);
    const clip = { ...whole, streams: whole.streams.filter((stream) => !isOfCamera(stream)) };
    const needed = streamsFor(clip, to).flatMap(({ kind, tags }, number) => {
        // The tags of an Ogg's stream are those of all of it.
        const names = tagsAt === "g" ? NEEDED[kind].filter((name) => tags[name]) : [];
        return names.flatMap((name) => [`-metadata:s:${number}`, `${name}=${tags[name]}`]);
    });
    const without = ["-map_metadata:g", "-1", "-map_metadata:s", "-1"];
    const streams = streamArgs(clip, to, { sound: (sound) => takenAlong(sound, file.type) });
    // With the last option, ffmpeg doesn't write its own name into the file.
    return { args: ["-i", file.path, ...without, ...streams, ...needed, "-fflags", "+bitexact"] };
}
