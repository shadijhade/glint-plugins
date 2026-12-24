// Theme Studio: makes themes for Glint, beside the window that they are for.

import { plugin } from "glint";
import { ofPicture } from "./pages/of-picture.ts";
import { studio } from "./pages/studio.ts";

export default plugin({
    places: { studio: (given) => studio(given) },
    commands: {
        picture: (given) => {
            const [item] = given.items;
            return studio(given, "start", async (studio) => ({
                title: item.name,
                side: await ofPicture(studio, item),
            }));
        },
    },
});
