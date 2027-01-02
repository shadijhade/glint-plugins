## 2.0.0

- The columns “Last commit” and “Changed by” come faster where there are many files: Git is asked once for a folder, and not
  for each value
- After a pause, what has changed stands beside the files in about half the time
- Where a picture was empty in an earlier commit, the page that compares it opens
- The page says in all cases when only spaces and line breaks at the ends of lines are different
- It is a program of its own now and no longer needs Deno. It needs Glint 1.3.2

## 1.4.1

- Putting away a deleted or renamed file no longer loses what is in its place now: that goes into the stash too
- Taking a stash back no longer replaces what you have staged since
- Changes can be put away when a staged file is gone from the folder
- Files that Git keeps can be committed and put away even when it ignores their folder
- “What isn't staged” shows a file that was taken out of the index and is still in the folder
- Before the first commit, a new branch can be made

## 1.4.0

- A right click on a commit, a file, a branch or a stash has what can be done with it
- “Commit…” can put away what has changed in one file
- “Who wrote this” shows the commit of a line, and the file as it was before that commit
- A right click in the empty space of a folder doesn't have “What changed…” and “Who wrote this…” any more, as they are for files

## 1.3.0

- Your own agent, such as Claude Code, can suggest what to write about a commit

## 1.2.0

- “Who wrote this” shows the lines as code: they keep their indentation, and all letters are as wide

## 1.1.0

- Its pages are in all of Glint's languages too

## 1.0.1

- Escape leads back to the page before
- Glint's menus and lists show it in all of Glint's languages
