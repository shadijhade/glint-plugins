// Encodes pieces of videos or of sounds anew, one after another, all in the shape of the first one.

import type { Clip, Sound, Video } from "../ffmpeg/clip.ts";
import { known, streamArgs, type Container } from "../ffmpeg/containers.ts";
import { encodingOptions } from "../ffmpeg/encoders.ts";
import { filterFor, keepsDepth, pictureOptions } from "../ffmpeg/pictures.ts";
import { optionArgs, type Command } from "../ffmpeg/run.ts";
import { soundOptions } from "../ffmpeg/sounds.ts";
import { chapterArgs, chaptersOf, extrasFromSecond, NONE_FROM_BEFORE, tagArgs, type Piece } from "./pieces.ts";

/** Encodes one piece, with all that its file has besides the picture and the sound. */
export function pieceAnew(piece: Piece, to: Container, encoder: string): Command {
    const { clip } = piece;
    const streams = streamArgs(clip, to, {
        picture: (video) => pictureOptions(video, encoder, { quality: "high" }),
        sound: (sound) => soundOptions(to.sound[1], sound, "high"),
        subtitles: NONE_FROM_BEFORE,
        from: extrasFromSecond,
    });
    return { args: [...inputOf(piece), "-i", clip.file.path, ...chapterArgs(chaptersOf([piece]), 2), ...streams] };
}

function inputOf({ clip, from, to }: Piece): string[] {
    // Where a file begins and ends, ffmpeg knows better: to look for its beginning can lead behind that.
    const begin = from > 0 ? ["-ss", `${from}`] : [];
    const end = to < clip.seconds ? ["-to", `${to}`] : [];
    return [...begin, ...end, "-i", clip.file.path];
}

/** Whether a file says where its key frames are. One that was made to be sent doesn't, such as those of camcorders. */
export function hasIndex({ format }: Clip): boolean {
    return !format.startsWith("mpeg");
}

/** By how many seconds a piece is read too early. Without an index, there may be no key frame where it begins. */
function leadOf({ clip, from }: Piece): number {
    return hasIndex(clip) ? 0 : Math.min(from, 5);
}

/** What all pieces are to have in common. */
export interface Shape {
    video?: Video;
    /** One for each track of sound. */
    sounds: Sound[];
}

/** The shape of the first clip, with as many tracks of sound as the one has that has the most. */
export function shapeOf(clips: readonly Clip[]): Shape {
    const [{ video }] = clips;
    const { sounds } = clips.reduce((most, clip) => (clip.sounds.length > most.sounds.length ? clip : most));
    // The new one can be in HDR only when all of them are.
    const isMixed = clips.some((clip) => clip.video?.hdr !== video?.hdr);
    return { video: video && isMixed ? { ...video, hdr: undefined, bits: 8 } : video, sounds };
}

/** Encodes pieces into one file of this `shape`. If they have a picture, that is done with the `encoder`. */
export function piecesAnew(pieces: readonly Piece[], shape: Shape, to: Container, encoder: string): Command {
    const { video, sounds } = shape;
    const isDeep = video !== undefined && keepsDepth(video, encoder);
    const chapters = chapterArgs(chaptersOf(pieces), pieces.length);
    const graph = [
        ...pieces.flatMap((piece, number) => evened(piece, number, shape, isDeep)),
        joined(pieces.length, shape),
    ];
    const inputs = pieces.flatMap((piece) => inputOf({ ...piece, from: piece.from - leadOf(piece) }));
    const args = [...inputs, ...chapters, "-filter_complex", graph.join(";")];
    if (video) {
        const options = encodingOptions(encoder, { quality: "high" }, isDeep);
        args.push("-map", "[v]", ...optionArgs(known(options, video, to), "v:0"));
    }
    for (const [track, sound] of sounds.entries()) {
        const language = `language=${sound.tags.language ?? "und"}`;
        const options = { ...soundOptions(to.sound[1], sound, "high"), "metadata:s": language };
        args.push("-map", `[a${track}]`, ...optionArgs(options, `a:${track}`));
    }
    return { args: [...args, ...tagArgs(pieces, 0), ...(to.args ?? [])] };
}

/** The names of layouts by how many speakers they have. All others become stereo. */
const LAYOUTS: Record<number, string> = { 1: "mono", 6: "5.1", 8: "7.1" };

/** The filters that give the picture and the sounds of one piece the shape of all. */
function evened(piece: Piece, number: number, { video, sounds }: Shape, isDeep: boolean): string[] {
    const { clip, from, to } = piece;
    const lead = leadOf(piece);
    const within = (a = "") =>
        hasIndex(clip) ? "" : `${a}trim=${lead}:${lead + to - from},${a}setpts=PTS-${lead}/TB,`;
    const tracks = sounds.map(({ samplesPerSecond: rate, channels }, track) => {
        const layout = LAYOUTS[channels] ?? "stereo";
        const own = clip.sounds[track];
        const filter = own
            ? `[${number}:${own.index}]${within("a")}aformat=sample_rates=${rate}:channel_layouts=${layout}`
            : `anullsrc=r=${rate}:cl=${layout},atrim=duration=${to - from}`;
        return `${filter}[a${number}_${track}]`;
    });
    if (!video || !clip.video) return tracks;
    const filters = [filterFor(clip.video, isDeep), fitted(clip.video, video), `fps=${video.framesPerSecond || 30}`];
    return [`[${number}:${clip.video.index}]${within()}${filters.join(",")}[v${number}]`, ...tracks];
}

/** The filter that makes a picture as large as fits into the size of all, with black around it. */
function fitted(own: Video, { width, height }: Video): string {
    const [wide, high] = [width, height].map((side) => side - (side % 2));
    const scale = Math.min(wide / own.width, high / own.height);
    // This is its size as it is seen. ffmpeg would go by that of its pixels, which can be wider than high.
    const seen = [own.width, own.height].map((side) => 2 * Math.round((side * scale) / 2));
    return `scale=${seen.join(":")},pad=${wide}:${high}:-1:-1,setsar=1`;
}

/** The filter that puts all pieces one after another. */
function joined(count: number, { video, sounds }: Shape): string {
    const tracks = [...sounds.keys()];
    const names = Array.from({ length: count }, (_, number) => {
        return [video ? `[v${number}]` : "", ...tracks.map((track) => `[a${number}_${track}]`)].join("");
    });
    const to = [video ? "[v]" : "", ...tracks.map((track) => `[a${track}]`)].join("");
    return `${names.join("")}concat=n=${count}:v=${video ? 1 : 0}:a=${sounds.length}${to}`;
}
