// "Cut…": parts of a video or of a sound, in one file or each in its own, without loss or exactly where they are set.

import { format, ui, type Call, type Column, type Content, type Item, type Page, type Picture, type View } from "glint";
import { ratioOf, type Clip } from "../ffmpeg/clip.ts";
import { codecFor, containerOf, typeAnew } from "../ffmpeg/containers.ts";
import { withEncoder } from "../ffmpeg/encoders.ts";
import { findsKeys, keyFrom, keyUntil, type Key } from "../ffmpeg/keys.ts";
import { BROKEN, type Tell } from "../ffmpeg/run.ts";
import { shownPart, wavesOf } from "../ffmpeg/waves.ts";
import { hasIndex, pieceAnew, piecesAnew, shapeOf } from "../making/anew.ts";
import { lengthOf, moved, restOf, type Part } from "../making/parts.ts";
import { copied, type Piece } from "../making/pieces.ts";
import { say } from "../words.ts";
import { closeWhenDone, doEach, nothingYet, openClips, placeFor, shownOutcome, write, type Outcome } from "./batch.ts";
import { chaptersNote, soundNote } from "./fields.ts";
import { secondIn, timeText } from "./times.ts";

/** How many pictures there are along a video: one row of them. */
const PICTURES = 5;

interface State {
    clip: Clip;
    /** How loud a sound is along its time. */
    waves?: Picture;
    parts: Part[];
    /** The number of the part that the fields are for. */
    current: number;
    /** The moment of the picture that is ticked among those along the video. */
    moment?: number;
    /** What the person keeps: the parts in one file, each in its own, or all but them. */
    keeps: "one" | "each" | "rest";
    how: "copied" | "anew";
    /** What each part that is kept begins with when nothing is encoded anew. */
    begins: Key[];
    outcome: Outcome;
}

/** Where a part begins that has no picture with which it could. */
const NEVER: Key = { at: Infinity, from: Infinity };

export async function cut(call: Call): Promise<View> {
    if (call.items.length > 1) throw new Error(say("Choose only one file to cut"));
    const [clip] = (await openClips(call)).clips;
    if (clip.seconds === 0) throw new Error(say(BROKEN));
    const parts = [{ from: 0, to: clip.seconds }];
    const begins = [{ at: 0, from: 0 }];
    const how = findsKeys(clip) ? "copied" : "anew";
    const state: State = { clip, parts, current: 0, keeps: "one", how, begins, outcome: nothingYet() };
    if (!clip.video) {
        await call.progress(say("Listens to it"));
        state.waves = await wavesOf(clip);
    }
    return () => view(state, call);
}

function view(state: State, call: Call): Page {
    const { clip, waves, parts, current } = state;
    const { from, to } = parts[current];
    const pieces = piecesOf(state);
    const isWhole = pieces.length === 1 && lengthOf(pieces) >= clip.seconds;
    return ui.page(
        say("Cut “{name}”", { name: clip.file }),
        clip.video && overview(state),
        waves && ui.picture(shownPart(waves, from / clip.seconds, to / clip.seconds), say("How loud it is")),
        ui.columns(endFields(state, "from"), endFields(state, "to")),
        parts.length > 1 && partsTable(state),
        keepsField(state),
        clip.video && howField(state),
        clip.video && truth(state),
        chaptersNote(filesOf(state)),
        ui.button(say("Another part"), () => change(state, () => addPart(state))),
        parts.length > 1 && ui.button(say("Remove this part"), () => change(state, () => removePart(state, current))),
        shownOutcome(state.outcome),
        ui.button(say("Cut"), () => cutAll(state, call), { main: true, off: pieces.length === 0 || isWhole }),
    );
}

/** Pictures along a video. The part can begin and end at each of them. */
function overview(state: State): Content {
    const { clip, moment } = state;
    // Not the first picture of all: it mostly is a black one.
    const moments = Array.from({ length: PICTURES }, (_, number) => ((number + 0.5) * clip.seconds) / PICTURES);
    const move = (end: keyof Part, second: number) => change(state, () => moveTo(state, end, second));
    return [
        ui.tiles(moments, {
            picture: (at) => clip.file.picture({ at }).fit(320),
            title: timeText,
            ratio: ratioOf(clip),
            pick: "one",
            picked: moments.filter((at) => at === moment),
            change: ([at]) => void (state.moment = at),
            menu: [
                { label: say("Begin here"), press: (at) => move("from", at), icon: "arrow-right-from-line" },
                { label: say("End here"), press: (at) => move("to", at), icon: "arrow-right-to-line" },
            ],
        }),
        ui.button(say("Begin here"), () => move("from", moment ?? 0), { off: moment === undefined }),
        ui.button(say("End here"), () => move("to", moment ?? 0), { off: moment === undefined }),
    ];
}

