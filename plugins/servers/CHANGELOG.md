## 2.0.0

- When the connection to an SFTP server had to be opened again and you stop what is being sent, half of the file no
  longer stays there. Before, one such as `.glint-1a2b3c4d.part` could stay. Those can be deleted
- A picture that is empty opens like any empty file, and no longer with an error
- When an S3 service gives a broken list, or one that never ends, the page says so in plain words
- Pressing Escape twice no longer leads to an empty page
- The pages come in about half the time, also for folders with thousands of files
- It is a program of its own now and no longer needs Deno. It needs Glint 1.3.2

## 1.2.1

- On S3, a new file doesn't go over one that somebody else has put there meanwhile, if the service can prevent that
- When sending to a WebDAV server breaks off, somebody else's file isn't taken for the half of yours and deleted
- WebDAV servers with quotation marks or letters such as “ü” in their name take your password
- A look at a long text always says that it is only the beginning
- When you stop a deletion, the folder doesn't show any more what is gone already

## 1.2.0

- A right click on a file or a folder on a server downloads, renames or deletes it, or copies a link to it
- A right click on a server in the list opens, changes or removes it
- F5 looks anew at a folder, Alt+Up goes to the one above, and Escape cancels

## 1.1.0

- Its pages are in all of Glint's languages too

## 1.0.1

- Escape leads back to the page before
- Glint's menus and lists show it in all of Glint's languages
