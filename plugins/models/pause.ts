// How far some work is, and where a person can stop it.

/** Says how much is `done` of all there is, and lets the person stop the work there. */
export type Pause = (done: number, of: number) => Promise<void>;

/** After so many points, corners or triangles there is a pause where they are gone through. A multiple of three. */
export const EVERY = 3 << 18;

/** The `pause` for a step that goes from one part of some work to another: from 0.5 to 1 for the second half. */
export const within = (pause: Pause, from: number, to: number): Pause => {
    return (done, of) => pause(from + (to - from) * (done / of), 1);
};
