// "Join…": videos or sounds one after another in one file, without loss when they are made in the same way.

import { format, ui, type Call, type Content, type Item, type Page, type View } from "glint";
import { ratioOf, type Clip } from "../ffmpeg/clip.ts";
import { codecFor, containerOf, typeAnew } from "../ffmpeg/containers.ts";
import { withEncoder } from "../ffmpeg/encoders.ts";
import type { Tell } from "../ffmpeg/run.ts";
import { piecesAnew, shapeOf } from "../making/anew.ts";
import { lengthOf } from "../making/parts.ts";
import { areAlike, copied, type Piece } from "../making/pieces.ts";
import { say } from "../words.ts";
import { closeWhenDone, doEach, nothingYet, openClips, placeFor, shownFailures, shownOutcome, write } from "./batch.ts";
import type { Failures, Outcome } from "./batch.ts";
import { chaptersNote, soundNote } from "./fields.ts";

/** How many can be encoded anew. All of them are open at once then, and each takes up to 200 MB of memory. */
const MOST_ANEW = 30;

interface State {
    /** In the order in which they come in the new file. */
    clips: Clip[];
    failures: Failures;
    /** Whether each file becomes a chapter. */
    hasChapters: boolean;
    outcome: Outcome;
}

export async function join(call: Call): Promise<View> {
    const { clips, failures } = await openClips(call);
    const videos = clips.filter(({ video }) => video).length;
    if (videos > 0 && videos < clips.length) throw new Error(say("Choose only videos or only sounds"));
    const hasChapters = clips.every(({ chapters }) => chapters.length === 0);
    const state: State = { clips, failures, hasChapters, outcome: nothingYet() };
    return () => view(state, call);
}

function view(state: State, call: Call): Page {
    const { clips, failures, hasChapters, outcome } = state;
    const pieces = piecesOf(state);
    const isTooMany = !areAlike(clips) && clips.length > MOST_ANEW;
    return ui.page(
        say("Join {n} files", { n: clips.length }),
        ui.tiles(clips, {
            picture: ({ file, video, seconds }) => file.picture(video && { at: Math.min(1, seconds / 2) }).fit(320),
            title: ({ file }) => file.name,
            detail: ({ seconds }) => format.duration(seconds),
            ratio: ratioOf(clips[0]),
            order: (clips) => void (state.clips = clips),
            item: ({ file }) => file,
            menu: [
                {
                    label: say("Leave it out"),
                    press: (clip) => void (state.clips = clips.filter((other) => other !== clip)),
                    icon: "list-x",
                    when: () => clips.length > 1,
                },
            ],
        }),
        ui.text(say("Together they are {time} long", { time: format.duration(lengthOf(pieces)) })),
        howJoined(clips),
        isTooMany && ui.note(say("At most {n} files that differ can be joined at once", { n: MOST_ANEW }), "bad"),
        ui.switch(say("A chapter for each file"), hasChapters, {
            id: "hasChapters",
            change: (hasChapters) => void (state.hasChapters = hasChapters),
        }),
        chaptersNote([pieces]),
        shownFailures(failures),
        shownOutcome(outcome),
        ui.button(say("Join"), () => joinAll(state, call), { main: true, off: isTooMany || clips.length < 2 }),
    );
}

/** Says what is done with the clips, so that they fit together, and what is lost by that. */
function howJoined(clips: readonly Clip[]): Content {
    if (areAlike(clips)) {
        return [ui.note(say("They fit together, so they are copied without loss")), soundNote(clips[0])];
    }
    const { video } = shapeOf(clips);
    if (!video) return ui.note(say("They differ, so they are encoded anew"));
    const size = `${video.width} × ${video.height}`;
    const rate = format.number(video.framesPerSecond, 2);
    const text = "They differ, so they are encoded anew. All become like the first: {size}, {rate} pictures a second";
    const hasSubtitles = clips.some(({ streams }) => streams.some(({ kind }) => kind === "subtitle"));
    return [
        ui.note(say(text, { size, rate })),
        hasSubtitles && ui.note(say("The subtitles can't come along then"), "warn"),
    ];
}

/** All clips as a whole, each with its chapters or as one. */
function piecesOf({ clips, hasChapters }: State): Piece[] {
    return clips.map((clip) => {
        const chapters = hasChapters ? [{ start: 0, end: clip.seconds, title: clip.file.stem }] : clip.chapters;
        return { clip: { ...clip, chapters }, from: 0, to: clip.seconds };
    });
}

async function joinAll(state: State, call: Call): Promise<void> {
    const { clips, outcome } = state;
    const pieces = piecesOf(state);
    const work = areAlike(clips) ? joinCopied : joinAnew;
    const job = { of: clips[0].file, seconds: lengthOf(pieces), work: (tell: Tell) => work(pieces, tell) };
    await doEach([job], outcome, call);
    closeWhenDone(outcome, call);
}

function joinCopied(pieces: readonly Piece[], tell: Tell): Promise<Item> {
    const [{ clip }] = pieces;
    const { file } = clip;
    return write(placeFor(file, say("{name} joined"), file.type), copied(pieces, containerOf(file.type)), tell);
}

function joinAnew(pieces: readonly Piece[], tell: Tell): Promise<Item> {
    const clips = pieces.map(({ clip }) => clip);
    const type = typeAnew(clips[0]);
    const to = containerOf(type);
    const shape = shapeOf(clips);
    const work = (encoder: string) => {
        const place = placeFor(clips[0].file, say("{name} joined"), type);
        return write(place, piecesAnew(pieces, shape, to, encoder), tell);
    };
    // Sounds need no encoder for a picture, and not every ffmpeg has one.
    return shape.video ? withEncoder(codecFor(shape.video, to), true, work) : work("");
}
