# Recipes

Small plugins that work, each for one thing that many plugins do. Take the parts you need: the first box of each goes into
`plugin.json`, the second one is the whole `main.ts`. [The guide](GUIDE.md) says how to begin, and
[`sdk/glint.d.ts`](sdk/glint.d.ts) what else there is.

- Commands: [one file out of several](#one-file-out-of-several) · [smaller pictures](#smaller-pictures) ·
  [pages of a PDF as pictures](#pages-of-a-pdf-as-pictures) · [other names](#other-names) ·
  [names from the person's own agent](#names-from-the-persons-own-agent) ·
  [a program does the work](#a-program-does-the-work)
- [A preview for a type of file](#a-preview-for-a-type-of-file)
- [A thumbnail for a type of file](#a-thumbnail-for-a-type-of-file)
- [A column out of what is in the files](#a-column-out-of-what-is-in-the-files)
- [Marks on files](#marks-on-files)
- [A page in the sidebar](#a-page-in-the-sidebar)
- [Another look for Glint](#another-look-for-glint)
- [Answers from a server in Ctrl+K](#answers-from-a-server-in-ctrlk)
- [Something for a device in the network](#something-for-a-device-in-the-network)
- [In the person's language](#in-the-persons-language)

## One file out of several

A command that shows no page does its work, and Glint says how far it is. `atLeast` keeps it out of the menu of a single file.

```json
{
  "commands": [
    { "label": "Join into one file", "call": "join", "types": ["txt", "md", "log"], "atLeast": 2, "icon": "combine" }
  ],
  "may": [
    { "read": "chosen", "why": "To read the files" },
    { "write": "beside", "why": "To write the joined file next to them" }
  ]
}
```

```ts
import { plugin } from "glint";

export default plugin({
    commands: {
        async join({ items, progress, reveal }) {
            const parts: string[] = [];
            for (const [done, item] of items.entries()) {
                await progress(done, items.length, item.name);
                parts.push(await item.text());
            }
            // When there is a "Joined.txt" already, this is "Joined (2).txt".
            const joined = await items[0].beside("Joined.txt").write(parts.join("\n"));
            await reveal(joined);
        },
    },
});
```

## Smaller pictures

What a command returns is its page. When that is a function, Glint calls it again after each change, so the page always shows
what the variables say.

```json
{
  "commands": [
    { "label": "Make smaller…", "call": "shrink", "types": ["jpg", "jpeg", "png", "webp", "heic"], "icon": "shrink" }
  ],
  "may": [
    { "read": "chosen", "why": "To read the pictures" },
    { "write": "beside", "why": "To write the smaller ones next to them" }
  ]
}
```

```ts
import { plugin, ui } from "glint";

export default plugin({
    commands: {
        shrink({ items, progress, notify }) {
            const [first] = items;
            let width = 1600;
            let quality = 80;

            async function write() {
                for (const [done, item] of items.entries()) {
                    await progress(done, items.length, item.name);
                    const bytes = await item.picture().fit(width).encode("jpeg", { quality });
                    await item.beside(`${item.stem} small.jpg`).write(bytes);
                }
                notify(items.length === 1 ? "The picture is written" : `${items.length} pictures are written`);
            }

            return () =>
                ui.page(
                    "Make smaller",
                    ui.compare(first, first.picture().fit(width), first.name),
                    ui.number("Width", width, { unit: "px", min: 1, change: (to) => void (width = to ?? 1600) }),
                    ui.slider("Quality", quality, { min: 1, unit: "%", change: (to) => void (quality = to) }),
                    ui.button("Write", write, { main: true, closes: true }),
                );
        },
    },
});
```

## Pages of a PDF as pictures

Tiles that can be ticked. The function of a button gets what is ticked.

```json
{
  "commands": [
    { "label": "Pages to pictures…", "call": "pages", "types": ["pdf"], "atMost": 1, "icon": "images" }
  ],
  "may": [
    { "read": "chosen", "why": "To read the PDF" },
    { "write": "beside", "why": "To write the pictures next to it" }
  ]
}
```

```ts
import { plugin, ui } from "glint";

export default plugin({
    commands: {
        async pages({ items: [file], progress }) {
            const { pages } = await file.picture().size();
            const all = Array.from({ length: pages }, (_, at) => at + 1);

            async function write({ picked }: { picked: number[] }) {
                if (picked.length === 0) throw new Error("Tick the pages first");
                for (const [done, page] of picked.entries()) {
                    await progress(done, picked.length, `Page ${page}`);
                    const bytes = await file.picture({ page }).fit(2000).encode("png");
                    await file.beside(`${file.stem} ${page}.png`).write(bytes);
                }
            }

            return ui.page(
                "Pages to pictures",
                ui.tiles(all, {
                    picture: (page) => file.picture({ page }).fit(300),
                    title: (page) => `Page ${page}`,
                    pick: "many",
                    picked: all,
                }),
                ui.button("Write them", write, { main: true, closes: true }),
            );
        },
    },
});
```

## Other names

A plugin renames, moves, copies and recycles nothing by itself. It suggests that with `plan`: Glint shows each step, the person
agrees, and Ctrl+Z takes it back.

```json
{
  "commands": [{ "label": "Names in small letters…", "call": "lower", "icon": "case-lower" }],
  "may": [
    { "read": "chosen", "why": "To see which names have capitals" },
    { "plan": true, "why": "To rename them" }
  ]
}
```

```ts
import { plan, plugin } from "glint";

export default plugin({
    commands: {
        async lower({ items }) {
            const steps = items.flatMap((item) => {
                const to = item.name.toLowerCase();
                return to === item.name ? [] : [{ rename: item, to }];
            });
            // The person reads this.
            if (steps.length === 0) throw new Error("All of these names are in small letters already");
            await plan("Names in small letters", steps);
        },
    },
});
```

## Names from the person's own agent

Many people have an agent on their PC, such as Claude Code. With `agents`, the page has tools for it, and it does with them what they
ask for. Here it looks at the pictures and says what each could be called. The person sees all of that before a file gets its name.

```json
{
  "commands": [
    { "label": "Names by your agent…", "call": "names", "types": ["jpg", "jpeg", "png", "webp", "heic"], "icon": "sparkles" }
  ],
  "may": [
    { "read": "chosen", "why": "To show the pictures to your agent" },
    { "agents": true, "why": "To have your agent look at them, when you press the button" },
    { "plan": true, "why": "To rename them" }
  ]
}
```

```ts
import { agents, plan, plugin, ui, type Item } from "glint";

export default plugin({
    commands: {
        async names({ items, close }) {
            const names = new Map<Item, string>();
            const number = { type: "integer", minimum: 1, maximum: items.length };

            await agents.offer({
                about: `${items.length} pictures, by their numbers from 1 on. Look at each, and name it by what is in it.`,
                tools: [
                    {
                        name: "look",
                        about: "Shows you a picture, and says what it is called now.",
                        takes: { type: "object", properties: { number }, required: ["number"] },
                        reads: true,
                        async does({ number }) {
                            const item = items[number - 1];
                            // Agents cost by how much they see, and a small one says as much.
                            return { text: item.name, pictures: [await item.picture().fit(800).encode("jpeg")] };
                        },
                    },
                    {
                        name: "name",
                        about: "Suggests a name for a picture: two to five words, without its type.",
                        takes: {
                            type: "object",
                            // What doesn't fit comes back to the agent, which then does it better.
                            properties: { number, name: { type: "string", pattern: '^[^\\\\/:*?"<>|]+$' } },
                            required: ["number", "name"],
                        },
                        does({ number, name }) {
                            names.set(items[number - 1], name);
                            return `${items.length - names.size} of them have no new name yet`;
                        },
                    },
                ],
            });
            const found = await agents.found();

            async function rename() {
                const steps = [...names].map(([item, name]) => ({ rename: item, to: `${name}.${item.type}` }));
                const done = await plan("Names by what is in the pictures", steps);
                if (done.length > 0) close();
            }

            return () =>
                ui.page(
                    "Names by your agent",
                    found.length === 0 && ui.note("There is no agent on this PC that Glint knows, such as Claude Code"),
                    ui.tiles(items, {
                        picture: (item) => item.picture().fit(300),
                        title: (item) => names.get(item) ?? item.name,
                    }),
                    found.map(({ id, name }) =>
                        ui.button(`Ask ${name}`, async () => {
                            await agents.ask(id, "Look at all of the pictures, and give each a name");
                        }),
                    ),
                    ui.button("Rename…", rename, { main: true, off: names.size === 0 }),
                );
        },
    },
});
```

## A program does the work

`run` starts a program that `"run"` names, without a shell in between. Where a program writes a file, give `write` a function: the
file is there once it is whole, and there is none when the program fails.

```json
{
  "commands": [
    { "label": "Turn into a Word document", "call": "convert", "types": ["md"], "icon": "file-text" }
  ],
  "may": [
    { "run": ["pandoc"], "why": "Pandoc makes the document" },
    { "read": "chosen", "why": "To read the text" },
    { "write": "beside", "why": "To write the document next to it" }
  ]
}
```

```ts
import { canRun, plugin, run } from "glint";

export default plugin({
    commands: {
        async convert({ items, progress }) {
            if (!(await canRun("pandoc"))) throw new Error("Pandoc isn't on this PC. It is at pandoc.org");
            for (const [done, item] of items.entries()) {
                await progress(done, items.length, item.name);
                await item.beside(`${item.stem}.docx`).write((path) => run("pandoc", [item.path, "-o", path]));
            }
        },
    },
});
```

## A preview for a type of file

A preview is a page in the pane beside the files. Say what the values are, and Glint writes them: these numbers are seconds, and
show as `1:30`.

```json
{
  "previews": [{ "label": "Subtitles", "call": "subtitles", "types": ["srt"] }],
  "may": [{ "read": "chosen", "why": "To read the subtitles" }]
}
```

```ts
import { plugin, ui } from "glint";

export default plugin({
    previews: {
        async subtitles({ item }) {
            const text = await item.text();
            const parts = text.replaceAll("\r\n", "\n").trim().split(/\n{2,}/);
            const rows = parts.map((part): [number, string] => {
                const [, times = "", ...lines] = part.split("\n");
                return [secondsIn(times), lines.join(" ")];
            });
            return ui.table([{ title: "At", kind: "duration" }, "Text"], rows);
        },
    },
});

/** "00:01:30,500 --> 00:01:33,000" begins after 90.5 seconds. */
function secondsIn(times: string): number {
    const [hours = 0, minutes = 0, seconds = 0] = times.split(" ")[0].replace(",", ".").split(":").map(Number);
    return hours * 3600 + minutes * 60 + seconds;
}
```

## A thumbnail for a type of file

It stands in the place of the file's icon. This one shows the colors of a palette. The bytes of an SVG are sharp at any size, and where
there is nothing to see, the function gives nothing.

```json
{
  "thumbnails": [{ "call": "colors", "types": ["gpl"] }],
  "may": [{ "read": "shown", "why": "To draw the colors of the palettes in a folder" }]
}
```

```ts
import { plugin } from "glint";

/** A color in a line of its own: red, green and blue from 0 to 255, and its name. */
const COLOR = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\b/;

/** More than so many can't be told apart in a small picture. */
const MOST = 64;

export default plugin({
    thumbnails: {
        async colors(item) {
            const colors: string[] = [];
            for await (const line of item.lines()) {
                const color = COLOR.exec(line);
                if (color) colors.push(`rgb(${color.slice(1).join()})`);
                if (colors.length === MOST) break;
            }
            if (colors.length === 0) return;
            const across = Math.ceil(Math.sqrt(colors.length));
            const down = Math.ceil(colors.length / across);
            const squares = colors.map((color, at) => {
                const [x, y] = [at % across, Math.trunc(at / across)];
                return `<rect x="${x}" y="${y}" width="1" height="1" fill="${color}"/>`;
            });
            return new TextEncoder().encode(
                `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${across} ${down}" shape-rendering="crispEdges">
                    ${squares.join("")}
                </svg>`,
            );
        },
    },
});
```

## A column out of what is in the files

It is asked for every file on the screen, so it reads the first bytes and not all of them. `null` leaves a row empty.

```json
{
  "columns": [{ "label": "Sample rate", "call": "rate", "kind": "number", "types": ["wav"] }],
  "may": [{ "read": "shown", "why": "To read it from the sounds in the folder that is open" }]
}
```

```ts
import { plugin } from "glint";

export default plugin({
    columns: {
        async rate(item) {
            const head = await item.bytes(0, 28);
            if (head.length < 28) return null;
            return new DataView(head.buffer, head.byteOffset).getUint32(24, true);
        },
    },
});
```

## Marks on files

A function that gets the folder, and gives a word for some of the names in it. A mark for `"."` stands above the files.

```json
{
  "marks": [{ "call": "unfinished" }],
  "may": [{ "read": "shown", "why": "To see which downloads aren't finished" }]
}
```

```ts
import { plugin, type Marks } from "glint";

const TYPES = ["part", "crdownload", "partial"];

export default plugin({
    marks: {
        async unfinished(folder) {
            const marks: Marks = {};
            const items = await folder.list();
            for (const item of items.filter(({ type }) => TYPES.includes(type))) {
                marks[item.name] = { text: "unfinished", tone: "warn", tip: "Its download didn't come to its end" };
            }
            return marks;
        },
    },
});
```

## A page in the sidebar

It has a tab of its own. The person picks a folder for the plugin once, and it finds that one again next time. A right click on a file
has what can be done with it: first what the plugin says, then what Glint has for every file.

```json
{
  "places": [{ "label": "Largest files", "call": "largest", "icon": "chart-bar-decreasing" }],
  "may": [
    { "read": "picked", "why": "To look through the folders you pick" },
    { "plan": true, "why": "To recycle a file that you don't need" }
  ]
}
```

```ts
import { find, folders, plan, plugin, ui, type Item } from "glint";

export default plugin({
    places: {
        async largest({ progress, reveal }) {
            let largest: Item[] = [];

            async function look() {
                const files: Item[] = [];
                for (const folder of await folders.all()) {
                    await progress(`Looking through ${folder.name}`);
                    for await (const item of find(folder)) {
                        if (!item.isFolder) files.push(item);
                    }
                }
                largest = files.sort((a, b) => b.size - a.size).slice(0, 100);
            }

            async function pick() {
                if (await folders.pick("Where shall it look?")) await look();
            }

            async function recycle(file: Item) {
                const done = await plan("Recycle one of the largest files", [{ recycle: file }]);
                if (done.length) largest = largest.filter((other) => other !== file);
            }

            await look();
            return () => [
                largest.length === 0
                    ? "Pick a folder, and its largest files are here."
                    : ui.table(
                          [
                              { title: "Name", value: (item: Item) => item },
                              { title: "Folder", value: "parent" },
                              { title: "Size", value: "size", kind: "size" },
                          ],
                          largest,
                          {
                              open: (item) => reveal(item),
                              menu: [{ label: "Recycle…", icon: "trash", danger: true, press: recycle }],
                          },
                      ),
                ui.button("Pick a folder…", pick, { main: true, icon: "folder-search" }),
            ];
        },
    },
});
```

## Another look for Glint

With `beside`, the page is next to the files, so that the person sees at once what they change. The tiles are small windows of Glint,
each in a theme that Glint thinks up.

```json
{
  "places": [{ "label": "Looks", "call": "looks", "icon": "palette", "beside": true }],
  "may": [{ "looks": true, "why": "To try other looks, and to save the one you like" }]
}
```

```ts
import { looks, plugin, ui, type Theme } from "glint";

export default plugin({
    places: {
        async looks({ notify }) {
            let { theme, isDark } = await looks.now();
            const { accent } = await looks.colors(theme, isDark);
            let ideas = await looks.ideas({ isDark });
            let seed = 1;

            async function wear(other: Theme) {
                theme = other;
                await looks.wear(theme);
            }

            /** The same look with another color for what is selected. */
            function withAccent(accent: string): Theme {
                const side = isDark ? "dark" : "light";
                return { ...theme, style: { ...theme.style, [side]: { ...theme.style?.[side], accent } } };
            }

            async function thinkUpOthers() {
                seed += 1;
                ideas = await looks.ideas({ isDark, seed });
            }

            async function save() {
                notify(`Saved as “${await looks.save(theme)}”`);
            }

            return () => [
                ui.color("What is selected", accent, { change: (color) => wear(withAccent(color)) }),
                ui.tiles(ideas, {
                    size: "large",
                    pick: "one",
                    picture: (idea) => looks.picture(idea, { isDark }),
                    title: ({ name }) => name,
                    change: ([idea]) => idea && wear(idea),
                }),
                ui.button("Other ideas", thinkUpOthers, { icon: "shuffle" }),
                ui.button("Save", save, { main: true }),
            ];
        },
    },
});
```

## Answers from a server in Ctrl+K

With a `keyword`, it is asked only for what is typed after that: `gh glint`. A plugin that reaches a server needs one, so that
nothing the person types goes anywhere they don't expect.

```json
{
  "search": [{ "label": "Repositories on GitHub", "call": "repositories", "keyword": "gh" }],
  "may": [{ "reach": ["api.github.com"], "why": "To look for repositories on GitHub" }]
}
```

```ts
import { fetch, plugin } from "glint";

interface Repository {
    full_name: string;
    description: string | null;
    html_url: string;
}

export default plugin({
    search: {
        async repositories(text, { signal }) {
            const address = `https://api.github.com/search/repositories?per_page=10&q=${encodeURIComponent(text)}`;
            const answer = await fetch(address, { signal });
            if (!answer.ok) throw new Error(`GitHub answers ${answer.status}`);
            const { items }: { items: Repository[] } = await answer.json();
            return items.map(({ full_name, description, html_url }) => ({
                title: full_name,
                detail: description ?? "",
                run: ({ open }) => open(html_url),
            }));
        },
    },
});
```

## Something for a device in the network

`nearby` finds the devices in the person's network that answer at a port, and `fetch` reaches them by their addresses. This one
sends a sliced model to a 3D printer that runs Klipper.

```json
{
  "commands": [{ "label": "Send to a 3D printer…", "call": "send", "types": ["gcode"], "icon": "printer" }],
  "may": [
    { "read": "chosen", "why": "To send the files" },
    { "reach": "nearby", "why": "To find the printers in your network, and to send them the files" }
  ]
}
```

```ts
import { fetch, nearby, plugin, ui } from "glint";

/** Where Moonraker answers, which such printers have for this. */
const PORT = 7125;

/** What the printer at `address` is called. Something else that answers there has no name. */
async function nameOf(address: string): Promise<string | undefined> {
    try {
        const answer = await fetch(`http://${address}:${PORT}/printer/info`);
        return (await answer.json()).result.hostname;
    } catch {
        return undefined;
    }
}

export default plugin({
    commands: {
        async send({ items, notify, close }) {
            const send = async (address: string, name: string) => {
                for (const item of items) {
                    const form = new FormData();
                    form.append("file", new Blob([await item.bytes()]), item.name);
                    const upload = `http://${address}:${PORT}/server/files/upload`;
                    const answer = await fetch(upload, { method: "POST", body: form });
                    if (!answer.ok) throw new Error(`${name} answers ${answer.status}`);
                }
                notify(`${name} has it`);
                close();
            };
            const buttons = [];
            for (const address of await nearby(PORT)) {
                const name = await nameOf(address);
                if (name) buttons.push(ui.button(name, () => send(address, name)));
            }
            if (buttons.length === 0) return ui.text("No printer with Klipper answers in your network.");
            return [ui.text("Which printer gets it?"), ...buttons];
        },
    },
});
```

## In the person's language

`words` in `plugin.json` is for the texts there, and the function `words` for those in the code. What has no words in a language is
said as it is written.

```json
{
  "commands": [{ "label": "Count lines", "call": "count", "types": ["txt"], "icon": "list-ordered" }],
  "may": [{ "read": "chosen", "why": "To count the lines" }],
  "words": {
    "de": { "Count lines": "Zeilen zählen", "To count the lines": "Um die Zeilen zu zählen" }
  }
}
```

```ts
import { plugin, words } from "glint";

const say = words({
    en: { "{n} lines": { one: "{n} line", other: "{n} lines" } },
    de: { "{n} lines": { one: "{n} Zeile", other: "{n} Zeilen" } },
});

export default plugin({
    commands: {
        async count({ items }) {
            let n = 0;
            for (const item of items) {
                for await (const _ of item.lines()) n += 1;
            }
            return say("{n} lines", { n });
        },
    },
});
```
