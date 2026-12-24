# Data Peek

Looks into SQLite databases and into Parquet and Arrow files, answers questions about them in SQL, and makes CSV and
JSON files of their tables. Your files are only read: what is written is always a new file.

The preview of such a file has two more views:

- **Tables** shows which tables there are, how many rows each of them has, the first rows, and the types of the columns.
  Double-click a row to see all of it.
- **Columns** shows what is in each column: how many values are missing or different, the least, the greatest, the mean,
  and the most frequent ones as bars. CSV, TSV and JSON lines have it, too.

Right-click one or more of these files, or CSV and JSON files, and choose:

- **Ask with SQL…** Type a question, such as `SELECT city, count(*) FROM customers GROUP BY city`. The tables of all
  chosen files can stand in it. You can save an answer with all of its rows, and ask earlier questions again.
- **Convert…** Makes CSV, CSV for Excel, TSV, JSON or JSON lines of the tables that you tick, however long they are.

Good to know:

- The SQL is that of SQLite, without functions that need OVER. A mistake is shown with its place.
- While a program has a database open, its newest changes can stand in a second file whose name ends in -wal. That one
  isn't read, and a note says so.
- Encrypted files can't be read, nor Parquet files that are packed with Brotli or LZO.
- To sort, group or join millions of rows can take more memory than a plugin has. Such a question ends and says so.
