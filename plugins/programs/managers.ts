// Both that know programs, by their names.

import type { Manager, Program } from "./program.ts";
import { scoop } from "./scoop.ts";
import { winget } from "./winget.ts";

export const managers: Record<Program["manager"], Manager> = { winget, scoop };
