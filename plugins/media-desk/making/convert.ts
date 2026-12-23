// Makes another type of file of a video or a sound. What the new type can have as it is, is copied.

import type { Clip } from "../ffmpeg/clip.ts";
import { codecFor, CONTAINERS, fits, streamArgs, streamsFor, type Container, type Type } from "../ffmpeg/containers.ts";
import type { Codec, Quality } from "../ffmpeg/encoders.ts";
import { gifFilter, pictureOptions } from "../ffmpeg/pictures.ts";
import type { Command } from "../ffmpeg/run.ts";
import { soundOptions } from "../ffmpeg/sounds.ts";
import { say } from "../words.ts";

/** What a clip can become. */
export type Target = Type | "gif";

/** The codec with which the picture of a clip has to be encoded anew for this container, if that is so. */
export function neededCodec({ video }: Clip, to: Container): Codec | undefined {
    return video && to.picture && !fits(video, to) ? codecFor(video, to) : undefined;
}

/** Makes a clip fit into this container. An `encoder` makes its picture anew. Without one, that is copied. */
export function converted(clip: Clip, to: Container, quality: Quality, encoder?: string): Command {
    const streams = streamArgs(clip, to, {
        picture: (video) => (encoder ? pictureOptions(video, encoder, { quality }) : { c: "copy" }),
        sound: (sound) => (fits(sound, to) ? { c: "copy" } : soundOptions(to.sound[1], sound, quality)),
    });
    // Old files don't say when a picture is to be seen, which others need. ffmpeg can add that.
    const input = ["-fflags", "+genpts", "-i", clip.file.path, "-map_metadata", `0:${clip.tagsAt}`];
    return { args: [...input, ...streams] };
}

/** Makes a picture that moves, without sound, over and over again. */
export function movingGif(clip: Clip, width: number, framesPerSecond: number): Command {
    const { file, video } = clip;
    if (!video) throw new TypeError("A GIF needs a picture");
    const filter = gifFilter(video, width, framesPerSecond);
    return { args: ["-i", file.path, "-map", `0:${video.index}`, "-vf", filter, "-loop", "0"] };
}

/** Why nothing is made of a clip, if that is so. */
export function hindranceOf(clip: Clip, target: Target): string | undefined {
    const to = target === "gif" ? undefined : CONTAINERS[target];
    if (!clip.video && (!to || to.picture)) return say("There is no picture in it");
    if (!to) return undefined;
    if (!to.picture && clip.sounds.length === 0) return say("There is no sound in it");
    const isOne = clip.file.type === target && streamsFor(clip, to).every((stream) => fits(stream, to));
    return isOne ? say("It is one already") : undefined;
}
