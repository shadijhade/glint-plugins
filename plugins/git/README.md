# Git

For folders that are Git repositories: see what has changed, commit it, and find out who changed what and when.

Beside each file and folder stands what has changed since the last commit. Above them stands the branch, with how many
commits there are to push (↑) and to pull (↓).

Right-click files, or the empty space of a folder, and choose:

- **Commit…** Tick what goes into the commit, and open a file to see what is different in it. What you have staged stays
  as you staged it, also when that is only a part of a file. If you have an agent on your PC, such as Claude Code, it can
  suggest what to write.
- **History…** The commits of a file, a folder or the whole repository. A file is followed under the names it had before,
  and can be saved as it was then.
- **What changed…** What is different in files since the last commit, and what of it is staged.
- **Who wrote this…** The lines of a file under the commits that they come from.
- **Put changes away…** Puts what has changed into a stash with a name, and takes it back later.
- **Branches…** Switch, begin a new branch or delete a merged one. Fetch, pull and push.

Right-click a commit, a file, a branch or a stash on these pages for what else can be done with it. From a line of a file
you get to its commit, and to the file as it was before that.

The columns **Last commit** and **Changed by** have the date and the name for each file.

Good to know:

- Git has to be on your PC. You get it from git-scm.com, and it signs in to servers as it does in a terminal.
- A pull only takes over what is new. When both sides have gone on, the page says how to join them in a terminal.
- Conflicts are listed, but you resolve them in an editor. After that, “Commit…” goes on with the merge or rebase.
- Nothing is ever pushed by force.
- An agent works only when you ask it, and with your own account there. It sees what you have ticked, how your last
  commits are described, and nothing else. What is in files such as “.env” is never shown to it.
