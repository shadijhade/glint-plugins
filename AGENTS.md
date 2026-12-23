# Plugins for Glint

This repository has the plugins of Glint's marketplace, and what checks them and brings them out. Glint is a file explorer for
Windows.

- `plugins/<id>` is a plugin each. `plugin.json` says what it adds to Glint and what its code may do, and `main.ts` is the code.
- `sdk` is the module `glint` that plugins import, with the check. It is a copy of what is in Glint: change nothing in it.
- `tools` looks at what is sent in, and makes the releases, the marketplace's list and the page on the web (`site`).
- `revoked.json` has what was taken back because it does harm.

## To write or change a plugin

Read `sdk/begin/AGENTS.md` first: those rules are for the code of every plugin. In this repository, what it calls `.glint` is `sdk`:
`sdk/glint.d.ts` has all that the code can do, `sdk/test.d.ts` what tests can do, and `sdk/plugin.schema.json` each key of
`plugin.json`. `RECIPES.md` has small plugins that work, and `REFERENCE.md` the limits.

- Run `deno task check <id>` after each change. It says what is wrong, with the file and the line, and runs the plugin's tests.
- Change one plugin at a time, and nothing outside of its folder.
- A new version has a higher `version` in `plugin.json`, and a section in `CHANGELOG.md` that says what is new.

## To change the tools

- They run in Deno, with nothing to install and no packages. `deno task test` runs their tests.
- What strangers send in is only read, and its code runs on a machine that can change nothing: see `.github/MAINTAINING.md`.
- 4 spaces, double quotes, lines of up to 120 characters. YAML, HTML and CSS have 2 spaces.
