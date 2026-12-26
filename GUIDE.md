# Make a plugin for Glint, and share it

From nothing to a plugin that everybody finds in Glint's marketplace, under your name and with the number of its installs. There is
nothing to install and nothing to build, and you don't have to know anything about Git. You write a little TypeScript or JavaScript,
or have your coding assistant write it.

1. [Make it](#1-make-it): Glint writes a small one that works
2. [Change it](#2-change-it), and see each change as soon as you save
3. [Send it in](#3-send-it-in): a button in Glint, and a form at GitHub
4. [What happens then](#4-what-happens-then): a check and a person look at it, and it is in the marketplace
5. [See how many have it](#5-see-how-many-have-it)
6. [Bring out a new version, or take it out](#6-bring-out-a-new-version-or-take-it-out)

And also: [with a coding agent](#with-a-coding-agent) · [**build a large plugin**](ADVANCED.md) · [recipes](RECIPES.md) · [everything a plugin can do](REFERENCE.md) · [if you'd rather use Git](#if-youd-rather-use-git) ·
[what is checked](#what-is-checked) · [what is turned down](#what-is-turned-down) ·
[if something doesn't work](#if-something-doesnt-work)

**What you need:** [Glint](https://github.com/shadijhade/glint#install) 1.0 or later on Windows 10 or 11, and any editor. **Settings**,
**About** says which Glint you have. To share a plugin you also need a free account at [GitHub](https://github.com/signup). To make
one and keep it for yourself, you don't.

This is a whole plugin. It adds **Count words** to the menu of text files, and shows a table:

```json
{
  "name": "Word Count",
  "version": "1.0.0",
  "description": "Counts the words of text files, and shows them in a table with a row for each file",
  "author": "Ada",
  "license": "MIT",
  "categories": ["documents"],
  "main": "main.ts",
  "commands": [{ "label": "Count words", "call": "count", "types": ["txt", "md"] }],
  "may": [{ "read": "chosen", "why": "To count the words in the files" }]
}
```

```ts
import { plugin, ui } from "glint";

export default plugin({
    commands: {
        async count({ items }) {
            const texts = await Promise.all(items.map((item) => item.text()));
            const rows = items.map((item, at) => [item, texts[at].split(/\s+/).filter(Boolean).length]);
            return ui.table(["Name", "Words"], rows);
        },
    },
});
```

<img src=".github/words.webp" alt="A dialog with a table: five text files, and how many words each of them has">

## 1. Make it

Press `Ctrl+K` in Glint, type "Make a plugin" and press `Enter`. The same button is at the foot of the plugin marketplace.

<img src=".github/make.webp" alt="The dialog that asks for the name of a plugin, what it begins with, and its icon">

| | |
| :--- | :--- |
| **Name** | What people read in the marketplace |
| **Folder** | Its short name. It comes from the name by itself, and can't be changed any more once the plugin is in the marketplace |
| **Made by** | Your name, or one that people know you by |
| **It begins with** | What the plugin does first. More can come to it later |
| **Icon** | A sign and a color. You can draw one of your own later |

These are the six that a plugin can begin with:

| It begins with | Such as |
| :--- | :--- |
| **A command** in the right-click menus | Join files, make pictures smaller, send something somewhere |
| **A preview** for a type of file | Subtitles as a table, a 3D model, a log with colors |
| **A column** in the list of files | The sample rate of sounds, the camera of photos, the pages of documents |
| **Marks** beside the names of files | What Git knows of them, which downloads aren't finished |
| **A page** in the sidebar | A to-do list, the programs on this PC, a server |
| **Answers** in `Ctrl+K` | Projects, notes, repositories on GitHub |

It can draw thumbnails too, which stand in the place of the icons: [this recipe](RECIPES.md#a-thumbnail-for-a-type-of-file) has one.

Press **Make**. The first time, the button says **Download and make**: plugins run in Deno, a program of 42 MB that Glint gets once.

That is a plugin. Its page opens, and **Try it** there says where to find what it adds. It works already.

<img src=".github/page.webp" alt="The page of the new plugin: nothing is wrong with its code, its command is for text files, and what it may do">

## 2. Change it

Press **Open the code** on the plugin's page. Your editor opens with the plugin's folder in it:

- `plugin.json` says what the plugin is called, what it adds to Glint, and what its code may do.
- `main.ts` is the code.
- `README.md` is the page that people read in the marketplace.
- `icon.svg` is its icon.

**Save a file, and Glint has it at once.** A page of the plugin that is open shows the change too.

**If something is wrong, Glint says so** on the plugin's page, with the file and the line. Press it, and your editor is there. What
your code writes with `console.log` is under **Log**.

- An editor such as Visual Studio Code completes and explains everything while you type, in `plugin.json` too. Nothing has to be set
  up for that.
- **With a coding assistant**, open the plugin's folder in it and say what you want. The file `AGENTS.md` in there tells it how plugins
  work and how to check one. For a plugin with many pages, servers or formats of its own, there is
  [a page of its own](ADVANCED.md), and [words to begin with](#with-a-coding-agent).
- [The recipes](RECIPES.md) are small plugins that work, one for each thing that many plugins do. Take the parts you need.
- [Everything a plugin can do](REFERENCE.md) is on a page of its own.

Your plugins are in a folder of Glint's: **Open its folder** on the plugin's page leads there. The switch **I'm working on it** is on
for a plugin that you made here. Glint looks at it after each change then, and doesn't ask you each time whether it may run.

## 3. Send it in

Before you do, write a few sentences in `README.md`: what the plugin does, and how. And give the plugin what its card in the
marketplace needs:

- **A picture** of it at work, in a folder called `pictures`: PNG, JPEG or WebP, with 1 MB at most. There can be six for its page. The
  first one by name is on the card.
- **A `description`** in `plugin.json` with 60 to 140 characters, which are two or three lines there.

1. Press **Send it in…** on the plugin's page. Glint looks at all of it, as the marketplace will, and says what has to be changed.
   Glint 1.0.0 leaves the card out.
2. Once nothing is wrong, press **Open the form**. Your browser opens it at GitHub. Sign in there if you are asked to.
3. Press the box under **The file**, then `Ctrl+V` and `Enter` in the window that opens. Glint has put the path of your plugin's file
   on the clipboard. You can also drag the file there: **Show the file** in Glint leads to it.
4. Tick that it is yours to send, and press **Create**.

Everybody can see what you send, and the name of your account. Everybody may use your code, change it and pass it on, under the
license that `plugin.json` names. That is the [MIT license](https://choosealicense.com/licenses/mit/) unless you write another one.

## 4. What happens then

1. **A check looks at it.** It takes a few minutes, and its answer stands below the form that you sent. If something has to be changed,
   it says what, with the file and the line. Change that in Glint and press **Send it in…** again.
2. **A person reads the code.** That can take some days. They look at what the plugin may do and whether it needs that, and perhaps they
   ask you something.
3. **It is in the marketplace.** Within a quarter of an hour after it was taken in, everybody finds it there: under **Newest** first, as
   a plugin from the community, with your name.

GitHub writes to you when somebody answers.

## 5. See how many have it

The number of installs is beside your plugin in the marketplace, and **Popular** has the plugins in that order.

- **What counts** is **Install**. Updates don't count, and looking at a plugin doesn't either.
- **The numbers are brought up to date every few hours.**
- GitHub does the counting. Every version of a plugin is a [release](https://github.com/shadijhade/glint-plugins/releases) of this
  repository, and GitHub counts how often each file was taken.

**Nobody is tracked.** What is counted is files, not people. There is no server behind this and no account in Glint, and Glint sends
nothing about you.

## 6. Bring out a new version, or take it out

Give `version` in `plugin.json` a higher number, and say in a file called `CHANGELOG.md` what is new:

```md
## 1.1.0

- Counts the words of Word documents too
```

Then press **Send it in…** again. Whoever has the plugin finds the new version under **Updates**. If it asks for more than before, they
are asked before they get it.

Only the account that sent a plugin first can send its later versions.

**To take it out**, [open an issue](https://github.com/shadijhade/glint-plugins/issues). It is gone from the marketplace then, and
whoever has it keeps it.

If something is wrong with your plugin, people press **Report it** on its page in Glint, and that is an issue here. A plugin that does
harm is taken back: Glint then stops running it wherever it is installed.

## With a coding agent

For a small plugin, give your agent the plugin's folder and say what you want. For a large one, copy this and fill in the first line. It
needs no Glint, but [Deno](https://deno.com) 2.9.10 or later:

```text
Build a plugin for Glint, the file explorer for Windows: <what it should do, for whom, with which files>.

Get https://github.com/shadijhade/glint-plugins and read ADVANCED.md, then all of sdk/glint.d.ts. Don't guess at
anything that isn't in there.

1. Ask me what isn't clear. Then write DESIGN.md: what it is for, where each feature belongs, which rights it needs
   and why, what it can't do, and in which order you build it. Wait until I agree.
2. Make it with "deno task make <id>" and build one feature after another, each with its tests. Run
   "deno task check <id>" after each one, and go on only when nothing is wrong.
3. At the end, go through "When it is done" in ADVANCED.md. Tell me what I have to try in Glint, step by step, and
   what you could not try yourself.

Send nothing in before I say so.
```

## If you'd rather use Git

You need [Deno](https://deno.com) 2.9.10 or later. Fork this repository and get your copy of it. Then, with the name of your plugin's
folder:

```sh
deno task take word-count
deno task check word-count
```

`take` copies the plugin over from Glint, and `check` looks at it as the marketplace does. Then open a pull request that changes
nothing but the plugin's folder. The same check answers there.

Without Glint, `deno task make word-count --author "Ada"` makes a new one here.

To work on the plugin in the repository from then on, take it out of Glint and have Glint run it from here: `deno task try
word-count`.

## What is checked

The check looks at every plugin that is sent in, and Glint looks at the same before you send it:

- **The files:** nothing but code, texts and pictures, in a size that somebody can read. An icon and a page are there.
- **`plugin.json`:** every key is one that Glint knows, and says what it can say.
- **Its card:** there is a picture in `pictures`, and the `description` has 60 to 140 characters. Glint 1.0.0 leaves this out.
- **The code** imports only its own files and `glint`, names nothing that isn't there, and makes no code out of texts. Its types fit.
- **It starts**, with every function that `plugin.json` names.
- **Its tests pass**, if it has some.
- **A new version** has a higher number, and says what is new.
- **The name** isn't that of another plugin, or nearly so.

## What is turned down

- What does something behind the person's back, or something else than it says.
- What asks for more than it needs.
- What sends something about the person or their files to a server that the plugin isn't about.
- Code that nobody can read: packed, made by a tool, or fetched while it runs.
- What somebody else made, who isn't fine with it being here.
- A name, an icon or a text that insults, advertises, or passes for Glint, for Windows or for somebody else.
- What another plugin does already in the same way. Offer its maker your help in an issue instead.

## If something doesn't work

| What you see | What to do |
| :--- | :--- |
| `Ctrl+K` finds no **Make a plugin** | Your Glint is older than 1.0. **Settings**, **About** looks for a newer one |
| **Open the code** opens Notepad | Glint found no other editor. In **Settings**, search for "Open files with" to choose one |
| A change isn't there | The plugin's page says whether something is wrong with it. If it says nothing, look whether **I'm working on it** is on |
| "There is a fault in the plugin" | Press **Open the code** beside it, which leads to the line. **Log** on the plugin's page has all of it |
| "… isn't there" for `process`, `Buffer` or `document` | A plugin has no Node and no page of a browser. [What it has instead](REFERENCE.md#the-code) |
| A file can't be read or written | `may` in `plugin.json` has to allow it: [what each right allows](REFERENCE.md#what-a-plugin-may-do) |
| `Ctrl+V` pastes something else in the form | Something was copied since. Press **Show the file** in Glint, and drag the file into the box |
| The check hasn't answered after an hour | Say so below your form. A machine of GitHub's has perhaps failed |

Something else? [Open an issue](https://github.com/shadijhade/glint-plugins/issues), and say how far you came.
