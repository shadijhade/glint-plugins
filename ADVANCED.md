# Build a large plugin

For coding agents, and for people who want to go beyond a small one. [The guide](GUIDE.md) makes a plugin in minutes. This page is
about one with several pages, its own file formats, servers or programs, and thousands of lines: how to plan it, lay it out, test it
without Glint's window, and get it through the review.

Plugins of that size are here already. These files show how they do the hard parts:

| For | Look at |
| :--- | :--- |
| One page that leads to another, and back | [`desk.ts`](https://github.com/shadijhade/glint-plugins/blob/servers-1.2.1/plugins/servers/pages/desk.ts) in Servers & Buckets 1.2 |
| Many tabs, a file for each | [`studio.ts`](https://github.com/shadijhade/glint-plugins/blob/theme-studio-1.7.0/plugins/theme-studio/pages/studio.ts) in Theme Studio 1.7 |
| Ten languages | [`words.ts`](https://github.com/shadijhade/glint-plugins/blob/git-1.4.1/plugins/git/words.ts) and [`words/`](https://github.com/shadijhade/glint-plugins/tree/git-1.4.1/plugins/git/words) in Git 1.4 |
| What is left on a server after a stop | [`leftovers.ts`](https://github.com/shadijhade/glint-plugins/blob/servers-1.2.1/plugins/servers/leftovers.ts) in Servers & Buckets 1.2 |
| Readers of binary formats, and files larger than memory | [`readers/`](https://github.com/shadijhade/glint-plugins/tree/data-peek-1.2.1/plugins/data-peek/readers) in Data Peek 1.2 |
| A server and a program that are made up for tests | [`made-s3.ts`](https://github.com/shadijhade/glint-plugins/blob/servers-1.2.1/plugins/servers/test/made-s3.ts), [`repository.ts`](https://github.com/shadijhade/glint-plugins/blob/git-1.4.1/plugins/git/test/repository.ts) |

If you have an assistant write it, [the guide has the words to begin with](GUIDE.md#with-a-coding-agent).

- [If you are a coding agent](#if-you-are-a-coding-agent)
- [1. Set it up](#1-set-it-up)
- [2. Plan before you write](#2-plan-before-you-write)
- [3. Lay out the code](#3-lay-out-the-code): [a whole example](#a-whole-example)
- [4. Pages that hold up](#4-pages-that-hold-up)
- [5. Long work](#5-long-work)
- [6. Files](#6-files)
- [7. Programs and servers](#7-programs-and-servers)
- [8. Test it](#8-test-it)
- [9. Try it in Glint](#9-try-it-in-glint)
- [10. When it is done](#10-when-it-is-done)
- [11. Send it in](#11-send-it-in), and [when changes are asked for](#when-changes-are-asked-for)

## If you are a coding agent

Before you write code, read [`sdk/glint.d.ts`](sdk/glint.d.ts), all of it: it is the whole module, with examples. Don't guess at names
or options. In a plugin that Glint made, it is `.glint/glint.d.ts`. Look into the others when you need them:

- [`sdk/begin/AGENTS.md`](sdk/begin/AGENTS.md): the rules that all code of plugins keeps to. It is short, so read it too.
- [`sdk/plugin.schema.json`](sdk/plugin.schema.json) for `plugin.json`, and [`sdk/test.d.ts`](sdk/test.d.ts) for tests
- [`sdk/signs.d.ts`](sdk/signs.d.ts) for the name of an `icon`. It is long, so search it for a word such as "undo"
- [REFERENCE.md](REFERENCE.md) for rights and limits, and [RECIPES.md](RECIPES.md) for small plugins that work

Whoever has only the web finds all of it in one file: <https://shadijhade.github.io/glint-plugins/llms-full.txt>.

- **This isn't Node, a browser or an extension of Visual Studio Code.** All that reaches files, programs or servers comes from
  `glint`. There is nothing to install.
- **A plugin can't delete, move or rename.** It suggests that with `plan`. Don't look for a way around it with a program.
- **Never change a test to make a failure go away.** Find out why it fails.
- **A check without faults isn't a finished plugin.** [It doesn't see everything](#what-the-check-doesnt-see).
- **Say what you haven't tried.** If nobody has looked at the plugin in Glint's window, say that.

Work in this loop, and finish one feature before you begin the next:

1. Write the calculating part and its test.
2. Write its page and a test that uses the page as a person does.
3. Run `deno task check <id>`, and put right all that it says.
4. Read your change once more: is there a file that can't be read, an empty result, a stop halfway?

## 1. Set it up

**With Glint:** press `Ctrl+K`, choose **Make a plugin**, and open its folder in your editor or give it to your agent.
`.glint\check.cmd` in there is the check.

**Without Glint,** as agents often work, all that is needed is Git and [Deno](https://deno.com) 2.9.10 or later:

```sh
git clone https://github.com/shadijhade/glint-plugins
cd glint-plugins
deno task make subtitle-times --begins command --name "Subtitle Times" --author "Ada"
deno task check subtitle-times
```

`--begins` is one of `command`, `preview`, `column`, `marks`, `place` and `search`. More can come later. The plugin is in
`plugins/subtitle-times` and works already. Its code, `description`, `README.md` and icon are those of a small sample: replace them all.
To add another kind of thing, put a list such as `"thumbnails"` into `plugin.json`, and the function that it names into `main.ts`.

The examples below say `deno task check`; with Glint, that is `.glint\check.cmd`.

Choose the folder's name with care, as it can't be changed once the plugin is out: 2 to 40 small letters and digits, with single
dashes. It must not be nearly that of another plugin.

## 2. Plan before you write

Write a short `DESIGN.md` in the plugin's folder and have the person agree to it. It stays there: whoever reads the code for the
marketplace begins with it. A page is enough: these four answers, what is where in the code, and what was decided and why. The check
doesn't ask for it, but a reviewer will.

**What is it for?** One sentence, and what it leaves out on purpose. Look through [the marketplace](https://shadijhade.github.io/glint-plugins/)
too: what another plugin does already in the same way is turned down.

**Where does each feature belong?**

| The person wants to… | That is a |
| :--- | :--- |
| do something with files that they chose | command |
| look into a file while going through a folder | preview |
| find a file by what it looks like | thumbnail |
| compare or sort files by a value | column |
| see at a glance what state files are in | mark |
| come back to something that has no file, such as a server or a project | place |
| jump to something by its name | search |

A few commands with a page each are better than many without. There is room for 50, but the menu of a file is short.

**Which rights does it need?** One line for each, with the feature that needs it. A right without a feature goes. Prefer the narrow
one: `chosen` to `picked`, a host to `added`, and calculating it yourself to `run`. A plugin with `run` can do whatever the person can,
so its review takes longer.

**Can it be done at all?** These can't, so find out now rather than after a week:

- Drawing into Glint's window in any way but with `ui`, or changing Glint's own menus, lists and keys.
- Watching folders or doing something by the clock while nobody uses the plugin.
- Asking before the person closes a page with changes in it. Say on the page that they aren't saved, or keep them in `store`.
- WebSockets, listening for connections, and `Worker`. There is `fetch`, and `run` for programs.
- Native libraries, and programs that come along with the plugin. It can run one that is on the PC, and say how to get it.
- More than [there is room for](REFERENCE.md#how-much-there-is-room-for): 4 MB of own files, 500 files, 1 GB of memory.

Try the riskiest part first and alone, such as the reader of a format or the sign-in to a server.

## 3. Lay out the code

```
my-plugin/
  plugin.json       what it adds and may do
  main.ts           says which function is for what, and nothing else
  words.ts          the sentences, for all languages
  words/de.ts       one file for each language, if there are several
  pages/            what the person sees: one file for each page
  readers/ …        what calculates: named for what it is about
  test/             its tests, and what they make up
  DESIGN.md  README.md  icon.svg  pictures/
  CHANGELOG.md      from the second version on
```

- **Keep what calculates apart from what shows.** Files in `readers/` take bytes, texts or lines and give values. They know nothing of
  `ui`. So they are tested in milliseconds, and a page can change without them.
- **Imports lead one way:** `main.ts` → `pages/` → what calculates. All of them may import `words.ts`, as a reader has to say what is
  wrong with a file. `say` works in tests of a function alone too, in English.
- **One thing in each file.** Somebody has to read all of it before it comes in. The plugins here stay below some 300 lines a file, and
  120 characters a line. The check only refuses lines with more than 400.

### A whole example

A small plugin that is laid out like a large one. It moves the times of subtitles, for those rows that are ticked, with a way back, and
saves over the file without losing a letter. The tests of this repository run it as it stands here.

**`plugin.json`**

```json
{
  "$schema": "../../sdk/plugin.schema.json",
  "name": "Subtitle Times",
  "version": "1.0.0",
  "description": "Moves the times of subtitles, all of them or some, and saves them in the same file",
  "author": "Ada",
  "license": "MIT",
  "glint": "1.0",
  "categories": ["media"],
  "main": "main.ts",
  "commands": [
    { "label": "Move subtitles…", "call": "move", "types": ["srt"], "atMost": 1, "icon": "captions" }
  ],
  "may": [
    { "read": "chosen", "why": "To read the subtitles" },
    { "write": "chosen", "why": "To save the new times in the same file" }
  ]
}
```

**`main.ts`**

```ts
// Subtitle Times: a command that moves the times of subtitles.

import { plugin } from "glint";
import { move } from "./pages/move.ts";

export default plugin({ commands: { move } });
```

**`words/de.ts`**

```ts
// The plugin's sentences in German.

export const de = {
    "Move {n} subtitles": { one: "{n} Untertitel verschieben", other: "{n} Untertitel verschieben" },
    "By how much": "Um wie viel",
    Undo: "Rückgängig",
    Save: "Speichern",
};
```

**`words.ts`**

```ts
// What the plugin says to the person. A sentence without words in their language is said in English.

import { words } from "glint";
import { de } from "./words/de.ts";

const en = { "Move {n} subtitles": { one: "Move {n} subtitle", other: "Move {n} subtitles" } };

export const say = words({ en, de });
```

**`subtitles/srt.ts`**

```ts
// Reads and writes SubRip (.srt). It knows nothing of pages, so it is tested by itself.

import { say } from "../words.ts";

export interface Cue {
    /** When it comes and goes, in milliseconds. */
    readonly start: number;
    readonly end: number;
    readonly text: string;
}

const TIMES = /^(\d+):(\d\d):(\d\d)[,.](\d{3}) --> (\d+):(\d\d):(\d\d)[,.](\d{3})/;

/** The text in `bytes`. One that isn't UTF-8 would lose letters when it is saved, so it isn't read at all. */
export function decoded(bytes: Uint8Array): string {
    try {
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
        throw new Error(say("The file isn't in UTF-8. Save it as that in an editor first"));
    }
}

export function read(text: string): Cue[] {
    const blocks = text
        .replace("\uFEFF", "")
        .replaceAll("\r\n", "\n")
        .split(/\n{2,}/);
    return blocks
        .filter((block) => block.trim() !== "")
        .map((block, at) => {
            const [, times = "", ...lines] = block.replace(/^\n+/, "").split("\n");
            const found = TIMES.exec(times)?.slice(1).map(Number);
            if (!found) throw new Error(say("Subtitle {n} has no times", { n: at + 1 }));
            const [start, end] = [found.slice(0, 4), found.slice(4)].map(
                ([h, m, s, ms]) => ((h * 60 + m) * 60 + s) * 1000 + ms,
            );
            return { start, end, text: lines.join("\n").trimEnd() };
        });
}

/** The `cues` as a file, which begins and has its lines end as the text `before` does. */
export function written(cues: readonly Cue[], before: string): string {
    const blocks = cues.map(({ start, end, text }, at) => `${at + 1}\n${clock(start)} --> ${clock(end)}\n${text}\n`);
    const text = blocks.join("\n");
    return (
        (before.startsWith("\uFEFF") ? "\uFEFF" : "") + (before.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text)
    );
}

/** `01:02:03,004`. A text sorts rightly too, as all have as many digits. */
export function clock(time: number): string {
    const [h, m, s] = [time / 3_600_000, (time / 60_000) % 60, (time / 1000) % 60];
    const two = (number: number) => String(Math.floor(number)).padStart(2, "0");
    return `${two(h)}:${two(m)}:${two(s)},${String(time % 1000).padStart(3, "0")}`;
}
```

**`pages/move.ts`**

```ts
// The page of "Move subtitles…": the subtitles as they are now, what moves them, and the way back.

import { type Call, type Filled, type Page, ui } from "glint";
import { clock, type Cue, decoded, read, written } from "../subtitles/srt.ts";
import { say } from "../words.ts";

export async function move({ items: [chosen] }: Call): Promise<() => Page> {
    // All that the page shows is in these. The function at the end only says how that looks.
    let item = chosen;
    const before = decoded(await item.bytes());
    let cues: readonly Cue[] = read(before);
    let saved = cues;
    const past: (readonly Cue[])[] = [];
    /** The numbers of those that are ticked. A row that has changed is another one to Glint, so they are kept here. */
    let ticked = new Set<number>();

    function shift({ fields }: Filled) {
        if (!fields.by) throw new Error(say("Type by how much to move them"));
        const by = Math.round(fields.by * 1000);
        const moved = ({ start, end, text }: Cue) => ({ start: start + by, end: end + by, text });
        const changed = cues.map((cue, at) => (ticked.size === 0 || ticked.has(at) ? moved(cue) : cue));
        if (changed.some(({ start }) => start < 0)) throw new Error(say("One would come before the film begins"));
        past.push(cues);
        cues = changed;
    }

    async function save() {
        item = await item.replace(written(cues, before));
        saved = cues;
    }

    return () => {
        const rows = cues.map((cue, at) => ({ at, from: clock(cue.start), to: clock(cue.end), text: cue.text }));
        return ui.page(
            say("Times of {name}", { name: item }),
            ui.number(say("By how much"), null, { id: "by", unit: "s", hint: say("Less than 0 is earlier") }),
            ui.button(say("Move {n} subtitles", { n: ticked.size || cues.length }), shift),
            cues !== saved && ui.note(say("Your changes aren't saved yet"), "warn"),
            ui.table(
                [
                    { title: say("From"), value: "from" },
                    { title: say("To"), value: "to" },
                    { title: say("Text"), value: "text" },
                ],
                rows,
                {
                    id: "cues",
                    pick: "many",
                    picked: rows.filter(({ at }) => ticked.has(at)),
                    change: (picked) => void (ticked = new Set(picked.map(({ at }) => at))),
                },
            ),
            ui.button(say("Undo"), () => void (cues = past.pop() ?? cues), {
                icon: "undo-2",
                keys: "Ctrl+Z",
                off: past.length === 0,
            }),
            ui.button(say("Save"), save, { main: true, icon: "save", off: cues === saved }),
        );
    };
}
```

**`test/srt.test.ts`**

```ts
// The reader and the writer, without any page.

import assert from "node:assert/strict";
import { test } from "node:test";
import { decoded, read, written } from "../subtitles/srt.ts";

const FILE =
    "\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHi\r\nthere\r\n\r\n2\r\n01:00:00,000 --> 01:00:01,000\r\nBye\r\n";

test("what was read is written as it was, with its mark and its ends of lines", () => {
    assert.deepEqual(read(FILE)[0], { start: 1000, end: 2500, text: "Hi\nthere" });
    assert.equal(written(read(FILE), FILE), FILE);
});

test("a file that is broken, or that would lose letters, ends in a sentence", () => {
    assert.throws(() => read(`${FILE}\r\nnothing`), /Subtitle 3 has no times/);
    assert.throws(() => decoded(Uint8Array.of(0x4d, 0xfc)), /isn't in UTF-8/);
});
```

**`test/move.test.ts`**

```ts
// The page, used as a person does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { startGlint } from "glint/test";
import manifest from "../plugin.json" with { type: "json" };
import plugin from "../main.ts";

const FILM = "C:\\film.srt";
const TEXT = "1\n00:00:01,000 --> 00:00:02,000\nHi\n\n2\n00:00:05,000 --> 00:00:06,000\nBye\n";

async function opened(language = "en") {
    const glint = await startGlint({ plugin, manifest, language, files: { [FILM]: TEXT } });
    const page = await glint.run("Move subtitles…", FILM);
    const starts = () => page.rows.map(([from]) => from);
    return { glint, page, starts };
}

test("only what is ticked moves, and it stays ticked", async () => {
    const { page, starts } = await opened();
    await page.tick(1);
    await page.fill("by", 1.5);
    await page.press("Move 1 subtitle");
    assert.deepEqual(starts(), ["00:00:01,000", "00:00:06,500"]);
    assert.deepEqual(page.list("cues").ticked, [1]);
});

test("a change is taken back, and only a whole one is saved", async () => {
    const { glint, page, starts } = await opened();
    await page.fill("by", -2);
    await assert.rejects(page.press("Move 2 subtitles"), /before the film begins/);
    await page.fill("by", 1);
    await page.press("Move 2 subtitles");
    await page.press("Undo");
    assert.deepEqual(starts(), ["00:00:01,000", "00:00:05,000"]);
    assert.equal(glint.text(FILM), TEXT);
    await page.fill("by", 1);
    await page.press("Move 2 subtitles");
    await page.press("Save");
    assert.match(glint.text(FILM), /^1\n00:00:02,000 --> 00:00:03,000\nHi\n\n2\n00:00:06,000 --> 00:00:07,000\nBye\n$/);
});

test("it speaks German", async () => {
    const { page } = await opened("de");
    assert.ok(page.buttons.includes("2 Untertitel verschieben"));
});
```

## 4. Pages that hold up

- **The page is a function of your variables.** Change the variables, and Glint draws the page again. Don't keep blocks to change them
  later.
- **Give fields, tables and tiles an `id`** when labels are translated or things come and go above them. What the person has typed
  belongs to that id. An id is there once on a page.
- **A tick is lost when its row looks different.** In a table, Glint knows a row by its values. If your plugin changes rows that can be
  ticked, keep what is ticked yourself: take it from `change`, and give it as `picked` each time.
  [The example](#a-whole-example) does that.
- **The `menu` of a row is a short way, and never the only one.** Nobody sees it before a right click. What matters has a button too,
  or is on the page that a double click opens.
- **Several pages in one:** keep a list of functions, each a page, and show the last. "Back" or "Cancel" takes one away and has
  `keys: "Escape"`. [`desk.ts`](https://github.com/shadijhade/glint-plugins/blob/servers-1.2.1/plugins/servers/pages/desk.ts) does it in thirty lines.
- **Several sides of one thing:** `ui.tabs` first on the page, and a file for each tab.
  [`studio.ts`](https://github.com/shadijhade/glint-plugins/blob/theme-studio-1.7.0/plugins/theme-studio/pages/studio.ts) has ten of them.
- **Two functions can overlap:** a page that is shown while the command's own function goes on can be used already. When an answer
  arrives, look whether it is still wanted, and throw it away if not:

  ```ts
  let latest = 0;
  async function choose(table: string) {
      const mine = ++latest;
      const read = await firstRowsOf(table);
      if (mine === latest) rows = read;
  }
  ```

- **Nothing to show, still at work, and failed** are three different pages. Say each.
- **Undo** for what the person makes on a page: never change a value in place, keep the ones before in a list, and give a button
  `keys: "Ctrl+Z"`. While the cursor is in a field, these keys take back what the person did last: what they typed there, or else
  what they pressed on the page. `Ctrl+Y` does the same for a button that has it. Turn the button `off` while there is nothing to
  take back: the field has the keys for its typing then.
- **`ui.text` and texts by themselves are Markdown, `ui.note` and `ui.plain` aren't.** Put names of files into Markdown only as a
  template: ``ui.text`**${name}**` ``.
- **`open`, `reveal`, `copy`** and what asks the person work ten times in one function at most. Reveal one of a hundred files, not all.
- **Say what a button does:** "Convert 12 files", not "OK". Use `danger` for what can't be taken back.
- Don't write numbers, sizes and dates yourself. Give them as they are, or use `format` inside a sentence. A `duration` in a table is
  shown in whole seconds. Where parts of one matter, write a text whose parts always have as many digits, so that it sorts rightly.
- Facts of one thing in one line, "1920 × 1080, 30 fps, HDR", are `format.facts([size, rate, isHdr && "HDR"])`. It has the comma of
  the person's language, and leaves out what isn't known.
- `ui.number` takes decimals, with the person's own mark.

**What lives how long:**

| Where | Until |
| :--- | :--- |
| Variables in the function that shows a page | The page is closed |
| Variables of a file (`const cache = new Map()`) | Glint ends the plugin's process, some time after its last use, or a file is saved while you work on it. All its pages share them |
| `temporaryFolder()` | The command's page is closed |
| `store`, `secrets`, `folders`, `files` | The person takes them away |

So what is in a variable of a file can speed things up and must never be missed. What `store` has was perhaps written by an older
version of your plugin: keep a number with it that says how it is laid out, and begin anew with what you can't read.

## 5. Long work

- **`await progress(done, of, name)`** in each round of what takes longer than a moment. The person sees it and can stop there. In a
  long calculation, call it every some thousand steps, not in each.
- **After a stop, all is as if the rest had never begun.** Files that were written whole stay, and there is no half of one: `write`
  sees to that. What a program or a server was left with is put right in `tidy(…)`, which has ten seconds.
- **One that fails is no reason to give up the others.** Collect what failed with its reason, and show it at the end. Pass on what isn't
  for the person: `if (!isForPerson(error)) throw error`.
- **Errors for the person** say what is wrong and what they can do, in their words: `throw new Error("The file is encrypted")`. An
  `assert` or a `TypeError` of yours is a fault, and the person reads only that there is one.
- **Pressed again after a stop,** it goes on with what is left. Keep what is done in a `Set` of the page, or else the second round writes
  `a (2).txt` beside `a.txt`. What takes hours notes it in `store`.
- **Several at once** help where you wait for a server, four or so. They don't help with calculating.

## 6. Files

**What you write back must not lose anything:**

- `item.text()` reads what isn't UTF-8 with `�` in the place of letters, without an error. **To save that is to destroy the person's
  file.** Read a file that you write again with `new TextDecoder("utf-8", { fatal: true })`, and when that fails, say so or ask for the
  encoding.
- Keep the mark at the beginning (BOM), the ends of the lines, and all that your reader doesn't understand.
- `"write": "chosen"` is for the file itself, and `"write": "beside"` for new ones next to it. A plugin that does both needs both.
- `replace` is for what the person has asked for by a button that says so. In all other cases, write a new file.

**Large files:**

- **Assume that a file is larger than the memory.** Read it with `lines()` or `stream()`, or just the parts you need with
  `bytes(at, length)`. Many formats have a table of contents at their beginning or end.
- **Keep what is shown, not what was read.** A table shows 5,000 rows: keep those, count the rest, and give the count as `total`.
- **Never trust a length in a file.** Look whether it fits into what is left before you make an array of that size. Say a limit to
  `inflate` with `most`. A broken file ends in a sentence for the person, not in a `RangeError`.
- **Previews are opened while somebody goes through a folder.** Show the first of it within a moment, then the rest with `show()`.
- **The preview pane is narrow.** About three short columns of a table are in sight there, the others only after scrolling. Put what the
  preview is for first, such as what is wrong with a line, and say the most important of it in a sentence above the table.
- **Thumbnails, columns and marks run for every file in sight.** A thumbnail may read all of a file, but say from what size on it
  has none, as two are drawn at a time. For the others, read the first or last few KB of each. If the value needs all of the file, read
  only small ones, up to 2 MB or so, and give `null` for the others. Say that in the README.
- **Let Glint do what it does faster:** `find` instead of `walk`, `hash` instead of reading, `picture()` instead of pixels.
- **A picture that you calculate** can be drawn smaller while the person moves it: `({ isMoving }) => …`.

## 7. Programs and servers

**Programs:**

- Ask `canRun` first, and say on the page what is missing and where to get it.
- Give each argument by itself. A name that a file or a server gave can begin with a `-`: put `--` before it where the program knows
  that, or use the whole path.
- Read what is made for programs (`--porcelain`, `--json`, `-z`), never the sentences for people. Those are in another language on
  another PC.
- Nobody can answer a program that asks something. Look for its switch against that, such as `--yes` or `GIT_TERMINAL_PROMPT=0` in
  `env`, and stop what can hang with `signal: AbortSignal.timeout(60_000)`.

**Servers:**

- All that a server says can be wrong, missing or hostile. Look at its form before you use it.
- Look at `response.ok`, wait after a 429 for as long as `Retry-After` says, and read all pages of a list.
- Give what may hang an end: `AbortSignal.any([signal, AbortSignal.timeout(30_000)])`.
- Passwords and keys go into `secrets`. They never stand in `store`, in the log, in an address or in an error.
- Send nothing that the person wouldn't expect, and say in the README what is sent where.

**Devices that `nearby` finds:**

- Anything can answer at that port. Ask each one what it is, offer only those that say what yours says, and by the name they have.
- Addresses change. To find a device again, keep its name or its serial number, not its address.
- Nobody vouches for a device. Send nothing private to one that the person didn't choose.

## 8. Test it

A large plugin needs tests. They are how you know that a change broke nothing, and how a reviewer sees what it does. Each file that
ends in `.test.ts` directly in `test/` is run; what they share is beside them under another name.

1. **What calculates**, by itself: the usual case, nothing, one, the largest, and what is broken. Files from real programs find more
   than those you make yourself. If you have one that may be shared and is small, write its bytes into a `.ts` file as Base64.
2. **Each page as a person uses it:** `glint.run`, `fill`, `press`, `tick`, then what is on it and which files there are now.
3. **What goes wrong:**

   | To see that… | Use |
   | :--- | :--- |
   | a stop halfway leaves nothing behind | `page.stop(({ done }) => done === 3)` |
   | a file that can't be read is told | `files: { "C:\\a.txt": { fails: "Access is denied" } }` |
   | parts are put together rightly | `partSize: 7` |
   | the person says no | `agrees: () => false` |
   | a program fails | `programs: { git: () => ({ errors: "fatal: …", code: 128 }) }` |
   | a server fails or is strange | `network: () => new Response("busy", { status: 503 })` |
   | there are two printers, or none | `nearby: ["192.168.1.7", "192.168.1.8"]` |
   | only what is needed is read | `glint.reads` |
   | it is right in another language | `language: "de"`, `region: "de-DE"`, `decimal: ","` |
   | times are right on a clock with 24 hours | `hourCycle: "h23"` |

4. **A made-up server or program** that keeps its files in memory pays off once there are ten tests with it.

Three things that surprise:

- `page.texts` has Markdown, and in what was put in as it is, each sign has a `\` before it: `3 files\. 2 are empty`. Take those out
  before you compare: `text.replace(/\\([!-/:-@[-`{-~])/g, "$1")`.
- `glint.log` has every error, also those with words for the person.
- `page.press` ends with an error when the person stops its function, so a test of a stop has a `.catch(() => {})`.

All tests together have five minutes. They never reach a real server or a real program.

`deno task check my-plugin` looks at the files, `plugin.json`, whether there is a picture and a `description` that fits, the
changelog, the code, packages, types and the start, and runs the tests. Do that after each change. It ends with 0 when nothing was
found. Until there is a picture it says so, which is all right: the person takes one of the plugin at work in Glint, and nobody makes
one up.

### What the check doesn't see

Look for these yourself. A reviewer does:

- A right in `may` that nothing needs
- A sentence without its translation, or with another spelling there: it is simply said in English. Compare each `say("…")` in the code
  with the files in `words/`. [A test](https://github.com/shadijhade/glint-plugins/blob/theme-studio-1.7.0/plugins/theme-studio/test/words.test.ts) can see to it that all languages have the same ones
- Code that nothing calls, and a `console.log` that was left
- A README that says something else than the plugin does
- How any of it looks, and how fast it is with real files

## 9. Try it in Glint

A test can't see the window. Some things are only found there: a page that is too wide, a preview that is slow, a real program that says
something else than the made-up one.

- **Made in Glint:** it runs already.
- **Made in this repository:** `deno task try my-plugin` has the Glint on this PC run it from here, and once more ends that.

An agent asks the person to do this, and gives them a list of what to press and what should happen. Go through these:

- Each command, preview, thumbnail, column, mark and place once, with real files: a small one, a very large one, a broken one
- A stop in the middle of the longest work
- Light and dark, and a narrow window
- Another language, if it has some. Arabic and Hebrew are read from the right
- The preview in the narrow pane as well as in Quick Look: what matters most is in sight in both
- `Ctrl+Z` and other keys of your buttons, also while the cursor is in a field: after a press, and after more typing
- **Log** on the plugin's page: there is nothing in it but errors with words for the person

## 10. When it is done

- [ ] `deno task check` says that all is as it should be
- [ ] Each feature in `README.md` is there, and none is missing in it. It has what the plugin can't do, and what it sends where
- [ ] Each right in `may` is needed, and its `why` says for what in words that everybody understands
- [ ] There are no leftovers: no `console.log`, no code that nothing calls, no `TODO`
- [ ] Code of others is in `lib/` as npm has it, or is named with its license
- [ ] The `description` says what it does in 60 to 140 characters
- [ ] It has an icon of its own, and one to six pictures in `pictures/` without anybody's private names or files in them
- [ ] `DESIGN.md` is still true: what is where, and what was decided and why
- [ ] Somebody has tried it in Glint

## 11. Send it in

What you send is public, with the name of your account. **An agent sends nothing without the person's word.**

- **From Glint:** **Send it in…** on the plugin's page. [The guide](GUIDE.md#3-send-it-in) goes through it.
- **With Git:** a pull request that changes nothing but `plugins/<id>`. If the plugin was made in Glint, `deno task take <id>` copies it
  over.

  ```sh
  git switch --create subtitle-times
  git add plugins/subtitle-times
  git commit --message "Subtitle Times 1.0.0"
  gh repo fork --remote
  git push --set-upstream origin subtitle-times
  gh pr create --web
  ```

With a large plugin, say in the form or the pull request:

- What it is good for, in two sentences
- Where to begin reading, and which files matter most
- What each right is for, and for `run` and `reach` what exactly is started and sent
- What was tried in Glint, and what wasn't
- Whether an agent wrote it. That is fine. You answer for it all the same, so read it before you send it

**Smaller comes in sooner.** A first version that does one thing well is read in an evening. More can come with the next one.

### When changes are asked for

The check answers within minutes, and a person after some days. Both answer where you sent it: below the form, or in the pull request.
Then:

1. Answer each point: what you changed, or why it is better as it is. Asking back is fine.
2. Change it, with a test for each fault that was found, and run the check.
3. Send it again. **From Glint**, press **Send it in…** once more, and the same pull request is brought up to date. **With Git**, push
   another commit to your branch.

`version` stays as it is until the plugin is out. After that, each new one has a higher number, and a section in `CHANGELOG.md`.

A plugin comes in, comes back with what has to change, or is [turned down](GUIDE.md#what-is-turned-down) with the reason. Once it is in,
it is in everybody's marketplace within a quarter of an hour.
