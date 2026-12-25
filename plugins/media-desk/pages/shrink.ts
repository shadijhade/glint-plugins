// "Make smaller…": videos below a size, as mail and chats want them, or of a quality.

import { store, ui, type Call, type Content, type Item, type Page, type Value, type View } from "glint";
import { CONTAINERS } from "../ffmpeg/containers.ts";
import { encodersFor, isOfCard, withEncoder, type Codec, type Quality } from "../ffmpeg/encoders.ts";
import { sideOf } from "../ffmpeg/pictures.ts";
import { BROKEN, reasonOf, type Tell } from "../ffmpeg/run.ts";
import { bare, estimate, makeBelow, makeSmaller, ofQuality, shareOf, shrunk, SIDES } from "../making/shrink.ts";
import type { Share, Smaller, VideoClip } from "../making/shrink.ts";
import { say } from "../words.ts";
import { doEach, nothingYet, openClips, placeFor, shownFailures, shownOutcome } from "./batch.ts";
import type { Failures, Outcome } from "./batch.ts";
import { qualityField, shortTable } from "./fields.ts";

/** What is kept for the next time. */
interface Settings {
    by: "size" | "quality";
    megabytes: number;
    quality: Quality;
    codec: Codec;
    /** The longest that the short side of a picture may be. With 0, that is left to the size, or it stays as it is. */
    side: number;
    usesCard: boolean;
}

const USUAL: Settings = { by: "size", megabytes: 10, quality: "good", codec: "h264", side: 0, usesCard: true };

const KEY = "shrink";

/** A megabyte as mail and chats count it is this or more. */
const MEGABYTE = 1_000_000;

interface State {
    clips: VideoClip[];
    failures: Failures;
    settings: Settings;
    /** Whether a graphics card can encode with the chosen codec. */
    hasCard: boolean;
    /** About how many bytes files come to with these settings. */
    estimates: Map<Item, number>;
    outcome: Outcome;
}

export async function shrink(call: Call): Promise<View> {
    const { clips: opened, failures } = await openClips(call);
    const clips = opened.filter((clip): clip is VideoClip => clip.video !== undefined);
    for (const { file, video } of opened) {
        if (!video) failures.set(file, say("There is no picture in it"));
    }
    if (clips.length === 0) throw new Error(say("There is no picture in it"));
    const settings: Settings = { ...USUAL, ...(await store.get(KEY)) };
    const state: State = { clips, failures, settings, hasCard: false, estimates: new Map(), outcome: nothingYet() };
    await call.progress(say("Tries what this PC can encode with"));
    await set(state, {});
    return () => view(state, call);
}

function view(state: State, call: Call): Page {
    const { clips, failures, settings, hasCard, outcome } = state;
    const rows = rowsOf(state);
    return ui.page(
        clips.length > 1
            ? say("Make {n} videos smaller", { n: clips.length })
            : say("Make “{name}” smaller", { name: clips[0].file }),
        aimFields(state),
        codecField(state),
        sideField(state),
        hasCard &&
            ui.switch(say("With the graphics card"), settings.usesCard, {
                id: "usesCard",
                hint: say("Much faster. Without it, a picture looks a little better at the same size"),
                change: (usesCard) => set(state, { usesCard }),
            }),
        rows.some(({ clip, share }) => share && losesMore(clip)) &&
            ui.note(say("Below a size, only the picture and the first sound come along"), "warn"),
        table(state, rows),
        comparison(state),
        shownFailures(failures),
        shownOutcome(outcome),
        settings.by === "quality" && ui.button(say("Estimate"), () => estimateAll(state, call)),
        ui.button(say("Make smaller"), () => shrinkAll(state, call), {
            main: true,
            off: rows.every(({ hindrance }) => hindrance),
        }),
    );
}

/** Changes settings. What was estimated before doesn't stand any more, nor why something couldn't be. */
async function set(state: State, settings: Partial<Settings>): Promise<void> {
    Object.assign(state.settings, settings);
    state.estimates.clear();
    for (const { file } of state.clips) state.failures.delete(file);
    state.hasCard = (await encodersFor(state.settings.codec)).some(isOfCard);
}

/** The fields for how small the videos are to become. */
function aimFields(state: State): Content {
    const { by, megabytes, quality } = state.settings;
    return [
        ui.choice(
            say("How"),
            by,
            [
                { value: "size", label: say("Below a size") },
                { value: "quality", label: say("By quality") },
            ],
            { id: "by", change: (by) => set(state, { by }) },
        ),
        by === "quality"
            ? qualityField(quality, (quality) => set(state, { quality }))
            : ui.number(say("Below"), megabytes, {
                  id: "megabytes",
                  min: 1,
                  unit: say("MB"),
                  hint: say("Many chats take 10 MB, and most mail takes 20 MB"),
                  change: (megabytes) => set(state, { megabytes: megabytes ?? USUAL.megabytes }),
              }),
    ];
}

function codecField(state: State): Content {
    const of: { value: Codec; label: string }[] = [
        { value: "h264", label: say("H.264, plays everywhere") },
        { value: "hevc", label: say("H.265, smaller") },
        { value: "av1", label: say("AV1, the smallest") },
    ];
    return ui.choice(say("Codec"), state.settings.codec, of, { id: "codec", change: (codec) => set(state, { codec }) });
}

function sideField(state: State): Content {
    const { clips, settings } = state;
    const smaller = SIDES.filter((side) => side < largestSide(clips));
    return ui.choice(
        say("Picture"),
        sideFor(state),
        [
            { value: 0, label: settings.by === "size" ? say("As fits the size") : say("As large as it is") },
            ...smaller.map((side) => ({ value: side, label: `${side}p` })),
        ],
        { id: "side", change: (side) => set(state, { side }) },
    );
}

