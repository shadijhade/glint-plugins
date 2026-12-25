# Projects

All your code in one list, with what isn't committed or pushed yet. It also frees the space that builds and packages take.

**Projects** in the sidebar asks for the folders that your code is in. Every Git repository below them is a project, and so is a folder with a file such as `package.json`, `Cargo.toml` or `App.csproj`. You see of each:

- its kind, its branch, and when it was last worked on
- what isn't committed, what is stashed, and how many commits are to push or to pull
- whether it has no server or isn't in Git, so that this PC may have the only copy
- how much of it its own tools can make again

Show only those that need something, or type part of a name. A double click opens the project's folder, and Ctrl+K finds projects by name.

**Free up space…** lists builds, packages and caches with their sizes: `target`, `node_modules`, `obj`, `.venv` and many more. Those that nobody has touched for a month are ticked. What you leave ticked goes to the Recycle Bin, and the space is free once you empty that. Right-click a project in the list, or any folder in Glint, to look only there.

Good to know:

- A folder is offered only when a file beside it or in it says that a tool made it, and never when Git keeps anything in it.
- Those of Node also need a lock file beside them, or a project in Git. Installed programs have such folders, too.
- No server is asked, so what is to pull is as of your last `git fetch`.
- Folders that begin with a dot are passed over, and so are those of installed programs.
- What is about commits needs [Git for Windows](https://git-scm.com).
