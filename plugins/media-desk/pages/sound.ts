// "Sound…": takes the sound out of a video or away from it, puts another one in, makes it as loud as others, or moves it.

import { store, ui, type Call, type Content, type Page, type View } from "glint";
import type { Clip, Sound } from "../ffmpeg/clip.ts";
import { containerOf, typeAnew } from "../ffmpeg/containers.ts";
import { codecName, languageName, layoutName } from "../ffmpeg/names.ts";
import type { Command } from "../ffmpeg/run.ts";
import { leveled } from "../making/loudness.ts";
import { dubbed, shifted, silenced, takenOut, typeFor } from "../making/sound.ts";
import { say } from "../words.ts";
import { closeWhenDone, doEach, nothingYet, openClips, placeFor, shownFailures, shownOutcome, write } from "./batch.ts";
import type { Failures, Job, Outcome } from "./batch.ts";
import { shortTable } from "./fields.ts";

/** What can be done with a sound. */
const DEEDS = ["take", "remove", "add", "level", "shift"] as const;
type Deed = (typeof DEEDS)[number];

/** What each of them is called, and what the main button says then. */
const LABELS: Record<Deed, { choice: string; button: string }> = {
    take: { choice: "Take it out, into a file of its own", button: "Take out" },
    remove: { choice: "Take it away from the video", button: "Take away" },
    add: { choice: "Put another one in", button: "Put in" },
    level: { choice: "Make it as loud as others", button: "Make as loud" },
    shift: { choice: "Let it begin later or earlier", button: "Move" },
};

/** What is kept for the next time. */
interface Settings {
    /** Whether a sound that is taken out becomes an MP3. */
    isMp3: boolean;
    /** Whether a video's own sound can still be heard when another one is put in. */
    isMixed: boolean;
    /** How loud the other one is, in percent. */
    volume: number;
    isRepeated: boolean;
    /** How loud all is to be, in LUFS. */
    loudness: number;
}

const USUAL: Settings = { isMp3: false, isMixed: false, volume: 100, isRepeated: true, loudness: -14 };

const KEY = "sound";

/** One of the sounds that are in a video. */
interface Track {
    clip: Clip;
    sound: Sound;
}

interface State {
    videos: Clip[];
    /** The files with nothing but a sound. */
    songs: Clip[];
    failures: Failures;
    deed: Deed;
    settings: Settings;
    /** All sounds of the videos, and those that are to be taken out. */
    tracks: Track[];
    ticked: Track[];
    /** The one that is put into the videos. */
    song?: Clip;
    /** By how many seconds the sound is to begin later. */
    later: number;
    outcome: Outcome;
}

export async function sound(call: Call): Promise<View> {
    const { clips, failures } = await openClips(call);
    const videos = clips.filter(({ video }) => video);
    const songs = clips.filter(({ video }) => !video);
    const tracks = videos.flatMap((clip) => clip.sounds.map((sound) => ({ clip, sound })));
    const state: State = {
        videos,
        songs,
        failures,
        deed: videos.length === 0 ? "level" : songs.length === 0 ? "take" : "add",
        settings: { ...USUAL, ...(await store.get(KEY)) },
        tracks,
        ticked: tracks,
        song: songs[0],
        later: 0,
        outcome: nothingYet(),
    };
    return () => view(state, call);
}

function view(state: State, call: Call): Page {
    const { videos, songs, tracks, failures, deed, outcome } = state;
    const clips = [...videos, ...songs];
    const title =
        clips.length > 1
            ? say("The sound of {n} files", { n: clips.length })
            : say("The sound of “{name}”", { name: clips[0].file });
    if (tracks.length === 0 && songs.length === 0) {
        return ui.page(title, ui.note(noSound(videos)), shownFailures(failures));
    }
    return ui.page(
        title,
        videos.length > 0 &&
            ui.choice(
                say("Do this"),
                deed,
                DEEDS.map((value) => ({ value, label: say(LABELS[value].choice) })),
                { id: "deed", change: (deed) => void (state.deed = deed) },
            ),
        fieldsFor(state),
        shownFailures(failures),
        shownOutcome(outcome),
        ui.button(say(LABELS[deed].button), () => work(state, call), {
            main: true,
            off: jobsFor(state).length === 0,
        }),
    );
}

/** What is said of `videos` that all have none. */
const noSound = (videos: Clip[]): string =>
    say("There is no sound in them. To put one in, choose them together with a file of sound, and then this command", {
        n: videos.length,
    });

function fieldsFor(state: State): Content {
    const { deed, settings, later } = state;
    switch (deed) {
        case "take":
            return takeFields(state);
        case "remove":
            return ui.note(say("All else is copied as it is"));
        case "add":
            return addFields(state);
        case "level":
            return loudnessField(settings);
        case "shift":
            return ui.number(say("Later by"), later, {
                id: "later",
                min: -60,
                max: 60,
                unit: say("s"),
                hint: say("With a number below 0, it begins earlier"),
                change: (later) => void (state.later = later ?? 0),
            });
    }
}

