// Data model for parsed media containers, tracks, chapters, tags, sidecars, and diagnostics.

export const VIDEO_TYPES = [
    "mp4",
    "m4v",
    "mov",
    "mkv",
    "webm",
    "avi",
    "wmv",
    "asf",
    "flv",
    "f4v",
    "3gp",
    "3g2",
    "mts",
    "m2ts",
    "ogv",
] as const;

export const AUDIO_TYPES = [
    "mp3",
    "m4a",
    "m4b",
    "flac",
    "wav",
    "ogg",
    "oga",
    "opus",
    "wma",
    "aif",
    "aiff",
    "mka",
    "aac",
    "caf",
] as const;

export const MEDIA_TYPES: readonly string[] = [...VIDEO_TYPES, ...AUDIO_TYPES];

export const SIDECAR_SUBTITLE_TYPES = ["srt", "ass", "ssa", "vtt", "sub", "idx", "sup", "lrc"] as const;

export type ContainerFormat =
    | "MP4"
    | "QuickTime"
    | "Matroska"
    | "WebM"
    | "AVI"
    | "WAV"
    | "AIFF"
    | "MP3"
    | "FLAC"
    | "Ogg"
    | "ASF"
    | "FLV"
    | "MPEG-TS"
    | "AAC"
    | "CAF"
    | "Unknown";

export interface TrackFlags {
    default?: boolean;
    forced?: boolean;
    enabled?: boolean;
    original?: boolean;
    commentary?: boolean;
    hearingImpaired?: boolean;
    visualImpaired?: boolean;
}

export interface MasteringDisplay {
    maxLuminance?: number;
    minLuminance?: number;
    primaries?: string;
}

export interface DolbyVisionInfo {
    profile: number;
    level: number;
    rpu: boolean;
    el: boolean;
    bl: boolean;
    compatId?: number;
    label: string;
}

export interface VideoTrack {
    index: number;
    id?: number;
    codec: string;
    codecId?: string;
    profile?: string;
    level?: string;
    tier?: string;
    width: number;
    height: number;
    displayWidth?: number;
    displayHeight?: number;
    sar?: string;
    dar?: string;
    rotation?: number;
    fps?: number;
    fpsMode?: "CFR" | "VFR";
    frameCount?: number;
    bitDepth?: number;
    chroma?: string;
    scanType?: "Progressive" | "Interlaced";
    colorPrimaries?: string;
    transfer?: string;
    matrix?: string;
    colorRange?: "Limited" | "Full";
    hdr?: string;
    dolbyVision?: DolbyVisionInfo;
    mastering?: MasteringDisplay;
    maxCll?: number;
    maxFall?: number;
    bitrate?: number;
    duration?: number;
    refFrames?: number;
    streamBytes?: number;
    language?: string;
    title?: string;
    encoder?: string;
    flags: TrackFlags;
}

export interface AudioTrack {
    index: number;
    id?: number;
    codec: string;
    codecId?: string;
    profile?: string;
    channels?: number;
    channelLayout?: string;
    sampleRate?: number;
    bitDepth?: number;
    bitrate?: number;
    bitrateMode?: "CBR" | "VBR" | "Lossless";
    compressionRatio?: number;
    duration?: number;
    sampleCount?: number;
    streamBytes?: number;
    spatial?: string;
    language?: string;
    title?: string;
    encoder?: string;
    replayGainTrack?: string;
    replayGainAlbum?: string;
    flags: TrackFlags;
}

export interface SubtitleTrack {
    index: number;
    id?: number;
    format: string;
    codecId?: string;
    language?: string;
    title?: string;
    frameCount?: number;
    flags: TrackFlags;
}

export interface SidecarSubtitle {
    name: string;
    path: string;
    format: string;
    size: number;
    language?: string;
    forced?: boolean;
    sdh?: boolean;
    cueCount?: number;
    subfolder?: string;
}

export interface ChapterInfo {
    index: number;
    start: number;
    end?: number;
    title?: string;
    language?: string;
}

export interface AttachmentInfo {
    name: string;
    mimeType?: string;
    size: number;
    description?: string;
}

export interface TagEntry {
    scope: "General" | "Video" | "Audio" | "Subtitle";
    key: string;
    value: string;
}

export interface CoverArt {
    mimeType: string;
    bytes: Uint8Array<ArrayBuffer>;
    description?: string;
}

export interface GpsLocation {
    lat: number;
    lon: number;
    altitude?: number;
}

export type HealthSeverity = "info" | "good" | "warn" | "bad";

export interface HealthNote {
    code:
        | "fast-start"
        | "moov-at-end"
        | "vfr"
        | "interlaced"
        | "hdr"
        | "dolby-vision"
        | "hires-audio"
        | "spatial-audio"
        | "lossless-audio"
        | "no-audio"
        | "extension-mismatch"
        | "gps-location"
        | "apple-hev1"
        | "hi10p"
        | "external-subtitles";
    severity: HealthSeverity;
    label: string;
    detail: string;
}

export interface ContainerInfo {
    format: ContainerFormat;
    profile?: string;
    brands?: string[];
    duration?: number;
    bitrate?: number;
    fastStart?: boolean;
    created?: Date;
    writingApp?: string;
    muxingApp?: string;
    title?: string;
    extensionMismatch?: boolean;
    md5?: string;
}

export interface MediaReport {
    path: string;
    name: string;
    extension: string;
    size: number;
    modified?: Date;
    container: ContainerInfo;
    video: VideoTrack[];
    audio: AudioTrack[];
    subtitles: SubtitleTrack[];
    sidecars: SidecarSubtitle[];
    chapters: ChapterInfo[];
    attachments: AttachmentInfo[];
    tags: TagEntry[];
    cover?: CoverArt;
    gps?: GpsLocation;
    bpp?: number;
    resolutionTier?: string;
    audioTier?: string;
    health: HealthNote[];
    /** True when the file was read in fast header-only mode for columns/marks. */
    quick: boolean;
}

export interface InspectOptions {
    /** Cap random reads aggressively for file-list columns and marks. */
    quick?: boolean;
    /** Include cover art bytes (skipped for columns/marks/batch audits). */
    cover?: boolean;
    /** Look beside a video file for external subtitle files. */
    sidecars?: boolean;
}
