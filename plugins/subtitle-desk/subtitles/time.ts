// Times in milliseconds, and as subtitles have them.

export const msOf = (hours: string, minutes: string, seconds: string, parts = ""): number =>
    ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(parts.padEnd(3, "0"));

/** `01:02:03,500`, with this many `digits` for the parts of a second and for the hours. */
export function clock(ms: number, mark: string, { digits = 3, hours = 2 } = {}): string {
    const unit = 10 ** digits;
    const parts = Math.round((ms * unit) / 1000);
    const seconds = Math.floor(parts / unit);
    const two = (number: number) => String(number).padStart(2, "0");
    const whole = String(Math.floor(seconds / 3600)).padStart(hours, "0");
    const rest = String(parts % unit).padStart(digits, "0");
    return `${whole}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}${mark}${rest}`;
}

/** A time that a person has typed: `1:02:03.5`, `2:03`, `123,25`. `undefined` when it is none. */
export function typedTime(text: string): number | undefined {
    const [, hours = "0", minutes = "0", seconds, parts] =
        /^\s*(?:(?:(\d{1,3}):)?(\d{1,3}):)?(\d{1,6})(?:[.,](\d{1,3}))?\s*$/.exec(text) ?? [];
    return seconds === undefined ? undefined : msOf(hours, minutes, seconds, parts);
}
