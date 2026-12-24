// The guide's topics with whole themes, call by call.

import { RAILWAY } from "./railway.ts";
import { STATION } from "./station.ts";
import { written } from "./steps.ts";

export const example = (): string => `# A whole theme, call by call

This is how “Branch Line” was made, with what was thought before each call. Learn from the way it is done: what is
decided first, how much stands in a header, how light and shade are laid on plain shapes. Don't make another train:
yours comes from another place.

${written(RAILWAY)}`;

export const night = (): string => `# A whole theme of the night, call by call

This is how “Forty Fathoms” was made: how one draws with light, and a header that is a picture from edge to edge. Take
the way it is done and not the sea: yours is another place.

${written(STATION)}`;
