// Makes sounds as loud as others are, in the two steps of EBU R 128: all of a sound is measured first, and then changed.

import { run } from "glint";
import type { Clip, Sound } from "../ffmpeg/clip.ts";
import { streamArgs, type Container } from "../ffmpeg/containers.ts";
import type { Command } from "../ffmpeg/run.ts";
import { soundOptions } from "../ffmpeg/sounds.ts";
import { say } from "../words.ts";

/** What ffmpeg says of a sound: how loud it is in LUFS, its peak in dB, how far quiet and loud parts are apart. */
interface Measured {
    input_i: string;
    input_tp: string;
    input_lra: string;
    input_thresh: string;
}

/** The highest peak, in dB. A codec can make it a little higher. */
const PEAK = -1.5;

/** How far quiet and loud parts may be apart, in LU. ffmpeg takes no more than the second. */
const RANGE = { usual: 11, most: 20 };

/** Makes all sounds of a clip as loud as `loudness` says, in LUFS. */
export async function leveled(clip: Clip, to: Container, loudness: number): Promise<Command> {
    const { file, sounds } = clip;
    const filters = new Map<Sound, string>();
    for (const sound of sounds) {
        const measured = await measure(clip, sound, loudness);
        // Silence can't be made louder.
        if (measured.input_i !== "-inf") filters.set(sound, filterFor(measured, loudness, sound));
    }
    if (filters.size === 0) throw new Error(say("There is only silence in it"));
    const streams = streamArgs(clip, to, {
        sound: (sound) => ({ filter: filters.get(sound) ?? "anull", ...soundOptions(to.sound[1], sound, "high") }),
    });
    return { args: ["-i", file.path, ...streams] };
}

async function measure({ file }: Clip, { index }: Sound, loudness: number): Promise<Measured> {
    const filter = `loudnorm=I=${loudness}:TP=${PEAK}:LRA=${RANGE.usual}:print_format=json`;
    const what = ["-i", file.path, "-map", `0:${index}`, "-af", filter, "-f", "null", "-"];
    const { errors } = await run("ffmpeg", ["-nostdin", "-hide_banner", "-nostats", ...what]);
    return JSON.parse(errors.slice(errors.lastIndexOf("{"), errors.lastIndexOf("}") + 1));
}

/** The filter that changes a sound by one amount from its beginning to its end, unless its peaks are too high for that. */
function filterFor(measured: Measured, loudness: number, { samplesPerSecond }: Sound): string {
    const { input_i, input_tp, input_lra, input_thresh } = measured;
    const range = Math.min(RANGE.most, Math.max(RANGE.usual, Number(input_lra)));
    const was = `measured_I=${input_i}:measured_TP=${input_tp}:measured_LRA=${input_lra}:measured_thresh=${input_thresh}`;
    // The first filter gives four times as many samples as there were.
    return `loudnorm=I=${loudness}:TP=${PEAK}:LRA=${range}:${was}:linear=true,aresample=${samplesPerSecond}`;
}
