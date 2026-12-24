// What went wrong, in words for the person.

import { Refused } from "glint";

/** The words of an error that tells of a file or a question. Being stopped and faults in the code go on their way. */
export function reasonOf(error: unknown): string {
    if (error instanceof Refused || (error instanceof Error && error.name === "Error")) return error.message;
    throw error;
}
