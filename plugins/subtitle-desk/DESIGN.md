# Subtitle Desk: how it is made

**What it is for:** to see what is wrong in subtitles, put their times right, and turn them into another format. It doesn't write or
translate the texts, play the film, or take subtitles out of a film.

## Where each feature belongs

| Feature | Where |
| :--- | :--- |
| The subtitles as a table, with what is wrong in them | A preview, for looking into a file while going through a folder |
| Move, stretch, put overlaps right, undo, save | A command with a page, for one file |
| Convert many files | A command with a page, for any number of files |
| How many subtitles a file has | A column |

## Rights

| Right | The feature that needs it |
| :--- | :--- |
| `read: chosen` | The preview and both commands read the files |
| `read: shown` | The column counts what is in the files of the open folder |
| `write: beside` | "Save beside it", and what is converted |
| `write: chosen` | "Save over the file" |

## What is where

- `subtitles/` calculates and knows no pages. `srt.ts`, `vtt.ts` and `ass.ts` read and write one format each. `formats.ts` puts them
  together and converts, `markup.ts` turns bold, italic and underlined into another format's signs, `timing.ts` changes times,
  `problems.ts` finds what is wrong, and `file.ts` gets from bytes to subtitles.
- `pages/` is what the person sees: `preview.ts`, `edit.ts` and `convert.ts`. `cues.ts` has the table that two of them share, and
  `letters.ts` a field.
- `columns.ts` is the column. `words.ts` has the sentences, and is used by the readers too, for what is wrong with a file.

## What was decided, and why

- **A file saved in its own format keeps what this plugin doesn't understand:** styles, comments and fonts of ASS, notes and settings
  of WebVTT. So each subtitle holds its text as the file has it, and what stands before it.
- **Into another format only bold, italic and underlined go along.** Places, colors and voices are lost, and the page says so.
- **A line that makes no sense ends the reading, with its number.** To pass over it would lose text when the file is saved.
  An empty line within an SRT subtitle is fine, as many real files have them.
- **Times are whole milliseconds.** ASS has hundredths, so they are rounded when it is written.
- **A text that isn't UTF-8 is read as Windows-1252,** unless the person says another. It is written as UTF-8 with a mark.
- **An overlap is put right by ending the earlier one sooner.** Two that begin together stay, as nobody can say which gives way.
- **20 characters a second and 42 in a line** are the limits.
- **The column reads whole files,** as the number stands nowhere in them. Above 2 MB it stays empty.

## What it can't do

It can't ask before the page is closed with changes in it, so the page says that they aren't saved. It shows 5,000 subtitles of a
file, and changes all of them.
