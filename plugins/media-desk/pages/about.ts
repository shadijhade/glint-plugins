// "What is in it…": all that is in videos and sounds, in plain names, and copies without what tells about their maker.

import { app, format, ui, type Call, type Content, type Page, type Value, type View } from "glint";
import type { Clip, Stream } from "../ffmpeg/clip.ts";
import { codecName, kindName, languageName, layoutName, taleName } from "../ffmpeg/names.ts";
import type { Tell } from "../ffmpeg/run.ts";
import { isOfCamera, tagsOf, type Tale } from "../ffmpeg/tags.ts";
import { untagged } from "../making/untagged.ts";
import { say } from "../words.ts";
import { closeWhenDone, doEach, nothingYet, openClips, placeFor, shownFailures, shownOutcome, write } from "./batch.ts";
import type { Failures, Outcome } from "./batch.ts";
import { shortTable } from "./fields.ts";
import { timeText } from "./times.ts";

interface State {
    clips: Clip[];
    failures: Failures;
    /** The one that all is shown of. There is none as long as the person sees all files. */
    clip?: Clip;
    outcome: Outcome;
}

export async function about(call: Call): Promise<View> {
    const { clips, failures } = await openClips(call);
    const isOne = clips.length === 1 && failures.size === 0;
    const state: State = { clips, failures, clip: isOne ? clips[0] : undefined, outcome: nothingYet() };
    return () => (state.clip ? clipPage(state, state.clip, call) : listPage(state, call));
}

/** Joins facts to a list as the person's language does: "Stereo, 48 kHz". */
function listed(facts: readonly (string | false | undefined)[]): string {
    const list = new Intl.ListFormat(app.language, { type: "unit", style: "short" });
    return list.format(facts.filter((fact) => typeof fact === "string"));
}

const sizeOf = ({ video }: Clip) => video && `${video.width} × ${video.height}`;

function listPage(state: State, call: Call): Page {
    const { clips, failures, outcome } = state;
    const columns = [
        { title: say("File"), value: ({ file }: Clip) => file },
        { title: say("Length"), value: ({ seconds }: Clip) => ({ duration: seconds }) },
        { title: say("Size"), value: ({ file }: Clip) => ({ size: file.size }) },
        { title: say("Picture"), value: sizeOf },
        { title: say("Kind of picture"), value: ({ video }: Clip) => video && codecName(video.codec) },
        { title: say("Sound"), value: ({ sounds: [sound] }: Clip) => sound && codecName(sound.codec) },
        { title: say("Tells about"), value: talesChip },
    ];
    return ui.page(
        say("What is in {n} files", { n: clips.length }),
        shortTable(columns, clips, { open: (clip) => void (state.clip = clip) }),
        ui.text(say("Open a file to see all that is in it")),
        shownFailures(failures),
        shownOutcome(outcome),
        saveButton(state, clips, call),
    );
}

/** What tags can tell about the one who made a file, in the order in which it is shown. */
const TALES: readonly Tale[] = ["place", "device", "person", "time"];

function talesChip(clip: Clip): Value {
    const told = new Set(tagsOf(clip).map(({ tells }) => tells));
    if (clip.streams.some(isOfCamera)) told.add("place");
    const names = TALES.filter((tale) => told.has(tale)).map(taleName);
    return names.length > 0 ? { chip: listed(names), tone: told.has("place") ? "warn" : "info" } : null;
}

function clipPage(state: State, clip: Clip, call: Call): Page {
    const { file, seconds, chapters } = clip;
    return ui.page(
        file.name,
        ui.facts([
            [say("Length"), timeText(seconds)],
            [say("Size"), { size: file.size }],
            [say("Rate"), seconds > 0 ? rateText((file.size * 8) / seconds) : null],
        ]),
        streamsTable(clip),
        chapters.length > 0 &&
            shortTable(
                [
                    { title: say("Chapter"), value: ({ title }) => title },
                    { title: say("Begins"), value: ({ start }) => timeText(start) },
                    { title: say("Ends"), value: ({ end }) => timeText(end) },
                ],
                chapters,
            ),
        tagsPart(clip),
        shownOutcome(state.outcome),
        state.clips.length > 1 &&
            ui.button(say("All files"), () => void (state.clip = undefined), { icon: "arrow-left" }),
        saveButton(state, [clip], call),
    );
}

const rateText = (bitsPerSecond: number) =>
    say("{number} kbit/s", { number: format.number(Math.round(bitsPerSecond / 1_000)) });

function streamsTable({ streams }: Clip): Content {
    const columns = [
        { title: say("What"), value: ({ kind }: Stream) => kindName(kind) },
        { title: say("Kind"), value: ({ codec }: Stream) => codecName(codec) },
        { title: say("Details"), value: detailsOf },
        { title: say("Language"), value: ({ tags }: Stream) => languageName(tags.language) },
        { title: say("Name"), value: ({ tags }: Stream) => tags.title ?? tags.filename },
        { title: say("Rate"), value: ({ bitsPerSecond: bits }: Stream) => bits && rateText(bits) },
    ];
    return shortTable(columns, streams);
}

function detailsOf(stream: Stream): Value {
    switch (stream.kind) {
        case "video": {
            const { width, height, framesPerSecond, bits, hdr, isInterlaced } = stream;
            const rate = format.number(framesPerSecond, 2);
            return listed([
                `${width} × ${height}`,
                framesPerSecond > 0 && say("{rate} pictures a second", { rate }),
                bits > 8 && say("{bits} bits", { bits }),
                hdr,
                isInterlaced && say("Interlaced"),
            ]);
        }
        case "audio": {
            const { samplesPerSecond, bits } = stream;
            const rate = format.number(samplesPerSecond / 1_000, 1);
            return listed([layoutName(stream), say("{rate} kHz", { rate }), bits > 16 && say("{bits} bits", { bits })]);
        }
        default:
            return null;
    }
}

/** The tags of a clip, and what the person should know of them before they give the file to others. */
function tagsPart(clip: Clip): Content {
    const tags = tagsOf(clip);
    const warning = tags.some(({ tells }) => tells === "place")
        ? say("It says where it was recorded")
        : clip.streams.some(isOfCamera) && say("Its camera wrote more into it. That can say where it was recorded");
    return [
        tags.length > 0 &&
            ui.table(
                [
                    { title: say("Tag"), value: ({ name }) => name },
                    { title: say("Value"), value: ({ value }) => value },
                    { title: say("Tells about"), value: ({ tells }) => tells && taleName(tells) },
                ],
                tags,
            ),
        warning && ui.note(warning, "warn"),
    ];
}

/** Saves copies of `clips`. Nothing can be taken out of those that have no tags. */
function saveButton({ outcome }: State, clips: readonly Clip[], call: Call): Content {
    const told = clips.filter((clip) => tagsOf(clip).length > 0 || clip.streams.some(isOfCamera));
    const jobs = told.map((clip) => {
        const { file, seconds } = clip;
        const place = placeFor(file, say("{name} without tags"), file.type);
        return { of: file, seconds, work: (tell: Tell) => write(place, untagged(clip), tell) };
    });
    const save = async () => {
        await doEach(jobs, outcome, call);
        closeWhenDone(outcome, call);
    };
    const left = told.filter(({ file }) => !outcome.made.some(({ of }) => of === file));
    const label = say("Save {n} copies without tags", { n: Math.max(left.length, 1) });
    return ui.button(label, save, { main: true, off: told.length === 0 });
}
