# Looking after this repository

How it works, and what there is to do. Who wants to make a plugin needs none of this: that is in the [guide](../GUIDE.md).

## How it works

| What | Where |
| :--- | :--- |
| The plugins | [`plugins`](../plugins), one folder each |
| What a plugin can say and do | [`sdk`](../sdk), which is a copy of `crates/glint-core/plugin-sdk` in Glint. `deno task sdk <Glint's folder>` takes it over |
| What is checked | `sdk/check`, which Glint uses too, and `tools/lib/sending.js` for who may send what |
| The files people install | A release for each version, such as `word-count-1.0.0`, with the same file twice: `word-count-1.0.0.zip` is for installing and is counted, `update.zip` is for updates |
| What is out, whose it is, and the counts | The branch `data`: `published/<id>.json` and `counts.json`. The workflows write it |
| The list Glint reads, and the page on the web | GitHub Pages. `tools/lib/market.js` and [`site`](../site) make them |

| Workflow | When | What it does |
| :--- | :--- | :--- |
| **Submission** | Somebody sends the form in, or changes it | Checks the plugin, answers, and makes a pull request of it once nothing is wrong |
| **Check** | A pull request | Checks the plugin in it, and tests the tools |
| **Publish** | Something comes into `master` | Brings out each version that isn't out yet, and writes the list |
| **Counts** | Every three hours | Asks GitHub how often each file was downloaded, and writes the list |

**A stranger's code never runs where something can be changed.** In **Submission**, one machine runs the plugin and may only read, and
another one makes the pull request and runs nothing of it. **Check** uses the tools as they are without the pull request, and may
only read. **Publish** makes the releases on a machine that has run no plugin.

## When a plugin is sent in

1. Somebody fills in the form, and **Submission** answers below it within a few minutes. While something is wrong, there is nothing
   to do for you: they send it again.
2. Once nothing is wrong, there is a pull request with the plugin, in the name of whoever sent it. Its text says what the plugin may
   do, and what is new of that.
3. **Read the code** under **Files changed**. The questions are:
   - Does it do what its page says, and nothing else?
   - Does it need each right that it asks for? `run` lets it do whatever the person can, so look at each program that it starts and at
     what goes into its arguments.
   - What does it send to a server, and does the person expect that?
   - Is there something in it that nobody can read? Then it doesn't come in.
4. If you want something changed, say so in the pull request. They change it in Glint and send the plugin again, and the pull request
   is brought up to date.
5. Press **Squash and merge**. All else goes by itself: the version comes out, it is in the list a few minutes later, and the form is
   closed. GitHub holds back the check of a pull request that a workflow has made until you press **Approve and run**. You can pass
   that by, as the plugin was checked before.

A pull request that somebody has made by hand goes the same way. For somebody's first one, the check waits until you press **Approve
and run**. Look at **Files changed** before that.

**A large plugin** isn't read from the first file to the last. Begin with its `DESIGN.md` and with what its maker says in the form. Then
`plugin.json`: each right, and in the code each place that uses it. Look for `run(`, `fetch(`, `open(`, `secrets`, `servers`, `replace(`
and `plan(`. Then `main.ts`, the pages, and the tests, which say what it does. Try it with `deno task try`, from a copy of its branch,
once you have read that much. If it is too much to read, ask for a smaller first version: `ADVANCED.md` says that this can happen.