const largestSide = (clips: readonly VideoClip[]) => Math.max(...clips.map(({ video }) => sideOf(video)));

/** The chosen side. One that was chosen for larger videos than these are is none. */
const sideFor = ({ clips, settings: { side } }: State) => (side < largestSide(clips) ? side : 0);

/** What becomes of a video: its share of the size, or why nothing is made of it. */
interface Row {
    clip: VideoClip;
    share?: Share;
    hindrance?: string;
}

function rowsOf(state: State): Row[] {
    const { clips, settings } = state;
    const { by, megabytes, codec } = settings;
    const side = sideFor(state);
    if (by === "quality") return clips.map((clip) => ({ clip }));
    const limit = megabytes * MEGABYTE;
    return clips.map((clip) => {
        if (clip.file.size <= limit) return { clip, hindrance: say("It is small enough") };
        // Nobody can tell then how much each second of it can have.
        if (clip.seconds === 0) return { clip, hindrance: say(BROKEN) };
        const share = shareOf(clip, limit, codec, side);
        return share ? { clip, share } : { clip, hindrance: say("It is too long for this size") };
    });
}

function table({ estimates, outcome }: State, rows: readonly Row[]): Content {
    const made = new Map(outcome.made.map(({ of, file }) => [of, file]));
    const sizeOf = (bytes?: number) => (bytes === undefined ? null : { size: bytes });
    const columns = [
        { title: say("File"), value: ({ clip }: Row) => clip.file },
        { title: say("Length"), value: ({ clip }: Row) => ({ duration: clip.seconds }) },
        { title: say("Now"), value: ({ clip }: Row) => sizeOf(clip.file.size) },
        { title: say("Picture"), value: ({ share }: Row) => share && `${share.side}p` },
        { title: say("Will look"), value: ({ share }: Row) => share && looksChip(share) },
        { title: say("About"), value: ({ clip }: Row) => sizeOf(estimates.get(clip.file)) },
        { title: say("After"), value: ({ clip }: Row) => sizeOf(made.get(clip.file)?.size) },
        { title: say("Left alone"), value: ({ hindrance }: Row) => hindrance },
    ];
    return shortTable(columns, rows);
}

/** Whether a video has more in it than what a file below a size gets. */
function losesMore({ sounds, streams }: VideoClip): boolean {
    return sounds.length > 1 || streams.some(({ kind }) => kind === "subtitle");
}

function looksChip({ looks }: Share): Value {
    if (looks === "good") return { chip: say("Good"), tone: "good" };
    return looks === "soft" ? { chip: say("Softer"), tone: "info" } : { chip: say("Poor"), tone: "warn" };
}

/** The picture in the middle of a video, before and after. */
function comparison({ clips, outcome }: State): Content {
    const [made] = outcome.made;
    if (!made || clips.length > 1) return undefined;
    const at = clips[0].seconds / 2;
    return ui.compare(made.of.picture({ at }).fit(1280), made.file.picture({ at }).fit(1280), say("Before and after"));
}

async function estimateAll({ clips, failures, settings, estimates }: State, { progress }: Call): Promise<void> {
    const { quality, codec, side, usesCard } = settings;
    for (const [number, clip] of clips.entries()) {
        await progress(number, clips.length, clip.file.name);
        failures.delete(clip.file);
        try {
            const smaller = ofQuality(quality, side, CONTAINERS.mp4);
            const bytes = await withEncoder(codec, usesCard, (encoder) => estimate(clip, encoder, smaller));
            estimates.set(clip.file, bytes);
        } catch (error) {
            failures.set(clip.file, reasonOf(error));
        }
    }
}

async function shrinkAll(state: State, call: Call): Promise<void> {
    const { settings, outcome } = state;
    await store.set(KEY, settings);
    const jobs = rowsOf(state)
        .filter(({ hindrance }) => !hindrance)
        .map(({ clip, share }) => ({
            of: clip.file,
            seconds: clip.seconds,
            work: (tell: Tell) => (share ? shrinkBelow(clip, share, settings, tell) : shrinkTo(clip, settings, tell)),
        }));
    await doEach(jobs, outcome, call, settings);
}

/** Makes a video that stays below a size. Nothing but its picture and its first sound are in it. */
function shrinkBelow(clip: VideoClip, share: Share, settings: Settings, tell: Tell): Promise<Item> {
    const { megabytes, codec, usesCard } = settings;
    const place = placeFor(clip.file, say("{name} small"), "mp4");
    return withEncoder(codec, usesCard, (encoder) => {
        const commandFor = (smaller: Smaller) => shrunk(bare(clip), CONTAINERS.mp4, encoder, smaller);
        return place.write((path) => makeBelow(path, megabytes * MEGABYTE, share, commandFor, tell));
    });
}

/** Makes a video of the chosen quality. */
function shrinkTo(clip: VideoClip, { quality, codec, side, usesCard }: Settings, tell: Tell): Promise<Item> {
    // Few other types can have all that is in an MKV.
    const type = clip.file.type === "mkv" ? "mkv" : "mp4";
    const to = CONTAINERS[type];
    const place = placeFor(clip.file, say("{name} small"), type);
    return withEncoder(codec, usesCard, (encoder) => {
        const command = shrunk(clip, to, encoder, ofQuality(quality, side, to));
        return place.write((path) => makeSmaller(path, clip, command, tell));
    });
}
