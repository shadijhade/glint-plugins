<div align="center">

<img src="site/icon.svg" width="88" alt="">

# Plugins for Glint

**More for [Glint](https://github.com/shadijhade/glint), the file explorer for Windows.**

A plugin adds commands to the right-click menus, previews of more kinds of files, columns and marks in the list,<br>
answers in `Ctrl+K`, and pages of its own. These are the ones in Glint's marketplace, and anybody can add one.

[![Plugins](https://img.shields.io/endpoint?url=https%3A%2F%2Fshadijhade.github.io%2Fglint-plugins%2Fbadges%2Fplugins.json)](https://shadijhade.github.io/glint-plugins/)
[![Installs](https://img.shields.io/endpoint?url=https%3A%2F%2Fshadijhade.github.io%2Fglint-plugins%2Fbadges%2Finstalls.json)](https://shadijhade.github.io/glint-plugins/)
[![Publish](https://github.com/shadijhade/glint-plugins/actions/workflows/publish.yml/badge.svg)](https://github.com/shadijhade/glint-plugins/actions/workflows/publish.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2ea44f)](LICENSE)

**[See them all](https://shadijhade.github.io/glint-plugins/)** · [Make one and share it](GUIDE.md) · [Recipes](RECIPES.md) · [Everything a plugin can do](REFERENCE.md) · [Get Glint](https://github.com/shadijhade/glint#install)

</div>

## Install one

1. In Glint, press `Ctrl+K`, type "plugin marketplace" and press `Enter`.
2. Press a plugin to see what it adds and what it may do.
3. Press **Install**. What it adds is there at once.

The first plugin brings Deno along, the program that runs them: 44 MB, once for all of them.

> [!NOTE]
> Plugins come with Glint 1.0. Where `Ctrl+K` finds no plugin marketplace, that Glint is older.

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

## What a plugin may do

The code of a plugin runs in a process of its own that can reach no file, no program and no server. It asks Glint for each thing, and
gets what its page in the marketplace says and you agreed to:

- **Files:** only those that you choose it for, or that you pick for it. It moves, renames and recycles nothing by itself: it shows you
  what it would like to do, and `Ctrl+Z` takes that back.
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
makes for new plugins have a sign from [Lucide](https://lucide.dev), under [the ISC license](https://lucide.dev/license).
