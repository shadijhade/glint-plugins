<div align="center">

<img src="site/icon.svg" width="88" alt="">

# Plugins for Glint

**More for [Glint](https://github.com/shadijhade/glint), the file explorer for Windows.**

A plugin adds commands to the right-click menus, previews and thumbnails of more kinds of files, columns and marks,<br>
answers in `Ctrl+K`, and pages of its own. These are the ones in Glint's marketplace, and anybody can add one.

[![Plugins](https://img.shields.io/endpoint?url=https%3A%2F%2Fshadijhade.github.io%2Fglint-plugins%2Fbadges%2Fplugins.json)](https://shadijhade.github.io/glint-plugins/)
[![Installs](https://img.shields.io/endpoint?url=https%3A%2F%2Fshadijhade.github.io%2Fglint-plugins%2Fbadges%2Finstalls.json)](https://shadijhade.github.io/glint-plugins/)
[![Publish](https://github.com/shadijhade/glint-plugins/actions/workflows/publish.yml/badge.svg)](https://github.com/shadijhade/glint-plugins/actions/workflows/publish.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

**[See them all](https://shadijhade.github.io/glint-plugins/)** · [Make one and share it](GUIDE.md) · [Build a large one](ADVANCED.md) · [Recipes](RECIPES.md) · [Everything a plugin can do](REFERENCE.md) · [Get Glint](https://github.com/shadijhade/glint#install)

<a href="https://shadijhade.github.io/glint-plugins/"><img src=".github/plugins.webp" alt="Nine of the plugins at work in Glint, in its light and its dark look"></a>

</div>

## Install one

1. In Glint, press `Ctrl+K`, type "plugin marketplace" and press `Enter`.
2. Press a plugin to see what it adds and what it may do.
3. Press **Install**. What it adds is there at once.

The first plugin brings Deno along, the program that runs them: 42 MB, once for all of them.

> [!NOTE]
> Plugins come with Glint 1.0. Where `Ctrl+K` finds no plugin marketplace, that Glint is older.

## What there is

These are by Glint. [The marketplace](https://shadijhade.github.io/glint-plugins/) has those that others have sent in, too.

| | | |
| :---: | :--- | :--- |
| <img src="plugins/git/icon.svg" width="32" alt=""> | **[Git](https://shadijhade.github.io/glint-plugins/git/)** | Shows what has changed in a repository, commits it, and finds who changed a file and when |
| <img src="plugins/photo-facts/icon.svg" width="32" alt=""> | **[Photo&nbsp;Facts](https://shadijhade.github.io/glint-plugins/photo-facts/)** | Shows when, where and how photos were taken, takes that out, and names and sorts photos by date |
| <img src="plugins/picture-workshop/icon.svg" width="32" alt=""> | **[Picture&nbsp;Workshop](https://shadijhade.github.io/glint-plugins/picture-workshop/)** | Resizes, converts, shrinks and marks pictures, one or hundreds at once, and makes icons and contact sheets |
| <img src="plugins/media-desk/icon.svg" width="32" alt=""> | **[Media&nbsp;Desk](https://shadijhade.github.io/glint-plugins/media-desk/)** | Cuts, shrinks, converts and joins videos and sound, and shows what is in them |
| <img src="plugins/pdf-desk/icon.svg" width="32" alt=""> | **[PDF&nbsp;Desk](https://shadijhade.github.io/glint-plugins/pdf-desk/)** | Joins, sorts, turns and splits PDFs, makes them smaller, and makes them of pictures |
| <img src="plugins/mail-desk/icon.svg" width="32" alt=""> | **[Mail&nbsp;Desk](https://shadijhade.github.io/glint-plugins/mail-desk/)** | Opens mail that is kept as files, saves what is attached, converts it, and names it by date and sender |
| <img src="plugins/data-peek/icon.svg" width="32" alt=""> | **[Data&nbsp;Peek](https://shadijhade.github.io/glint-plugins/data-peek/)** | Shows the tables of SQLite, Parquet and Arrow files, answers questions in SQL and converts to CSV and JSON |
| <img src="plugins/models/icon.svg" width="32" alt=""> | **[Models](https://shadijhade.github.io/glint-plugins/models/)** | Shows 3D models, converts them, checks them for 3D printing and saves pictures of them |
| <img src="plugins/servers/icon.svg" width="32" alt=""> | **[Servers&nbsp;&amp;&nbsp;Buckets](https://shadijhade.github.io/glint-plugins/servers/)** | Opens folders on servers: SFTP, WebDAV, and S3 as Amazon, Cloudflare and others have it |
| <img src="plugins/programs/icon.svg" width="32" alt=""> | **[Programs](https://shadijhade.github.io/glint-plugins/programs/)** | Updates, installs and removes what is on your PC, with winget and Scoop |
| <img src="plugins/projects/icon.svg" width="32" alt=""> | **[Projects](https://shadijhade.github.io/glint-plugins/projects/)** | Lists your code with what isn't committed or pushed yet, and frees the space that builds and packages take |
| <img src="plugins/twins/icon.svg" width="32" alt=""> | **[Twins](https://shadijhade.github.io/glint-plugins/twins/)** | Finds files that are there twice and pictures that look alike, and compares two folders |
| <img src="plugins/theme-studio/icon.svg" width="32" alt=""> | **[Theme&nbsp;Studio](https://shadijhade.github.io/glint-plugins/theme-studio/)** | Makes whole new looks for Glint: from a word, a picture or a color, with drawings and effects of its own, or by your own agent while you watch |

## Make one and share it

Press `Ctrl+K` in Glint and choose **Make a plugin**. Glint writes a small one that works, with nothing to install and nothing to
build. Open its code in your editor, or give it to your coding assistant: each time you save, Glint has the change, and says what is
wrong with the file and the line.

This is all the code of one that counts words:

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

**Send it in…** then opens a form here. A check answers within minutes, somebody reads the code, and your plugin is in everybody's
marketplace, with your name and the number of its installs.

**[The guide goes through it step by step.](GUIDE.md)**

Something bigger? A plugin can have thousands of lines, pages, servers and file formats of its own.
**[Build a large plugin](ADVANCED.md)** is for coding agents and advanced makers: how to plan, lay out and test one. The guide
has [what to say to your agent](GUIDE.md#with-a-coding-agent). For agents, all of it is in [one file](https://shadijhade.github.io/glint-plugins/llms-full.txt).

## What a plugin may do

The code of a plugin runs in a process of its own that can reach no file, no program and no server. It asks Glint for each thing, and
gets what its page in the marketplace says and you agreed to:

- **Files:** those that you choose it for or pick for it. Where its page says so, also those next to them, those in the folder that is
  open, for thumbnails and columns, or a file that it names. It moves, renames and recycles nothing by itself: it shows you what it
  would like to do, and `Ctrl+Z` takes that back.
- **Servers:** only the ones that it names, or that you add.
- **Programs:** only the ones that it names. A program can do whatever you can, so Glint says that beside the plugin.

Every plugin here is open source, and its code was read before it came in. One that does harm is taken back, and Glint stops running
it wherever it is installed.

## How installs are counted

**Install** takes a plugin's file from a [release](https://github.com/shadijhade/glint-plugins/releases) of this repository, and GitHub
counts how often each file was taken. Updates count as nothing, and nobody is tracked.

## If something is wrong

- With a plugin: press **Report it** on its page in Glint, or [open an issue here](https://github.com/shadijhade/glint-plugins/issues).
- With Glint: [open an issue there](https://github.com/shadijhade/glint/issues).

How this repository works, and what there is to look after, is in [MAINTAINING.md](.github/MAINTAINING.md).

## License

[MIT](LICENSE), for the tools and for the plugins by Glint. Every other plugin names its own in its `plugin.json`. The icons that Glint
makes for new plugins have a sign from [Lucide](https://lucide.dev), and the names in `sdk/signs.json` are Lucide's too, both under
[the ISC license](https://lucide.dev/license).
