// Programs that many people need. They are free, and so is their code.

/** What a program is for, by the name that winget has for it. */
export const PICKS: { kind: string; programs: Record<string, [name: string, use: string]> }[] = [
    {
        kind: "Web and mail",
        programs: {
            "Mozilla.Firefox": ["Firefox", "Browser"],
            "Mozilla.Thunderbird": ["Thunderbird", "Mail, calendar and contacts"],
            "OpenWhisperSystems.Signal": ["Signal", "Private messages, with your phone"],
        },
    },
    {
        kind: "Reading and writing",
        programs: {
            "TheDocumentFoundation.LibreOffice": ["LibreOffice", "Documents, tables and slides"],
            "SumatraPDF.SumatraPDF": ["SumatraPDF", "Small and fast reader for PDF and e-books"],
            "calibre.calibre": ["calibre", "Library for e-books, which it also converts"],
            "Joplin.Joplin": ["Joplin", "Notes, on the phone too"],
            "Notepad++.Notepad++": ["Notepad++", "Text editor for code and very long files"],
        },
    },
    {
        kind: "Pictures",
        programs: {
            "GIMP.GIMP.3": ["GIMP", "Edits photos and other pictures"],
            "darktable.darktable": ["darktable", "Develops raw photos"],
            "KDE.Krita": ["Krita", "Painting"],
            "Inkscape.Inkscape": ["Inkscape", "Drawings and logos that can have any size"],
            "BlenderFoundation.Blender": ["Blender", "Models and films in 3D"],
            "ShareX.ShareX": ["ShareX", "Takes pictures and films of the screen"],
        },
    },
    {
        kind: "Music and video",
        programs: {
            "VideoLAN.VLC": ["VLC", "Plays nearly every video and sound"],
            "HandBrake.HandBrake": ["HandBrake", "Makes videos smaller"],
            "KDE.Kdenlive": ["Kdenlive", "Cuts videos"],
            "OBSProject.OBSStudio": ["OBS Studio", "Records and streams the screen and cameras"],
            "Audacity.Audacity": ["Audacity", "Records and cuts sound"],
        },
    },
    {
        kind: "Files and disks",
        programs: {
            "7zip.7zip": ["7-Zip", "Packs and unpacks archives of all kinds"],
            "LocalSend.LocalSend": ["LocalSend", "Sends files to phones and PCs nearby"],
            "qBittorrent.qBittorrent": ["qBittorrent", "Downloads torrents"],
            "WinDirStat.WinDirStat": ["WinDirStat", "Shows what fills a disk"],
            "CrystalDewWorld.CrystalDiskInfo": ["CrystalDiskInfo", "Tells how healthy a disk is"],
            "Rufus.Rufus": ["Rufus", "Makes USB sticks that a PC can start from"],
        },
    },
    {
        kind: "Passwords and privacy",
        programs: {
            "KeePassXCTeam.KeePassXC": ["KeePassXC", "Keeps passwords in a file of your own"],
            "Bitwarden.Bitwarden": ["Bitwarden", "Keeps passwords for all your devices"],
            "IDRIX.VeraCrypt": ["VeraCrypt", "Locks disks and folders with a password"],
        },
    },
    {
        kind: "Windows itself",
        programs: {
            "Microsoft.PowerToys": ["PowerToys", "Small helpers: window layouts, a color picker, other keys"],
            "AutoHotkey.AutoHotkey": ["AutoHotkey", "Keys and scripts of your own"],
            "Ditto.Ditto": ["Ditto", "Remembers all that you copied"],
        },
    },
    {
        kind: "Learning and code",
        programs: {
            "Anki.Anki": ["Anki", "Learns with cards, a few each day"],
            "Git.Git": ["Git", "Keeps every version of your code"],
            "VSCodium.VSCodium": ["VSCodium", "Code editor, as VS Code without what reports to Microsoft"],
        },
    },
];
