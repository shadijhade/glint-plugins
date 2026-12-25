// How loud a sound is along its time, as a picture.

import { Exited, pictureOf, run, type Picture } from "glint";
import type { Clip } from "./clip.ts";

const WIDTH = 1600;
const HEIGHT = 200;

/** The waves of a sound. It is read to its end for that. ffmpeg draws none when it is broken, or over in a moment. */
export async function wavesOf({ file, sounds }: Clip): Promise<Picture | undefined> {
    const [{ index }] = sounds;
    const waves = `[0:${index}]aformat=channel_layouts=mono,showwavespic=s=${WIDTH}x${HEIGHT}:colors=#3b82f6`;
    const out = ["-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"];
    const args = ["-nostdin", "-loglevel", "error", "-i", file.path, "-lavfi", waves, ...out];
    try {
        const { bytes } = await run("ffmpeg", args);
        return bytes.length > 0 ? pictureOf(bytes) : undefined;
    } catch (error) {
        if (error instanceof Exited) return undefined;
        throw error;
    }
}

/** The `waves` with all pale but what is between two moments, each from 0 to 1. */
export function shownPart(waves: Picture, from: number, to: number): Picture {
    const [left, right] = [Math.floor(from * WIDTH), Math.ceil(to * WIDTH)];
    const ground = new TextEncoder().encode(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"/>`,
    );
    const part = waves.crop(left, 0, right - left, HEIGHT);
    return pictureOf(ground).put(waves, 0, 0, 30).put(part, left, 0);
}