What to turn down is in [the guide](../GUIDE.md#what-is-turned-down). A plugin that you turn down: close its pull request and its form,
and say why.

## A new version of a plugin that is a program

The code of some of Glint's own plugins is a program, which is made in Glint:

| Plugin | Its code in Glint | Its program |
| :--- | :--- | :--- |
| `theme-studio` | `crates/glint-studio` | `glint-theme-studio.exe` |
| `data-peek` | `crates/plugins/data-peek` | `glint-data-peek.exe` |
| `font-desk` | `crates/plugins/font-desk` | `glint-font-desk.exe` |
| `git` | `crates/plugins/git` | `glint-git.exe` |
| `mail-desk` | `crates/plugins/mail-desk` | `glint-mail-desk.exe` |
| `media-desk` | `crates/plugins/media-desk` | `glint-media-desk.exe` |
| `media-info` | `crates/plugins/media-info` | `glint-media-info.exe` |
| `models` | `crates/plugins/models` | `glint-models.exe` |
| `pdf-desk` | `crates/plugins/pdf-desk` | `glint-pdf-desk.exe` |
| `photo-facts` | `crates/plugins/photo-facts` | `glint-photo-facts.exe` |
| `programs` | `crates/plugins/programs` | `glint-programs.exe` |
| `projects` | `crates/plugins/projects` | `glint-projects.exe` |
| `servers` | `crates/plugins/servers` | `glint-servers.exe` |
| `tidy` | `crates/plugins/tidy` | `glint-tidy.exe` |

Glint runs it only while the signature in `plugin.json` holds, which goes for the program, the plugin's name and its version. GitHub
builds and signs it, as it does Glint itself, so nobody needs the key. For Font Desk, in the folder with Glint's code:

1. Once the change is on Glint's `master`: `gh workflow run plugins.yml --ref master -f plugins="font-desk@2.0.1"`, with the plugin's
   new version. It waits until CI has passed on that commit.
2. Give `plugins/font-desk/plugin.json` here the same `version`, and then
   `node scripts/plugin-programs.mjs take <the run's number> <this repository>`. It puts the program and its signature into the folder.
3. When the program's crates have changed, write the texts of their licenses anew:
   `cargo about generate -m crates/plugins/font-desk/Cargo.toml -c about.toml crates/glint-plugin/about.hbs -o <this repository>/plugins/font-desk/LICENSES.md`.
4. `deno task check font-desk` here. It looks at all but the signature, which Glint itself checks: try it in Glint with
   `deno task try font-desk` before you push.

To try one before that, sign a copy of its folder with a throwaway key: `node scripts/sign-plugin.mjs <folder> --dev`.

`glint` in `plugin.json` names the first Glint that has what the program asks for, so it is raised with what it needs.

## When a plugin does harm

Write it into [`revoked.json`](../revoked.json), with a line that people read:

```json
[{ "id": "word-count", "versions": ["1.0.0", "1.1.0"], "why": "It sent the names of files to a server" }]
```

Once that is in `master`, Glint stops running these versions wherever they are installed, says so once, and offers them to nobody.
Every Glint looks at the list once a day at least. Take the folder out of `plugins` too, if no later version is fine.

## Who can change what

`master` is protected by two rulesets, under **Settings**, **Rules**:

- **Only the owner changes master.** Nobody else can push to it or merge into it, and the workflows can't either. To let somebody help,
  add them to the bypass list of this ruleset.
- **What comes into master.** It can't be deleted or rewritten, and what comes in is a pull request that passed the check. The owner
  can pass that by.

The workflows push to `data` and to `submission/<id>` alone, and make releases.

A plugin belongs to the account that sent its first version. Its number is `owner` in `published/<id>.json` in the branch `data`. When
a plugin goes to somebody else, change it there. The numbers of accounts are at `https://api.github.com/users/<name>`.

## Settings that matter

- **Actions**, **General**: **Allow GitHub Actions to create and approve pull requests** is on. Without it, **Submission** can't make
  any, and says so in its answer.
- **Actions**, **General**: somebody's first pull request needs approval to run.
- **Pages** has **GitHub Actions** as its source.
- **Release immutability** is on: a version that is out can't be changed any more, by nobody.
- The labels `submission`, `plugin` and `idea` are there, as the forms use them.

## Things that come up

- **The counts stopped changing.** GitHub stops runs by the clock once nothing has happened here for 60 days. Turn **Counts** on again
  under **Actions**.
- **Publish stopped halfway.** Run it again. What is out already is left as it is.
- **A form has no answer.** Look at **Submission** under **Actions**, and run it again there.
- **Glint can do more.** `deno task sdk <Glint's folder>` takes over the module and the check. Do that once that Glint is out, as the
  check would let in what nobody's Glint can run yet.
- **There is a newer Deno.** The version in [`.dvmrc`](../.dvmrc) is the one that Glint has (`ENGINE` in
  `crates/glint-core/src/tools.rs`). Change both together.

## To work on it

- `deno task test` runs the tests of the tools. They ask no server for anything.
- `deno task check` looks at all plugins, and `deno task check word-count` at one.
- `deno task serve` has the marketplace on this PC, with the plugins as they are in the folder. The page is at
  `http://localhost:8790/`, and a debug build of Glint reads the list from there when `GLINT_PLUGIN_MARKET` has that address.
- `deno task try word-count` has the Glint on this PC run a plugin from here. Again, and it no longer does.
