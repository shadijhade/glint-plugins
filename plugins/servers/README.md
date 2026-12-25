# Servers & Buckets

Opens folders on servers from the sidebar, and sends files there from the right-click menu. It speaks SFTP (Linux
servers, web space, a NAS), WebDAV (Nextcloud, ownCloud) and S3 (Amazon, Cloudflare R2, Backblaze B2, MinIO and others).

Open **Servers** in the sidebar and choose **Add a server…**. The page asks for what each kind needs, says where to find
it, and tries it at once. The servers in your SSH settings are in the list by themselves.

In a folder on a server you can:

- open a folder with a double click, or look at a picture or a text without downloading it
- download files and whole folders into a folder that you pick
- make folders, and rename or delete what is there
- copy a link to a file. On S3 it works without a sign-in, for an hour, a day or a week

Tick several to download or delete them together, or right-click one.

To send files and folders, right-click them and choose **Send to a server…**. When a name is taken there, keep both,
replace the old one or skip it. If a transfer breaks off or you stop it, you can go on with the rest.

Good to know:

- SFTP takes a key, not a password. The page says how to make one.
- At your first visit to an SFTP server you see its key, and say whether it is the right one.
- What you delete on a server is gone. A page shows you first what that is.
- Glint lets no plugin write programs, so .exe files and the like can't be downloaded.
- On S3, files of more than 5 GB can't be renamed.
- Windows keeps your passwords and keys, locked with your own sign-in. They go to nobody but their own server.
