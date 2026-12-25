// The page that asks whether the key which a server shows is the right one.

import { ui, type Page } from "glint";
import type { Server } from "../server.ts";
import type { UnknownKey } from "../sftp/ssh.ts";
import { say } from "../words.ts";
import type { Desk } from "./desk.ts";

export function trust(
    desk: Desk,
    { name }: Server,
    { key, isChanged }: UnknownKey,
    agree: (signal: AbortSignal) => Promise<void>,
): () => Page {
    return () =>
        ui.page(
            isChanged ? say("Is it still the right server?") : say("Is it the right server?"),
            isChanged
                ? ui.note(
                      say(
                          "“{name}” shows another key than before. Either it was set up anew, or somebody else answers in its place. Ask whoever runs it before you go on",
                          { name },
                      ),
                      "bad",
                  )
                : ui.text`${say("This PC sees “{name}” for the first time. The key by which it proves who it is:", { name })}`,
            ui.code(key),
            ui.text(
                say(
                    "Compare it with what whoever runs the server tells you. On the server itself, this shows its keys: `for key in /etc/ssh/ssh_host_*.pub; do ssh-keygen -lf $key; done`",
                ),
            ),
            ui.button(
                isChanged ? say("Take the new key") : say("It is the right one"),
                async ({ signal }) => {
                    desk.goBack();
                    await agree(signal);
                },
                { danger: isChanged },
            ),
            ui.button(say("Cancel"), desk.goBack, { keys: "Escape" }),
        );
}
