// What Servers & Buckets says in German, by the sentences of its code.

export const de = {
    "You didn't let the plugin reach {host}": "Sie haben dem Plugin nicht erlaubt, {host} zu erreichen",
    "The server doesn't take this user and password": "Der Server akzeptiert diesen Benutzer und dieses Kennwort nicht",
    "This address doesn't speak WebDAV": "Diese Adresse spricht kein WebDAV",
    "The folder that it goes into isn't there": "Der Zielordner ist nicht da",
    "It is locked on the server, as somebody has it open":
        "Es ist auf dem Server gesperrt, weil jemand es geöffnet hat",
    "The server wants a user and a password": "Der Server verlangt Benutzer und Kennwort",
    "This server can't do that": "Dieser Server kann das nicht",
    "The server didn't rename all that is in it": "Der Server hat nicht alles darin umbenannt",
    "The server didn't remove all that is in it": "Der Server hat nicht alles darin gelöscht",
    "The server wants a way to sign in that this plugin doesn't have":
        "Der Server verlangt eine Anmeldung, die dieses Plugin nicht beherrscht",
    Servers: "Server",
    "Download…": "Herunterladen…",
    "New folder…": "Neuer Ordner…",
    "Rename…": "Umbenennen…",
    "Delete…": "Löschen…",
    "Copy a link…": "Link kopieren…",
    "All servers": "Alle Server",
    "Delete from “{name}”?": "Von „{name}“ löschen?",
    "Most servers have no Recycle Bin. What is deleted there is gone":
        "Die meisten Server haben keinen Papierkorb. Was dort gelöscht wird, ist weg",
    Files: "Dateien",
    Folders: "Ordner",
    Size: "Größe",
    Name: "Name",
    "Delete for good": "Endgültig löschen",
    Cancel: "Abbrechen",
    "“{name}”: {reason}": "„{name}“: {reason}",
    "Download to": "Herunterladen nach",
    "{n} files are in “{folder}”": { one: "{n} Datei ist in „{folder}“", other: "{n} Dateien sind in „{folder}“" },
    "Open the folder": "Ordner öffnen",
    "Fill in the server's name or address": "Geben Sie den Namen oder die Adresse des Servers ein",
    "“{address}” isn't the name of a server": "„{address}“ ist kein Servername",
    "Fill in the address of the server": "Geben Sie die Adresse des Servers ein",
    "“{address}” isn't the address of a server": "„{address}“ ist keine Serveradresse",
    "Fill in the user and the password below, not in the address":
        "Geben Sie Benutzer und Kennwort unten ein, nicht in der Adresse",
    "{n} files and folders so far": { one: "Bisher {n} Datei oder Ordner", other: "Bisher {n} Dateien und Ordner" },
    "There is nothing in it.": "Es ist leer.",
    Find: "Suchen",
    "A part of the name": "Ein Teil des Namens",
    Changed: "Geändert",
    "Shown: {n} of {all}": "Angezeigt: {n} von {all}",
    "Fill in the password again. The one from before was for another server":
        "Geben Sie das Kennwort neu ein. Das bisherige war für einen anderen Server",
    "Change “{name}”": "„{name}“ ändern",
    "Add a server": "Server hinzufügen",
    Kind: "Art",
    "Name in the list": "Name in der Liste",
    "Empty: the one that it has itself": "Leer: der eigene Name",
    Save: "Speichern",
    Add: "Hinzufügen",
    "Keep it anyway": "Trotzdem behalten",
    "Stays as it is while this is empty": "Bleibt, wie es ist, solange das leer ist",
    "For Linux servers, web space and a NAS. Windows' own ssh signs in with your key.":
        "Für Linux-Server, Webspace und NAS. Das ssh von Windows meldet sich mit Ihrem Schlüssel an.",
    Server: "Server",
    User: "Benutzer",
    "Empty: as your SSH settings say, or as you are called here":
        "Leer: wie in Ihren SSH-Einstellungen oder wie Sie hier heißen",
    Port: "Port",
    "Empty: 22, or as your SSH settings say": "Leer: 22 oder wie in Ihren SSH-Einstellungen",
    "Key file": "Schlüsseldatei",
    "Empty: the keys in your folder .ssh, and those of ssh-agent":
        "Leer: die Schlüssel in Ihrem Ordner .ssh und die von ssh-agent",
    "Folder to begin in": "Startordner",
    "Empty: your home folder": "Leer: Ihr persönlicher Ordner",
    "It takes a key, not a password. If you have none yet, run `ssh-keygen` in a terminal. Then add the line in `.ssh\\id_ed25519.pub` to `~/.ssh/authorized_keys` on the server. A key with a passphrase has to be in ssh-agent: `ssh-add`.":
        "Nötig ist ein Schlüssel, kein Kennwort. Wenn Sie noch keinen haben, führen Sie `ssh-keygen` in einem Terminal aus. Fügen Sie dann die Zeile aus `.ssh\\id_ed25519.pub` auf dem Server zu `~/.ssh/authorized_keys` hinzu. Ein Schlüssel mit Passphrase muss in ssh-agent sein: `ssh-add`.",
    "For Nextcloud, ownCloud, a NAS and other web servers.": "Für Nextcloud, ownCloud, NAS und andere Webserver.",
    Address: "Adresse",
    "Nextcloud shows it in “Files”, under its settings at the bottom left":
        "Nextcloud zeigt sie in „Dateien“ unter den Einstellungen unten links",
    Password: "Kennwort",
    "With a second factor, make an app password in the settings of your account there":
        "Bei Zwei-Faktor-Anmeldung erstellen Sie dort in den Einstellungen Ihres Kontos ein App-Passwort",
    "For Amazon S3, Cloudflare R2, Backblaze B2, MinIO and all that speak like them.":
        "Für Amazon S3, Cloudflare R2, Backblaze B2, MinIO und alle, die dieselbe Sprache sprechen.",
    "Often called the endpoint. Amazon's has your region in it, and Cloudflare's your account":
        "Oft Endpoint genannt. Bei Amazon steht Ihre Region darin, bei Cloudflare Ihr Konto",
    "Key ID": "Schlüssel-ID",
    "Empty: only what everybody may see": "Leer: nur, was jeder sehen darf",
    "Secret key": "Geheimer Schlüssel",
    Bucket: "Bucket",
    "Empty: all that the key can list": "Leer: alle, die der Schlüssel auflisten kann",
    "The address is that of this bucket alone": "Die Adresse gehört nur zu diesem Bucket",
    Region: "Region",
    "Empty: the one in the address, or what the service says":
        "Leer: die in der Adresse oder die, die der Dienst nennt",
    "With http, others in the same network can read what is sent. Use https where the server has it":
        "Mit http können andere im selben Netzwerk mitlesen. Nehmen Sie https, wo der Server es bietet",
    "The link is copied. Whoever opens it has to sign in": "Der Link ist kopiert. Wer ihn öffnet, muss sich anmelden",
    "1 hour": "1 Stunde",
    "1 day": "1 Tag",
    "7 days": "7 Tage",
    "A link to “{name}”": "Ein Link zu „{name}“",
    "Whoever has it can download the file without a key, until the time is over.":
        "Wer ihn hat, kann die Datei ohne Schlüssel herunterladen, bis die Zeit abgelaufen ist.",
    "It holds for": "Er gilt",
    Copy: "Kopieren",
    "The link is copied": "Der Link ist kopiert",
    "Your servers": "Ihre Server",
    "In your SSH settings": "In Ihren SSH-Einstellungen",
    "There is no server yet. Add one with SFTP, WebDAV or S3 to see its files here.":
        "Es gibt noch keinen Server. Fügen Sie einen mit SFTP, WebDAV oder S3 hinzu, um seine Dateien hier zu sehen.",
    Open: "Öffnen",
    "Add a server…": "Server hinzufügen…",
    "Change…": "Ändern…",
    "Remove…": "Entfernen…",
    "Remove “{name}”?": "„{name}“ entfernen?",
    "It goes from this list, with its password or key. On the server itself nothing changes.":
        "Er verschwindet aus dieser Liste, samt Kennwort oder Schlüssel. Auf dem Server selbst ändert sich nichts.",
    Remove: "Entfernen",
    Back: "Zurück",
    "There is nothing to see of such a file here. Download it to open it":
        "Von so einer Datei gibt es hier nichts zu sehen. Laden Sie sie herunter, um sie zu öffnen",
    "This is its beginning.": "Das ist der Anfang.",
    "New folder in “{folder}”": "Neuer Ordner in „{folder}“",
    "Make it": "Erstellen",
    "Rename “{name}”": "„{name}“ umbenennen",
    Rename: "Umbenennen",
    "{n} files so far": { one: "Bisher {n} Datei", other: "Bisher {n} Dateien" },
    "Fill in a name": "Geben Sie einen Namen ein",
    "A name can't have a “/” in it": "Ein Name kann kein „/“ enthalten",
    "A name can't be only dots": "Ein Name kann nicht nur aus Punkten bestehen",
    "Send to a server": "An einen Server senden",
    "{n} files sent to “{server}”": {
        one: "{n} Datei an „{server}“ gesendet",
        other: "{n} Dateien an „{server}“ gesendet",
    },
    "{n} files were there already": { one: "{n} Datei war schon da", other: "{n} Dateien waren schon da" },
    "“{name}” goes into the folder that is open here.": "„{name}“ kommt in den Ordner, der hier geöffnet ist.",
    "{n} items go into the folder that is open here.": {
        one: "{n} Element kommt in den Ordner, der hier geöffnet ist.",
        other: "{n} Elemente kommen in den Ordner, der hier geöffnet ist.",
    },
    "Keep both": "Beide behalten",
    Replace: "Ersetzen",
    Skip: "Überspringen",
    "Send to “{name}”": "An „{name}“ senden",
    "When a name is taken": "Wenn ein Name vergeben ist",
    "Send here": "Hierher senden",
    "Not all is there yet": "Noch ist nicht alles da",
    "Files that are done: {n} of {all}.": "Fertige Dateien: {n} von {all}.",
    "What is wrong": "Was nicht stimmt",
    "Try the rest again": "Den Rest erneut versuchen",
    "Is it still the right server?": "Ist es noch der richtige Server?",
    "Is it the right server?": "Ist es der richtige Server?",
    "“{name}” shows another key than before. Either it was set up anew, or somebody else answers in its place. Ask whoever runs it before you go on":
        "„{name}“ zeigt einen anderen Schlüssel als bisher. Entweder wurde er neu eingerichtet, oder jemand anderes antwortet an seiner Stelle. Fragen Sie den Betreiber, bevor Sie weitermachen",
    "This PC sees “{name}” for the first time. The key by which it proves who it is:":
        "Dieser PC sieht „{name}“ zum ersten Mal. Der Schlüssel, mit dem er sich ausweist:",
    "Compare it with what whoever runs the server tells you. On the server itself, this shows its keys: `for key in /etc/ssh/ssh_host_*.pub; do ssh-keygen -lf $key; done`":
        "Vergleichen Sie ihn mit dem, was Ihnen der Betreiber des Servers nennt. Auf dem Server selbst zeigt das hier seine Schlüssel: `for key in /etc/ssh/ssh_host_*.pub; do ssh-keygen -lf $key; done`",
    "Take the new key": "Neuen Schlüssel übernehmen",
    "It is the right one": "Es ist der richtige",
    "There is no such file or folder on the server":
        "Auf dem Server gibt es keine solche Datei und keinen solchen Ordner",
    "The server doesn't allow you to do that": "Der Server erlaubt Ihnen das nicht",
    "There is something with this name already": "Es gibt schon etwas mit diesem Namen",
    "There is no room left on the server": "Auf dem Server ist kein Platz mehr",
    "Glint doesn't let a plugin write files of this type, as they can be programs":
        "Glint lässt Plugins keine Dateien dieses Typs schreiben, da es Programme sein können",
    "Nobody can ask for it, as a part of its path is nothing but dots":
        "Niemand kann es anfordern, da ein Teil seines Pfads nur aus Punkten besteht",
    "Files of more than {size} can't be sent to S3": "Dateien über {size} können nicht an S3 gesendet werden",
    "This key isn't allowed to do that": "Dieser Schlüssel darf das nicht",
    "There is no bucket with this name": "Es gibt keinen Bucket mit diesem Namen",
    "The service doesn't know this key ID": "Der Dienst kennt diese Schlüssel-ID nicht",
    "The secret key is wrong": "Der geheime Schlüssel ist falsch",
    "The clock of this PC is wrong. Set it right, as the service compares it with its own":
        "Die Uhr dieses PCs geht falsch. Stellen Sie sie richtig, denn der Dienst vergleicht sie mit seiner eigenen",
    "It is in an archive. Have the service bring it back first":
        "Es liegt in einem Archiv. Lassen Sie es zuerst vom Dienst zurückholen",
    "The service didn't do it: {words}": "Der Dienst hat es nicht getan: {words}",
    "This bucket is in the region {region}. Use the address of that one":
        "Dieser Bucket liegt in der Region {region}. Nehmen Sie die Adresse dieser Region",
    "This key can't list the buckets. Fill in the name of yours":
        "Dieser Schlüssel kann die Buckets nicht auflisten. Geben Sie den Namen Ihres Buckets ein",
    "This is the address of one bucket. Fill in its name, too":
        "Das ist die Adresse eines einzelnen Buckets. Geben Sie auch seinen Namen ein",
    "This address doesn't speak S3": "Diese Adresse spricht kein S3",
    "S3 gives no other name to a file of more than 5 GB": "S3 gibt einer Datei von über 5 GB keinen anderen Namen",
    "The new file can't be put there. The old one is called “{name}” now":
        "Die neue Datei kann dort nicht abgelegt werden. Die alte heißt jetzt „{name}“",
    "The new file is there. The old one can't be removed, and is called “{name}” now":
        "Die neue Datei ist da. Die alte kann nicht entfernt werden und heißt jetzt „{name}“",
    "The server's answer is broken": "Die Antwort des Servers ist beschädigt",
    "The server writes “{text}” where it should speak SFTP. Often a command in its .bashrc does that":
        "Der Server schreibt „{text}“, wo er SFTP sprechen sollte. Oft liegt das an einem Befehl in seiner .bashrc",
    "The server didn't do it, and doesn't say why": "Der Server hat es nicht getan und sagt nicht, warum",
    "The server didn't do it: {words}": "Der Server hat es nicht getan: {words}",
    "The server doesn't speak SFTP": "Der Server spricht kein SFTP",
    "The server has hung up": "Der Server hat die Verbindung getrennt",
    "The server shows another key than before": "Der Server zeigt einen anderen Schlüssel als bisher",
    "This PC doesn't know the server yet": "Dieser PC kennt den Server noch nicht",
    "There is no key at {path}": "Unter {path} gibt es keinen Schlüssel",
    "Others can read your key file, so ssh doesn't use it. Let nobody read it but yourself":
        "Andere können Ihre Schlüsseldatei lesen, daher verwendet ssh sie nicht. Lassen Sie nur sich selbst darauf zugreifen",
    "The server takes none of your keys. The public one has to stand in ~/.ssh/authorized_keys there. If yours has a passphrase, add it to ssh-agent first":
        "Der Server akzeptiert keinen Ihrer Schlüssel. Der öffentliche muss dort in ~/.ssh/authorized_keys stehen. Hat Ihrer eine Passphrase, fügen Sie ihn zuerst zu ssh-agent hinzu",
    "There is no server called “{host}”": "Es gibt keinen Server namens „{host}“",
    "The server takes no SSH there. Is the port right?": "Der Server nimmt dort kein SSH an. Stimmt der Port?",
    "The server doesn't answer": "Der Server antwortet nicht",
    "The server has no SFTP": "Der Server hat kein SFTP",
    "This ssh can't be told the key of a server. Run “{command}” in a terminal once and say yes to the key, then try again here":
        "Diesem ssh lässt sich der Schlüssel eines Servers nicht mitteilen. Führen Sie einmal „{command}“ in einem Terminal aus, bestätigen Sie den Schlüssel, und versuchen Sie es hier noch einmal",
    "ssh can't connect: {words}": "ssh kann keine Verbindung herstellen: {words}",
    "The server doesn't show its key": "Der Server zeigt seinen Schlüssel nicht",
    "It is a link to another folder. Choose that one itself":
        "Es ist ein Link zu einem anderen Ordner. Wählen Sie diesen selbst",
    "{done} of {all}: {name}": "{done} von {all}: {name}",
    "The server takes no files as large as this": "Der Server nimmt so große Dateien nicht an",
    "The server sends you on to {address}. Try that address":
        "Der Server verweist auf {address}. Versuchen Sie diese Adresse",
    "The server doesn't understand that. Maybe it takes only https there":
        "Der Server versteht das nicht. Vielleicht nimmt er dort nur https an",
    "The server didn't do it. Its answer was {status}": "Der Server hat es nicht getan. Seine Antwort war {status}",
    "The server's answer can't be read": "Die Antwort des Servers kann nicht gelesen werden",
};
