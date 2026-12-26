# Everything a plugin can do

This is for looking things up. [The guide](GUIDE.md) goes from nothing to a plugin in the marketplace, and [the recipes](RECIPES.md)
are small plugins that work, to take parts from.

- [What is in the folder](#what-is-in-the-folder)
- [`plugin.json`](#pluginjson): [where a command is offered](#where-a-command-is-offered)
- [The code](#the-code): [pages](#pages) · [what the person reads](#what-the-person-reads) · [files](#files) ·
  [pictures](#pictures) · [programs](#programs) · [servers and passwords](#servers-and-passwords) ·
  [what a plugin keeps](#what-a-plugin-keeps) · [thumbnails](#thumbnails) · [columns and marks](#columns-and-marks) ·
  [Ctrl+K](#ctrlk) · [pages in the sidebar](#pages-in-the-sidebar) · [the look of Glint](#the-look-of-glint) ·
  [languages](#languages)
- [What a plugin may do](#what-a-plugin-may-do)
- [How much there is room for](#how-much-there-is-room-for)
- [Tests](#tests)
- [Packages from npm](#packages-from-npm)

Every function has its own words in [`sdk/glint.d.ts`](sdk/glint.d.ts). Your editor shows them while you write, as Glint puts that
file into your plugin's folder.

## What is in the folder

| File | What it is |
| :--- | :--- |
| `plugin.json` | What the plugin is called, what it adds to Glint, and what its code may do |
| `main.ts` | The code. It can have more files beside it: `import { read } from "./read.ts"` |
| `icon.svg` | Its icon: square, made of shapes alone, fine on light and on dark. Or `icon.png` with 256 × 256 pixels |
| `README.md` | Its page in the marketplace, in Markdown |
| `pictures/` | One to six pictures for that page (PNG, JPEG or WebP, 1 MB each), in the order of their names. The first is on its card |
| `CHANGELOG.md` | What is new, from the second version on |
| `test/` | Its [tests](#tests), if it has some: files that end in `.test.ts` |
| `DESIGN.md` | For a large one: how it is made, for whoever reads the code |
| `lib/` | [Packages from npm](#packages-from-npm), if it needs some |

Glint adds some files that are for you alone, and leaves them out when the plugin is sent in: `.glint`, `tsconfig.json`,
`AGENTS.md`, and all whose names begin with a dot.

## plugin.json

```json
{
  "$schema": "./.glint/plugin.schema.json",
  "glint": "1.0",
  "name": "Table Tools",
  "version": "1.0.0",
  "description": "Joins CSV and TSV tables into one, and shows what is in each of their columns",
  "author": "Ada",
  "license": "MIT",
  "categories": ["documents", "developer"],
  "main": "main.ts",
  "commands": [
    { "label": "Join tables", "call": "join", "types": ["csv", "tsv"], "atLeast": 2, "icon": "combine" }
  ],
  "previews": [
    { "label": "Columns", "call": "columns", "types": ["csv", "tsv"] }
  ],
  "columns": [
    { "label": "Rows", "call": "rows", "kind": "number", "types": ["csv"] }
  ],
  "may": [
    { "read": "chosen", "why": "To read the tables" },
    { "read": "shown", "why": "To count the rows for the column" },
    { "write": "beside", "why": "To write the joined table next to them" }
  ],
  "words": {
    "de": { "Join tables": "Tabellen verbinden", "Rows": "Zeilen" }
  }
}
```

| Key | What it says |
| :--- | :--- |
| `name`, `description`, `author` | What people read in the marketplace. The description is one line with 60 to 140 characters |
| `version` | Three numbers. A higher one is a new version |
| `glint` | The least version of Glint it needs |
| `license` | The license of the code, such as `MIT`. It has to be one that lets anybody read, change and pass on the code |
| `categories` | One to three of `pictures`, `documents`, `media`, `developer`, `places`, `order` and `looks` |
| `main` | The file that the code begins in |
| `may` | [What the code may do](#what-a-plugin-may-do) |
| `words` | The texts of this file in [other languages](#languages) |

What a plugin adds stands in one or more of these seven lists. Each `call` is the name of a function in the code, in the part that is
called as the list is:

```ts
import { plugin } from "glint";

export default plugin({
    commands: { join: async ({ items }) => { … } },
    previews: { columns: async ({ item }) => { … } },
    columns: { rows: async (item) => { … } },
});
```

| List | What it adds | Its keys | The function gets | And gives |
| :--- | :--- | :--- | :--- | :--- |
| `commands` | Commands in the right-click menus and in `Ctrl+K` | `label`, `call`, `icon`, `beside`, and [where it is offered](#where-a-command-is-offered) | `{ items, … }`: what was chosen | A page, or nothing |
| `previews` | Views of a type of file, beside Glint's own | `label`, `call`, `types` | `{ item, … }`: the file | A page |
| `thumbnails` | A picture in the place of a file's icon | `call`, `types` | An item, and `{ size }` | A picture, or nothing |
| `columns` | Columns in the list of files | `label`, `call`, `kind`, `types` | An item | Its value |
| `marks` | A word beside the names of files | `call` | A folder | Marks, by the names in it |
| `search` | Answers in `Ctrl+K` | `label`, `call`, `keyword` | The text | What was found |
| `places` | Pages of its own, in the sidebar | `label`, `call`, `icon`, `beside` | `{ show, … }` | A page |

An `icon` is the name of a sign at [lucide.dev](https://lucide.dev/icons), such as `file-stack`.
[`sdk/signs.d.ts`](sdk/signs.d.ts) has all of them, each with the words that people look for it by. Name the one that is right in
English: where the interface is read from the right, Glint turns arrows and chevrons around, so `arrow-left` leads back everywhere.

The `kind` of a column is `text`, `number`, `size`, `date`, `duration`, `yesno` or `code`: Glint writes and sorts the values by it.
With `"beside": true`, the page of a command or a place is shown beside the files, which stay in sight and can be used.

### Where a command is offered

A command is there only where it is of use:

- `types`: for files whose names end in one of these. Write them in small letters and without the dot. Without `types`, the command
  is for everything.
- `kinds`: `"files"`, `"folders"` or `"any"`. A command with `types` is for files alone, unless you say `"any"`: then it is for
  folders too.
- `scope`: `"items"` for the menu of files and folders, `"folders"` for that of the empty space in a folder, `"both"` for both. It
  is `"both"` without this, and `"items"` for a command that is for files: one with `types`, or with `"files"` for `kinds`.
- `within`: for what lies in a project of some kind. `[".git"]` is for all in a repository: one of these names has to lie beside
  the chosen items or in a folder above them. What lies in a chosen folder counts too.
- `atLeast` and `atMost`: for so many items. A command that joins files has `"atLeast": 2`.

## The code

It is TypeScript or JavaScript, and Glint runs it as it is. Types are only taken out, so there are no enums, namespaces or parameter
properties.

A plugin has no way to files, programs or servers by itself: it asks Glint, through the module `glint`, and gets what
[its rights](#what-a-plugin-may-do) allow. There is no `process`, no `Buffer`, no `node:fs` and no page of a browser. What reaches
nothing is there, as you know it: `TextDecoder`, `DataView`, `Intl`, `crypto.subtle`, `CompressionStream`, `URL`, timers.

### Pages

Glint draws whatever a plugin shows, so there is no HTML to write. A page looks like the rest of Glint, is right in the light and
in the dark, and works with the keyboard and with a screen reader.

```ts
return ui.page(
    "Words",
    ui.table(["Name", { title: "Size", kind: "size" }], rows),
    ui.button("Save as a table", save, { main: true, closes: true }),
);
```

| | |
| :--- | :--- |
| Texts | `ui.text` (Markdown), `ui.plain`, `ui.code`, `ui.note` |
| Values | `ui.facts`, `ui.table`, `ui.tiles`, `ui.bars` |
| Pictures | `ui.picture`, and `ui.compare` for two in one place |
| Fields | `ui.input`, `ui.secret`, `ui.number`, `ui.slider`, `ui.choice`, `ui.switch`, `ui.color` |
| The rest | `ui.button`, `ui.progress`, `ui.tabs`, `ui.dropped`, and `ui.columns` for up to three things side by side, but none in another |

- **Return a function when the page changes.** Glint calls it again after each function of the page, so your code only keeps its own
  variables: `return () => [`Pressed ${count} times`, ui.button("Again", () => void (count += 1))]`.
- **To show something before you are done**, call `show(() => …)`. The person can use that page while your function goes on. `show()`
  alone shows it anew, and can be called as often as you like.
- **Give values as they are:** `{ size: 1536 }`, a `Date`, a number, an item. Glint writes them as the person's Windows does, and
  sorts by them.
- **A line of code, a command or a checksum** is `{ code: "npm test" }`, or stands in a column with `kind: "code"`. Its letters are all
  as wide, its blanks stay, and it is read from the left in all languages.
- **Put names of files into a text as a template:** ``ui.text`**${item.name}** is empty` ``. So a `*` in a name stays a `*`.
- **A button's function gets what is filled in and ticked:** `({ fields, picked }) => …`. While it runs, nothing else on the page can
  be pressed. It is the function that the page had when the person saw it, though the page has changed since.
- **A table or tiles with `pick: "many"` have a box to tick for each row.** With `pick: "one"`, a press chooses a row, and the last one
  isn't chosen any more. `change` hears of both.
- **A right click on a row or a tile opens a menu.** `menu: [{ label: "Compare", icon: "scale", press: (file) => … }]` has what your
  plugin can do with that one, and `when: (file) => …` leaves an entry out where it doesn't fit. Below yours, Glint has its own for a
  file or a folder: open it, show where it is, copy its path. Glint knows an item that stands in the row, and `item: (row) => row.file`
  says what any other row is about. Of what your plugin may not reach, only the path can be copied.
- **Tiles whose pictures all have one shape** say which: `ratio: 16 / 9`. Then there is no empty room around them.
- **A field for a pattern, a query or a command** has `code: true`. Each of its letters is as wide as any other then.
- **A button with `small` shows only its `icon`.** `keys: "Ctrl+Z"` has these keys press it. The type of an `icon` is `Sign`, which you
  can import for your own functions.
- **A page can take files that are dropped on it:** `ui.dropped("Add them", (items) => …, { types: ["jpg"] })`. The plugin may read
  them like chosen ones. Nothing is to be seen of it until somebody holds files over the page.
- **The page of a command is a dialog.** `close()` closes it, and so does a button with `closes`.

### What the person reads

- `await progress(done, items.length, item.name)` belongs in whatever takes longer than a moment. The person sees how far it is, and
  can stop it there.
- `throw new Error("There are no tables in it")` is for the person: they read just that.
- Any other error, such as a `TypeError`, is a fault in the code. So is asking for something that the plugin may not do. The person
  reads only that there is one, and you find the rest on the plugin's page in Glint, with the file and the line.
- When the person stops a function or closes its page, everything that it has asked of Glint ends, and so does the function. What has
  to be put right even then goes into `tidy(() => …)`, which has ten seconds.
- In a loop that goes on after an error, let through what isn't for the person: `if (!isForPerson(error)) throw error`.
- `console.log` writes to the **Log** on the plugin's page.

### Files

- `item.text()`, `item.bytes(at, length)` and `item.json()` read a file. `item.lines()` and `item.stream()` are for files of any
  size.
- `item.beside("small.png").write(data)` writes a new file next to one. When the name is taken, it becomes `small (2).png`.
- `itemAt(film.beside("film.srt"))` is what lies next to a chosen file, or `null`. That needs `"read": "beside"`.
- `item.replace(data)` writes a file anew. The old one stays until all of the new one is there.
- `folder.list()` has what is in a folder, and `folder.walk()` all that is below it. `find(folder, { names, types, skip })` finds
  something there and is much faster, as Glint looks through the disk itself.
- `folder.total()`, `item.hash()` and `item.identity()` have Glint do the work: how large a folder is, whether two files are the
  same, and whether two paths lead to one file.
- **A plugin can't delete, move or rename by itself.** `plan(title, steps)` suggests it: Glint shows each step, the person agrees, and
  `Ctrl+Z` takes it back. Each step is for something that is there before any of them is done.
- `temporaryFolder()` is for what only the plugin's programs need. It is gone with the page.
- `inflate(bytes)` unpacks what PNG, PDF, ZIP and many other formats have inside.

### Pictures

`item.picture()` is a photo, a page of a PDF (`{ page: 3 }`) or a moment of a video (`{ at: 12 }`). `fit`, `crop`, `turn`, `adjust`,
`put` and the others say what is to be done with it. Glint does that when the picture is shown or written, so a plugin never holds
the pixels of a large photo, unless it asks for `pixels()`.

```ts
const small = item.picture().fit(1600).sharpen(20);
await item.beside(`${item.stem} small.jpg`).write(await small.encode("jpeg", { quality: 80 }));
```

What is in a picture on a page can be moved with the mouse and the arrow keys, and made larger with Ctrl and the wheel or with two
fingers. `drag` and `zoom` hear how far, and the page is drawn anew after them. `zoom` also gets the place that the person points at,
so that it can stay where it is:

```ts
let [east, scale] = [0, 1];
return () =>
    ui.picture(mapOf(east, scale), "A map", {
        drag: (across) => void (east -= across / scale),
        zoom: (times, { across }) => {
            east += ((across - 0.5) * (1 - 1 / times)) / scale;
            scale *= times;
        },
    });
```

Where dragging does something else, such as turning a model, `pan` hears of the right button and of Shift.

If it takes long to draw, give a function in place of the picture. `({ isMoving }) => …` is told whether the person moves it just
now, so it can draw a smaller one until they rest.

A picture can also have up to 50 `handles` to move, as the corners of what is cut out. `move` hears where one is now, from 0 at the
left and the top to 1 at the other side. `draw` hears where the person draws a line.

### Programs

- `await run("git", ["log", "--oneline"], { in: folder })` runs a program that `"run"` names, without a shell: there is nothing to
  escape. The folder can be any, whatever the plugin may read itself. `.lines()` reads what the program says while it runs.
- `canRun("git")` says whether it is on this PC.
- To have a program write a file, give `write` a function: the file is there once it is whole, and there is none when the program
  fails.

  ```ts
  await item.beside(`${item.stem}.mp3`).write((path) => run("ffmpeg", ["-y", "-i", item.path, path]));
  ```

- `open(folder, { with: "code" })` starts a program for the person. It goes on without the plugin.

### Servers and passwords

- `fetch` reaches the hosts that `"reach"` names, by HTTPS. No cookies are kept, and there is no CORS.
- With `"reach": "added"`, the person says which servers: `servers.add("https://files.example.com")` asks them.
- With `"reach": "nearby"`, `nearby(8123)` finds the devices in the person's network that answer at this port, such as
  `["192.168.1.7"]`. `fetch` reaches them by these addresses only, not by a name. Such a device has made its own certificate,
  so `https` hides what is sent, but it doesn't prove whose device it is.
- `secrets` keeps passwords and keys, locked with the person's sign-in to Windows.
- `open("https://…")` opens a page in the browser. If `"reach"` doesn't name its host, Glint asks first and shows where it leads.

### What a plugin keeps

`store.get(key)` and `store.set(key, value)` keep whatever JSON can say from one time to the next. `folders.pick()` and
`files.pick()` have the person pick a folder or a file, and the plugin can come back to those: `folders.all()`. The person sees on
the plugin's page what they gave it, and can take it back there.

### Thumbnails

They stand in the place of the icons where files are tiles, and small ones in the list. The function gets a file once somebody sees
it, and gives what [`ui.picture`](#pictures) takes: a picture with `size` pixels each way at most, the bytes of a PNG, a JPEG or an SVG,
or pixels. When it gives nothing, or takes over twenty seconds, the file has what Windows has for it.

- **Leave the ground see-through.** The same picture is there in light and in dark, and a thing without a ground looks right in both.
- What was drawn is kept until the file or the plugin changes. When the person has changed a setting that the pictures go by, call
  `renewThumbnails()`: then all of them are drawn anew.
- One that has other files in it too, such as the colors of a model, is drawn again when the person comes back to a folder that has
  changed, and with `F5`. To read those files, the plugin needs `"read": "beside"` next to `"read": "shown"`.
- What is only online isn't downloaded for this.

### Columns and marks

They run for whatever folder is open, so they have to be quick. Read a file's first bytes, not all of them. A value that takes over
ten seconds is left out, and what is only online isn't downloaded.

- A column gives a value for one item. `null` leaves the row empty.
- A mark is a word or two: `{ "a.txt": "new" }`, or `{ "a.txt": { text: "new", tone: "good", tip: "Made today" } }`. A mark for `"."`
  stands above the files, and is about the folder.

Glint asks again when something in the folder has changed, when a command of the plugin has run, and when the person comes back to
Glint.

### Ctrl+K

The function gets what the person types, and gives what it finds: `{ title, detail, open }` opens a file or a folder, and
`{ title, detail, run }` calls a function, which can show a page as that of a command does.

With a `keyword`, it is asked only for what comes after that word: with `"keyword": "gh"`, the person types `gh glint`. A plugin that
reaches servers needs one for each search, as people type the names of their folders there too.

### Pages in the sidebar

A place has a row in the sidebar, under **Plugins**, and its page opens in the tab. What it does goes on while the person is
elsewhere, and a page in which nothing runs stays for five minutes. A folder that it opens is shown in the same tab, and Back leads
to the page again.

### The look of Glint

With `"looks": true`, a plugin can change what Glint looks like. `looks.now()` is the look that there is, and `looks.wear(theme)` puts
on another at once, often enough for a slider that is dragged. A look is a theme as [the file of one](https://github.com/shadijhade/glint-themes/blob/master/OPTIONS.md)
has it:

```ts
const { theme } = await looks.now();
const { style = {} } = theme;
const wear = (accent) => looks.wear({ ...theme, style: { ...style, light: { ...style.light, accent } } });
return ui.color("Accent", "#db2777", { change: wear });
```

- The person can always bring back the look that was there before they opened the page.
- `looks.picture(theme)` is a small window of Glint in that theme, for `ui.picture` and for tiles.
- `looks.saved()` and `looks.shared()` are the themes that the person has saved and those of the gallery, and `looks.save(theme)` adds
  one. `looks.ideas({ words: "a forest at night" })` thinks up new ones.
- `looks.read(text)` also reads the colors of a theme for VS Code, Windows Terminal or base16.
- A place with `"beside": true` is the right one for its page: the person sees each change as they make it.

### The person's own agent

With `"agents": true`, a page can have tools for an agent that the person has on their PC: Claude Code, Gemini CLI, opencode, or
another that speaks MCP. The agent has these tools and none of its own, so it does what the page lets it do, and reaches no files:

```ts
await agents.offer({
    about: "A page with one color, the accent of Glint. The person sees each change at once.",
    tools: [
        {
            name: "set_accent",
            about: "Gives Glint another accent, and says which one it was before",
            takes: { type: "object", properties: { color: { type: "string" } }, required: ["color"] },
            async does({ color }) {
                const { theme, isDark } = await looks.now();
                const { accent } = await looks.colors(theme, isDark);
                const side = isDark ? "dark" : "light";
                await looks.wear({ ...theme, style: { ...theme.style, [side]: { ...theme.style?.[side], accent: color } } });
                return `It was ${accent}`;
            },
        },
    ],
});
const { text } = await agents.ask("claude", "An accent as warm as candlelight");
```

- `agents.found()` says which agents there are on this PC. `agents.ask` starts one, which costs the person money or a part of what they
  have paid for. So it works only in the function of a button or another block that they pressed.
- `ask` throws where the agent isn't signed in, has reached a limit or can't go on. The error says so in words for the person, and
  the page shows them by itself.
- An agent can do as much as its tools can. Give it one that looks as well: a tool can answer with pictures.
- What a tool throws is told to the agent, which then tries it in another way. Say in the error what would be right.
- A page beside the files goes on out of sight when the person closes it while an agent works for it. `isInSight` says whether they
  see it, and with `notify` they hear that it is done.
- `offer` gives back what the person enters in an agent that Glint can't start: a program, and the words after it.
- In a test, `startGlint({ agents: … })` plays the agent.
- [Names from the person's own agent](RECIPES.md#names-from-the-persons-own-agent) is a whole plugin with this.

### Languages

`words` in `plugin.json` has the texts of that file in other languages. In the code, `words({ de: { … } })` makes a function that says
a sentence in the person's language, also with numbers in it. What has no words is said as it is written, so English alone is fine.

Tables, facts and columns write numbers, sizes and dates as the rest of Glint does. In a sentence, `format.number`, `format.size` and
`format.date` do. For what these can't, give `app.locale` to `Intl`: it has the person's region, with the clock and the calendar that
they have set in Windows.

Glint speaks English, Arabic (`ar`), Chinese (`zh-CN`), German (`de`), Hebrew (`he`), Polish (`pl`), Portuguese (`pt-BR`), Russian
(`ru`), Spanish (`es`) and Turkish (`tr`).

## What a plugin may do

Each entry of `may` is one right, with a `why` that people read before they install the plugin. Without any, the code can only
calculate, and show what a file is called.

| Right | What it allows |
| :--- | :--- |
| `"read": "chosen"` | To read the files and folders that a command or a preview is for |
| `"read": "beside"` | To read what lies next to the chosen files, and in the folders there: subtitles, or the pictures that a file names |
| `"read": "shown"` | To read what is in the folders that are open, for thumbnails, columns and marks. With `beside` also what lies next to a file there |
| `"read": "picked"` | To read the files and folders that the person picks for the plugin |
| `"read": ["%APPDATA%/Code/storage.json"]` | To read this place |
| `"write": "beside"` | To write new files next to the chosen ones, or into a chosen folder |
| `"write": "chosen"` | To write the chosen files anew. New files next to them need `beside` too |
| `"write": "picked"` | To write into the folders that the person picks |
| `"plan": true` | To suggest what to move, copy, rename or recycle |
| `"looks": true` | To change how Glint looks, and to save themes |
| `"agents": true` | To offer tools to the person's own agent, such as Claude Code, and to ask it for something |
| `"reach": ["api.github.com"]` | To reach these hosts |
| `"reach": "added"` | To reach the servers that the person adds |
| `"reach": "nearby"` | To find and to reach the devices in the person's network |
| `"run": ["git"]` | To start these programs |

- **Ask for as little as you can.** A plugin that starts programs can do whatever the person can, and Glint says so.
- When a new version asks for more, the person is asked again before they get it.
- No plugin writes programs, libraries or shortcuts. A script that it writes has Windows' mark for what came from the internet, so
  that Windows asks before somebody runs it. With `write(data, { downloaded: true })` any file has that mark: say so of what a
  stranger sent, as the files in a mail.

## How much there is room for

| | |
| :--- | :--- |
| The plugin's own files | 4 MB, and 20 MB with `lib`. 500 files |
| Commands, previews, columns | 50, 20 and 20 |
| Places, searches, marks, thumbnails | 10, 5, 5 and 5 |
| Memory | About 380 MB for what the code holds, and 1 GB with files and pictures as bytes |
| Read a file at once | 256 MB. `stream()` and `lines()` have no end |
| On a page | 200 blocks, 5,000 rows, 2,000 tiles, 100 columns, 12 tabs |
| A picture | 200 steps and 200 million pixels, and `pixels()` for 16 million |
| A plan | 10,000 steps |
| `open`, `reveal`, `copy` and questions to the person | 10 in one function |
| `store` | 1,000 values and 10 MB |
| Programs at the same time | 8. The next waits for one of them |

A function has as long as it needs, except for a thumbnail (twenty seconds), a column (ten seconds for each value), marks (half a
minute) and `Ctrl+K` (one second).

## Tests

A plugin doesn't have to have any. They are worth it for what is hard to try by hand, and they need no Glint: `glint/test` has files
that are made up, and presses what you say.

```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

test("the pictures are written next to the old ones", async () => {
    const files = { "C:\\cat.png": { width: 4000, height: 3000 } };
    const glint = await startGlint({ plugin, manifest, files });
    const page = await glint.run("Make smaller…", "C:\\cat.png");
    await page.fill("Width", 800);
    await page.press("Write");
    assert.ok(glint.has("C:\\cat small.jpg"));
});
```

- What the plugin may not do in Glint, it can't do in a test either. A command can be run only for items that Glint offers it for.
- Programs, servers, devices and what the person picks or agrees to are made up too:
  `startGlint({ programs, network, nearby, picks, agrees, … })`.
- `page.stop(({ done }) => done === 3)` stops a function halfway, to see that nothing is left behind.
- `page.drag(0.5)`, `page.pan(0.5)` and `page.zoom(2)` do what the mouse does with a picture, and `page.drop("C:\\cat.png")` drops
  files on the page.
- A test can also call a function of yours by itself, with `glint.item("C:\\cat.png")`.

[`sdk/test.d.ts`](sdk/test.d.ts) has the rest, and [the recipes](RECIPES.md) have [a test each](tools/test/recipes).
`.glint\check.cmd` in the plugin's folder runs them, and so does the check when you send the plugin in.

## Packages from npm

Most plugins need none. If yours does, put the package's files into `lib/<name>`, exactly as npm has them and with the license, and
say in `lib/lib.json` which version that is: `{ "fflate": "0.8.2" }`. Then import the file:

```ts
import { unzipSync } from "./lib/fflate/esm/browser.js";
```

The check compares each file with npm. What a package needs of Node or of a browser's page isn't there.
