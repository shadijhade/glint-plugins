// All that can live on a window.

import type { Alive } from "../living.ts";
import { AURORA, FIREFLIES, FIRELIGHT, LANTERNS } from "./lights.ts";
import { BALLOONS, BIRDS, CLOUDS, WORLDS } from "./sky.ts";
import { AQUARIUM, JELLYFISH } from "./water.ts";
import { BUTTERFLIES, PLANES, TRAIN } from "./wings.ts";

export const ALIVE: readonly Alive[] = [
    FIREFLIES,
    AQUARIUM,
    CLOUDS,
    BUTTERFLIES,
    AURORA,
    BALLOONS,
    JELLYFISH,
    WORLDS,
    LANTERNS,
    FIRELIGHT,
    PLANES,
    BIRDS,
    TRAIN,
];
