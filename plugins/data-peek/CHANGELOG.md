## 2.0.0

- All of it is about twice as fast: first rows, facts about columns, answers, and files that are converted
- Answers that sort, group or join many rows fit where there wasn't enough memory for them before
- A row of a CSV or JSON file can have up to 32 MB, twice as much as before
- The newest of your earlier questions can be chosen. It looked as if it was chosen already, and nothing happened
- The arrow under a mistake in a long line points at the right place
- printf with %g writes 1e+20, which was 1e+2 before
- It is a program of its own now and no longer needs Deno. It needs Glint 1.3.2. Your earlier questions stay, and so does the
  format that you chose last

## 1.2.1

- A CSV file whose first column is called PARENT or PAR1 isn't taken for a Parquet file any more
- Damaged Parquet and Arrow files say so. Some of their values seemed to be 0 or empty before
- After a FULL or RIGHT JOIN with USING, a further table's column with the same name keeps its own values. Say which one you mean then, as in jan.name
- ESCAPE can have another character in each row, and paths in JSON find names with quotation marks
- printf takes widths below 0, and gives %.4x four digits

## 1.2.0

- Ask in your own words, and your own agent, such as Claude Code, finds the SQL for that

## 1.1.1

- In Turkish, the label of the new format fits in one line

## 1.1.0

- Its pages are in all of Glint's languages too

## 1.0.1

- A question is written in letters of one width, as code is
- Glint's menus and lists show it in all of Glint's languages
