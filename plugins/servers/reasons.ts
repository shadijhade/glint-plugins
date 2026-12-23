// What goes wrong with servers, in words for the person.

import { Refused } from "glint";
import { say } from "./words.ts";

export const missing = () => say("There is no such file or folder on the server");
export const forbidden = () => say("The server doesn't allow you to do that");
export const taken = () => say("There is something with this name already");
export const full = () => say("There is no room left on the server");

/** A server has answered, and didn't do what it was asked for. */
export class SaidNo extends Error {}

/** A server doesn't answer, or not any more. */
export class Gone extends Error {}

/** What it means that an `error` came in place of an answer. That the person has stopped it stays what it is. */
export const goneBy = (error: unknown) =>
    error instanceof Error && error.name === "Error" ? new Gone(error.message) : error;

/** Why something failed. A fault in the code is thrown on, and so is that the person has stopped it. */
export function reasonOf(error: unknown): string {
    if (error instanceof Refused)
        return say("Glint doesn't let a plugin write files of this type, as they can be programs");
    if (error instanceof Error && error.name === "Error") return error.message;
    throw error;
}
