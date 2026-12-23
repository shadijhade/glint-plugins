// Servers & Buckets: a place in the sidebar with folders on servers, and a command that sends files there.

import { plugin } from "glint";
import { browse } from "./pages/browse.ts";
import { deskFor } from "./pages/desk.ts";
import { serverList } from "./pages/list.ts";
import { send } from "./pages/send.ts";
import { say } from "./words.ts";

export default plugin({
    commands: { send },
    places: {
        async servers(stay) {
            const desk = deskFor(stay);
            desk.turnTo(await serverList(desk, say("Servers"), (folder) => browse(desk, folder)));
            return desk.view;
        },
    },
});
