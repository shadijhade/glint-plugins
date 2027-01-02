# Plugins for Glint

This repository has the plugins of Glint's marketplace, and what checks them and brings them out. Glint is a file explorer for
Windows.

- `plugins/<id>` is a plugin each. `plugin.json` says what it adds to Glint and what its code may do, and `main.ts` is the code.
  The code of `theme-studio`, `data-peek`, `font-desk`, `git`, `mail-desk`, `media-desk`, `media-info`, `models`, `pdf-desk`,
  `photo-facts`, `programs`, `projects`, `servers` and `tidy` is a program instead (`native` in `plugin.json`), which is made in Glint:
  `crates/glint-studio` and `crates/plugins` there.
- `sdk` is the module `glint` that plugins import, with the check. It is a copy of what is in Glint: change nothing in it.
- `tools` looks at what is sent in, and makes the releases, the marketplace's list and the page on the web (`site`).
- `ADVANCED.md` says how a large plugin is planned, laid out, tested and sent in.
- `revoked.json` has what was taken back because it does harm.

## To write or change a plugin

For anything larger than one command, read `ADVANCED.md` first: it has the whole way, and says what to read next.

Read `sdk/begin/AGENTS.md` too: those rules are for the code of every plugin. In this repository, what it calls `.glint` is `sdk`:
`sdk/glint.d.ts` has all that the code can do, `sdk/test.d.ts` what tests can do, `sdk/plugin.schema.json` each key of `plugin.json`,
and `sdk/signs.d.ts` the name of each sign that an `icon` can be. `RECIPES.md` has small plugins that work, and `REFERENCE.md` the
limits.

- `deno task make <id> --author "Ada"` makes a new one that works, without Glint.
- Run `deno task check <id>` after each change. It says what is wrong, with the file and the line, and runs the plugin's tests.
- Change one plugin at a time, and nothing outside of its folder.
- Send nothing in without the person's word: it is public. Say what nobody has tried in Glint yet.
- A new version has a higher `version` in `plugin.json`, and a section in `CHANGELOG.md` that says what is new.

## To change the tools

- They run in Deno, with nothing to install and no packages. `deno task test` runs their tests.
- What strangers send in is only read, and its code runs on a machine that can change nothing: see `.github/MAINTAINING.md`.
- 4 spaces, double quotes, lines of up to 120 characters. YAML, HTML and CSS have 2 spaces.