/** The picture at one end of the part, and the fields that move this end. */
function endFields(state: State, end: keyof Part): Content {
    const { file, video, seconds } = state.clip;
    const at = state.parts[state.current][end];
    const step = video ? 1 / (video.framesPerSecond || 25) : 0.1;
    const move = (second: number) => change(state, () => moveTo(state, end, second));
    const isBegin = end === "from";
    // The last picture of a part is the one before its end.
    const picture = file.picture({ at: isBegin ? at : Math.max(0, at - step) }).fit(640);
    return [
        video && ui.picture(picture, isBegin ? say("The first picture") : say("The last picture")),
        ui.slider(isBegin ? say("Begins") : say("Ends"), at, {
            id: end,
            max: seconds,
            step: 0.1,
            unit: say("s"),
            change: move,
        }),
        ui.input(say("Time"), timeText(at), { id: `${end} time`, change: (text) => move(secondIn(text)) }),
        ui.button(isBegin ? say("Begin earlier") : say("End earlier"), () => move(at - step)),
        ui.button(isBegin ? say("Begin later") : say("End later"), () => move(at + step)),
    ];
}

function partsTable(state: State): Content {
    const { clip, parts, current, keeps, how, begins } = state;
    const columns: Column<Part>[] = [
        { title: say("Part"), value: (part) => parts.indexOf(part) + 1 },
        { title: say("Begins"), value: ({ from }) => timeText(from) },
        { title: say("Ends"), value: ({ to }) => timeText(to) },
        { title: say("Length"), value: ({ from, to }) => timeText(to - from) },
    ];
    if (clip.video && how === "copied" && keeps !== "rest") {
        columns.push({ title: say("Really begins"), value: (part) => timeText(begins[parts.indexOf(part)].at) });
    }
    return ui.table(columns, parts, {
        // Rows that change lose their tick, unless it is another table.
        id: JSON.stringify(parts),
        pick: "one",
        picked: [parts[current]],
        change: ([part = parts[current]]) => void (state.current = parts.indexOf(part)),
        menu: [
            {
                label: say("Remove this part"),
                press: (part) => change(state, () => removePart(state, parts.indexOf(part))),
                icon: "trash",
            },
        ],
    });
}

function keepsField(state: State): Content {
    const isOne = state.parts.length === 1;
    const of = [
        { value: "one" as const, label: isOne ? say("This part") : say("These parts, in one file") },
        { value: "each" as const, label: say("These parts, each in its own file") },
        { value: "rest" as const, label: isOne ? say("All but this part") : say("All but these parts") },
    ];
    return ui.choice(
        say("Keep"),
        state.keeps,
        of.filter(({ value }) => !isOne || value !== "each"),
        { id: "keeps", change: (keeps) => change(state, () => (state.keeps = keeps)) },
    );
}

function howField(state: State): Content {
    const { clip, how } = state;
    const of = [
        ...(findsKeys(clip) ? [{ value: "copied" as const, label: say("Without loss") }] : []),
        { value: "anew" as const, label: say("Exactly") },
    ];
    const isCopied = how === "copied";
    const hint = isCopied ? say("The picture is copied as it is, which takes a moment") : say("It is encoded anew");
    return [
        ui.choice(say("How"), how, of, { id: "how", hint, change: (how) => void (state.how = how) }),
        isCopied && soundNote(clip),
    ];
}

