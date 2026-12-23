// What is done with the pictures of a video before they are encoded.

import type { Video } from "./clip.ts";
import { encodingOptions, type Aim } from "./encoders.ts";
import type { Options } from "./run.ts";

/** Makes light that is meant for an HDR screen look right on others. */
const FOR_ALL_SCREENS =
    "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0," +
    "zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

/** What makes of a `video` one of an `encoder`. The short side of its picture gets no longer than `side`. */
export function pictureOptions(video: Video, encoder: string, aim: Aim, side?: number): Options {
    const isDeep = keepsDepth(video, encoder);
    return { filter: filterFor(video, isDeep, side), ...encodingOptions(encoder, aim, isDeep) };
}

/** The short side of a picture. It is what people mean by "1080p", also with a video that stands upright. */
export function sideOf({ width, height }: Video): number {
    return Math.min(width, height);
}

/** Whether colors keep more than 8 bits. Few devices can play an H.264 that has them. */
export function keepsDepth({ bits }: Video, encoder: string): boolean {
    return bits > 8 && !/264/.test(encoder);
}

/** The filter that makes the pictures of a `video` right for an encoder. HDR needs one that `isDeep`. */
export function filterFor(video: Video, isDeep: boolean, side = sideOf(video)): string {
    // Both sides have to be even.
    const smaller = video.width < video.height ? `scale=${side}:-2` : `scale=-2:${side}`;
    const filters = [
        // Its lines are of two moments in turn, which shows as combs where something moves.
        video.isInterlaced && "bwdif=mode=send_frame:deint=interlaced",
        side < sideOf(video) ? smaller : "crop=trunc(iw/2)*2:trunc(ih/2)*2",
        video.hdr && !isDeep && FOR_ALL_SCREENS,
    ];
    return filters.filter((filter) => filter !== false && filter !== undefined).join(",");
}

/** The filter that makes a moving GIF. It has 256 colors at most, which are chosen for what moves in it. */
export function gifFilter(video: Video, width: number, framesPerSecond: number): string {
    // Its pixels are as wide as they are high. Those of a DVD aren't, so both sides go by the size as it is seen.
    const wide = Math.min(width, video.width);
    const high = Math.round((video.height * wide) / video.width);
    const small = `fps=${framesPerSecond},scale=${wide}:${high}:flags=lanczos,split[a][b]`;
    const colors = "[a]palettegen=stats_mode=diff[colors];[b][colors]paletteuse=dither=sierra2_4a";
    return `${filterFor(video, false)},${small};${colors}`;
}
