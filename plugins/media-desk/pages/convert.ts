// "Convert…": other types of files for videos and sounds.

import { store, ui, type Call, type Content, type Item, type Page, type Value, type View } from "glint";
import type { Clip, Stream } from "../ffmpeg/clip.ts";
import { CONTAINERS, fits, streamsFor } from "../ffmpeg/containers.ts";
import { withEncoder, type Quality } from "../ffmpeg/encoders.ts";
import type { Tell } from "../ffmpeg/run.ts";
import { converted, hindranceOf, movingGif, neededCodec, type Target } from "../making/convert.ts";
import { say } from "../words.ts";
import { closeWhenDone, doEach, nothingYet, openClips, placeFor, shownFailures, shownOutcome, write } from "./batch.ts";
import type { Failures, Outcome } from "./batch.ts";
import { qualityField, shortTable } from "./fields.ts";

/** What is kept for the next time. */
interface Settings {
    target: Target;
    quality: Quality;
    /** For a GIF. */
    width: number;
    framesPerSecond: number;
}

const USUAL: Settings = { target: "mp4", quality: "high", width: 480, framesPerSecond: 15 };

/** A GIF with more pictures than this is larger than most places take. */
const MANY_PICTURES = 450;

interface State {
    clips: Clip[];
    failures: Failures;
    settings: Settings;
    outcome: Outcome;
}

/** Where the settings are kept. Those for sounds alone are others than those for videos. */
const keyFor = (clips: readonly Clip[]) => (clips.some(({ video }) => video) ? "convert" : "convert sounds");

export async function convert(call: Call): Promise<View> {
    const { clips, failures } = await openClips(call);
    const key = keyFor(clips);
    const usual = key === "convert" ? USUAL : { ...USUAL, target: "mp3" as const };
    const settings: Settings = { ...usual, ...(await store.get(key)) };
    const state: State = { clips, failures, settings, outcome: nothingYet() };
    return () => view(state, call);
}

function view(state: State, call: Call): Page {
    const { clips, failures, settings, outcome } = state;
    const { target, quality } = settings;
    const count = clips.filter((clip) => !hindranceOf(clip, target)).length;
    return ui.page(
        clips.length > 1
            ? say("Convert {n} files", { n: clips.length })
            : say("Convert “{name}”", { name: clips[0].file }),
        ui.choice(say("Into"), target, targetsFor(clips), {
            id: "target",
            change: (target) => void (settings.target = target),
        }),
        target === "gif" ? gifFields(state) : qualityField(quality, (quality) => void (settings.quality = quality)),
        fatesTable(state),
        shownFailures(failures),
        shownOutcome(outcome),
        ui.button(say("Convert"), () => convertAll(state, call), { main: true, off: count === 0 }),
    );
}

function targetsFor(clips: readonly Clip[]): { value: Target; label: string }[] {
    const pictures: { value: Target; label: string }[] = [
        { value: "mp4", label: say("MP4, plays everywhere") },
        { value: "webm", label: say("WebM, for web pages") },
        { value: "mkv", label: say("MKV, takes all that is in a video") },
        { value: "mov", label: say("MOV, for Apple's programs") },
        { value: "gif", label: say("GIF, a picture that moves") },
    ];
    const sounds: { value: Target; label: string }[] = [
        { value: "mp3", label: say("MP3, plays everywhere") },
        { value: "m4a", label: say("M4A, smaller than MP3") },
        { value: "opus", label: say("Opus, the smallest") },
        { value: "flac", label: say("FLAC, without loss") },
        { value: "wav", label: say("WAV, without loss and large") },
    ];
    return clips.some(({ video }) => video) ? [...pictures, ...sounds] : sounds;
}

function gifFields({ clips, settings }: State): Content {
    const { width, framesPerSecond } = settings;
    const longest = Math.max(...clips.map(({ video, seconds }) => (video ? seconds : 0)));
    const pictures = Math.round(longest * framesPerSecond);
    const text =
        "That is a GIF of {n} pictures, which is very large. Cut the video first, if only a part of it matters";
    return [
        ui.columns(
            ui.number(say("Width"), width, {
                id: "width",
                min: 16,
                max: 3840,
                unit: "px",
                change: (width) => void (settings.width = width ?? USUAL.width),
            }),
            ui.number(say("Pictures a second"), framesPerSecond, {
                id: "framesPerSecond",
                min: 1,
                max: 50,
                change: (rate) => void (settings.framesPerSecond = rate ?? USUAL.framesPerSecond),
            }),
        ),
        pictures > MANY_PICTURES && ui.note(say(text, { n: pictures }), "warn"),
    ];
}

/** What becomes of each file. */
function fatesTable({ clips, settings }: State): Content {
    const { target } = settings;
    const fate = (kind: Stream["kind"]) => (clip: Clip) =>
        hindranceOf(clip, target) ? null : fateOf(clip, kind, target);
    const columns = [
        { title: say("File"), value: ({ file }: Clip) => file },
        { title: say("Length"), value: ({ seconds }: Clip) => ({ duration: seconds }) },
        { title: say("Picture"), value: fate("video") },
        { title: say("Sound"), value: fate("audio") },
        { title: say("Subtitles"), value: fate("subtitle") },
        { title: say("Left alone"), value: (clip: Clip) => hindranceOf(clip, target) },
    ];
    return shortTable(columns, clips);
}

/** What becomes of all streams of a kind that are in a clip. */
function fateOf(clip: Clip, kind: Stream["kind"], target: Target): Value {
    const streams = clip.streams.filter((stream) => stream.kind === kind);
    if (streams.length === 0) return null;
    // A GIF has nothing but pictures, which are always made anew.
    const to = target === "gif" ? undefined : CONTAINERS[target];
    const taken = to ? streamsFor(clip, to).filter((stream) => stream.kind === kind) : streams;
    if (taken.length === 0 || (!to && kind !== "video")) return { chip: say("Left out"), tone: "warn" };
    const isCopied = to !== undefined && taken.every((stream) => fits(stream, to));
    return isCopied ? { chip: say("Copied"), tone: "good" } : { chip: say("Converted"), tone: "info" };
}

async function convertAll({ clips, settings, outcome }: State, call: Call): Promise<void> {
    await store.set(keyFor(clips), settings);
    const jobs = clips
        .filter((clip) => !hindranceOf(clip, settings.target))
        .map((clip) => ({
            of: clip.file,
            seconds: lengthOf(clip, settings.target),
            work: (tell: Tell) => convertOne(clip, settings, tell),
        }));
    await doEach(jobs, outcome, call, settings);
    closeWhenDone(outcome, call);
}

/** How long a new file should become. A video's sound can end before its picture does, or the other way round. */
function lengthOf({ seconds, video, sounds }: Clip, target: Target): number {
    if (!video || (target !== "gif" && CONTAINERS[target].picture)) return seconds;
    return (target === "gif" ? video : sounds[0]).seconds ?? seconds;
}

function convertOne(clip: Clip, settings: Settings, tell: Tell): Promise<Item> {
    const { target, quality, width, framesPerSecond } = settings;
    const place = placeFor(clip.file, "{name}", target);
    if (target === "gif") return write(place, movingGif(clip, width, framesPerSecond), tell);
    const to = CONTAINERS[target];
    const codec = neededCodec(clip, to);
    if (!codec) return write(place, converted(clip, to, quality), tell);
    return withEncoder(codec, true, (encoder) => write(place, converted(clip, to, quality, encoder), tell));
}