/** What the person has to know of what comes out of a video. */
function truth(state: State): Content {
    const { clip, keeps, how, begins } = state;
    const parts = kept(state);
    if (how === "anew") {
        const isLost = parts.length > 1 && keeps !== "each" && clip.streams.some(({ kind }) => kind === "subtitle");
        return isLost && ui.note(say("The subtitles can't come along when several parts become one file"), "warn");
    }
    const off = parts.reduce((sum, { from, to }, number) => sum + Math.abs(Math.min(begins[number].at, to) - from), 0);
    if (off < 0.05) return undefined;
    const seconds = format.number(off, 1);
    if (keeps === "rest") {
        const text = "Without loss, a video can only begin with certain pictures. {seconds} s more are left out";
        return ui.note(say(text, { seconds }));
    }
    const text =
        parts.length > 1
            ? "Without loss, a video can only begin with certain pictures. {seconds} s more are in it"
            : "Without loss, a video can only begin with certain pictures. This one begins at {time}, {seconds} s earlier";
    return [
        ui.note(say(text, { seconds, time: timeText(begins[0].at) })),
        ui.button(say("Begin at the next lossless point"), () => change(state, () => moveToNextKey(state))),
    ];
}

/** What of the clip is to be in the new files. */
function kept({ clip, parts, keeps }: State): Part[] {
    return keeps === "rest" ? restOf(parts, clip.seconds) : parts;
}

/** What is kept, as ffmpeg has to cut it. */
function piecesOf(state: State): Piece[] {
    const { clip, how, begins } = state;
    return kept(state)
        .map((part, number) => ({ clip, ...part, ...(how === "copied" && begins[number]) }))
        .filter(({ from, to }) => from < to);
}

/** The pieces that each new file is made of. */
function filesOf(state: State): Piece[][] {
    const pieces = piecesOf(state);
    return state.keeps === "each" ? pieces.map((piece) => [piece]) : [pieces];
}

/** Does `act`, and finds what the parts begin with then. */
async function change(state: State, act: () => unknown): Promise<void> {
    await act();
    const { clip, keeps } = state;
    const beginOf = async ({ from }: Part) => {
        if (!clip.video || from === 0) return { at: from, from };
        // What the person leaves out has to be out as a whole.
        return keeps === "rest" ? ((await keyFrom(clip, from)) ?? NEVER) : keyUntil(clip, from);
    };
    state.begins = await Promise.all(kept(state).map(beginOf));
}

function moveTo({ clip, parts, current }: State, end: keyof Part, second: number): void {
    parts[current] = moved(parts[current], end, second, clip.seconds);
}

async function moveToNextKey(state: State): Promise<void> {
    const { clip, parts, current } = state;
    const key = await keyFrom(clip, parts[current].from);
    if (!key) throw new Error(say("There is none after that"));
    moveTo(state, "from", key.at);
}

/** Begins another part behind the one that the fields are for. */
function addPart(state: State): void {
    const { clip, parts, current } = state;
    const { to } = parts[current];
    parts.push({ from: to < clip.seconds ? to : 0, to: clip.seconds });
    state.current = parts.length - 1;
}

/** Removes the part of that `number`. The fields stay with theirs, or go to the one before it. */
function removePart(state: State, number: number): void {
    const { parts, current, keeps } = state;
    parts.splice(number, 1);
    if (number <= current) state.current = Math.max(0, current - 1);
    if (parts.length === 1 && keeps === "each") state.keeps = "one";
}

async function cutAll(state: State, call: Call): Promise<void> {
    const { clip, parts, keeps, how, outcome } = state;
    const make = how === "anew" && clip.video ? writeAnew : writeCopied;
    const jobs = filesOf(state).map((pieces, number) => {
        const part = say("{name} part {number}").replace("{number}", `${number + 1}`);
        const name = keeps === "each" ? part : say("{name} cut");
        return { of: clip.file, seconds: lengthOf(pieces), work: (tell: Tell) => make(clip, pieces, name, tell) };
    });
    await doEach(jobs, outcome, call, { parts, keeps, how });
    closeWhenDone(outcome, call);
}

function writeCopied({ file }: Clip, pieces: readonly Piece[], name: string, tell: Tell): Promise<Item> {
    return write(placeFor(file, name, file.type), copied(pieces, containerOf(file.type)), tell);
}

function writeAnew(clip: Clip, pieces: readonly Piece[], name: string, tell: Tell): Promise<Item> {
    const type = typeAnew(clip);
    const to = containerOf(type);
    const shape = shapeOf([clip]);
    return withEncoder(codecFor(shape.video, to), true, (encoder) => {
        const isSimple = pieces.length === 1 && hasIndex(clip);
        const command = isSimple ? pieceAnew(pieces[0], to, encoder) : piecesAnew(pieces, shape, to, encoder);
        return write(placeFor(clip.file, name, type), command, tell);
    });
}