function takeFields(state: State): Content {
    const { settings, tracks, ticked } = state;
    return [
        ui.choice(
            say("Kind of file"),
            settings.isMp3 ? "mp3" : "copy",
            [
                { value: "copy", label: say("As it is, without loss") },
                { value: "mp3", label: say("MP3") },
            ],
            { id: "kind", change: (kind) => void (settings.isMp3 = kind === "mp3") },
        ),
        shortTable(
            [
                { title: say("File"), value: ({ clip }) => clip.file },
                { title: say("Kind"), value: ({ sound }) => codecName(sound.codec) },
                { title: say("Speakers"), value: ({ sound }) => layoutName(sound) },
                { title: say("Language"), value: ({ sound }) => languageName(sound.tags.language) },
                { title: say("Name"), value: ({ sound }) => sound.tags.title },
            ],
            tracks,
            { pick: "many", picked: ticked, change: (picked) => void (state.ticked = picked) },
        ),
    ];
}

function addFields(state: State): Content {
    const { songs, song, settings } = state;
    if (!song) return ui.note(say("Choose the video and the other sound together, and then this command"));
    const { isMixed, volume, isRepeated } = settings;
    return [
        songs.length > 1 &&
            ui.choice(
                say("Sound"),
                songs.indexOf(song),
                songs.map(({ file }, number) => ({ value: number, label: file.name })),
                { id: "song", change: (number) => void (state.song = songs[number]) },
            ),
        ui.choice(
            say("Its own sound"),
            isMixed ? "mixed" : "gone",
            [
                { value: "gone", label: say("Is replaced") },
                { value: "mixed", label: say("Can still be heard") },
            ],
            { id: "own", change: (own) => void (settings.isMixed = own === "mixed") },
        ),
        ui.slider(say("How loud the other one is"), volume, {
            id: "volume",
            max: 200,
            step: 5,
            unit: "%",
            change: (volume) => void (settings.volume = volume),
        }),
        ui.switch(say("Again from its beginning until the video ends"), isRepeated, {
            id: "isRepeated",
            change: (isRepeated) => void (settings.isRepeated = isRepeated),
        }),
    ];
}

function loudnessField(settings: Settings): Content {
    const of = [
        { value: -14, label: say("Music on the internet, {number} LUFS", { number: -14 }) },
        { value: -16, label: say("Podcasts, {number} LUFS", { number: -16 }) },
        { value: -23, label: say("Television, {number} LUFS", { number: -23 }) },
    ];
    return ui.choice(say("As loud as"), settings.loudness, of, {
        id: "loudness",
        hint: say("All of it is made louder or quieter by the same. It is encoded anew, and the picture isn't"),
        change: (loudness) => void (settings.loudness = loudness),
    });
}

async function work(state: State, call: Call): Promise<void> {
    const { deed, settings, ticked, song, later, outcome } = state;
    await store.set(KEY, settings);
    const which = ticked.map(({ sound }) => sound.index);
    await doEach(jobsFor(state), outcome, call, { deed, ...settings, which, song: song?.file.path, later });
    closeWhenDone(outcome, call);
}

/** What the main button does. It is nothing as long as something is missing for that. */
function jobsFor({ videos, songs, deed, settings, ticked, song, later }: State): Job[] {
    const heard = videos.filter(({ sounds }) => sounds.length > 0);
    switch (deed) {
        case "take":
            return ticked.map(({ clip, sound }) => {
                const type = settings.isMp3 ? "mp3" : typeFor(sound);
                return jobOf(clip, nameOf(clip, sound), type, () => takenOut(clip, sound, type), sound.seconds);
            });
        case "remove":
            return heard.map((clip) =>
                jobOf(clip, say("{name} silent"), clip.file.type, () => silenced(clip), clip.video?.seconds),
            );
        case "add": {
            if (!song) return [];
            const dubbing = { ...settings, volume: settings.volume / 100 };
            return videos.map((clip) =>
                jobOf(clip, say("{name} new sound"), clip.file.type, () => dubbed(clip, song, dubbing)),
            );
        }
        case "level":
            return [...heard, ...songs].map((clip) => {
                const type = clip.video ? clip.file.type : typeAnew(clip);
                return jobOf(clip, say("{name} level"), type, () =>
                    leveled(clip, containerOf(type), settings.loudness),
                );
            });
        case "shift":
            if (later === 0) return [];
            return heard.map((clip) =>
                jobOf(clip, say("{name} moved sound"), clip.file.type, () => shifted(clip, later)),
            );
    }
}

/** What no file can have in its name. */
const FORBIDDEN = /[\s\\/:*?"<>|\p{Cc}]+/gu;

/**
 * A sound's file is called as the video. If there are several, the language or the number tells them apart. In place of
 * a language, any text can stand in a file.
 */
function nameOf({ sounds }: Clip, sound: Sound): string {
    if (sounds.length === 1) return "{name}";
    const told = languageName(sound.tags.language)?.replace(FORBIDDEN, " ") ?? "";
    const [language = ""] = /\S.{0,39}/u.exec(told) ?? [];
    return `{name} ${language.trimEnd() || sounds.indexOf(sound) + 1}`;
}

function jobOf(
    clip: Clip,
    name: string,
    type: string,
    commandOf: () => Command | Promise<Command>,
    seconds = clip.seconds,
): Job {
    return {
        of: clip.file,
        seconds,
        work: async (tell) => write(placeFor(clip.file, name, type), await commandOf(), tell),
    };
}
