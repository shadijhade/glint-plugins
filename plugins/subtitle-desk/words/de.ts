// What the plugin says in German, by the sentences of its code.

export const de = {
    "{n} subtitles": "{n} Untertitel",
    "Move {n} subtitles": "{n} Untertitel verschieben",
    "{n} have a problem": { one: "{n} hat ein Problem", other: "{n} haben ein Problem" },
    "{n} overlaps are put right": { one: "{n} Überschneidung ist behoben", other: "{n} Überschneidungen sind behoben" },
    "{n} begin together with another and stay as they are": {
        one: "{n} beginnt zugleich mit einem anderen und bleibt, wie er ist",
        other: "{n} beginnen zugleich mit einem anderen und bleiben, wie sie sind",
    },
    "Convert {n} files": { one: "{n} Datei umwandeln", other: "{n} Dateien umwandeln" },
    "{n} files are written": { one: "{n} Datei ist geschrieben", other: "{n} Dateien sind geschrieben" },
    "{n} files have this format already": {
        one: "{n} Datei hat dieses Format schon",
        other: "{n} Dateien haben dieses Format schon",
    },

    // What can be wrong with a file
    "Line {line}: this isn't a time that a subtitle can have": "Zeile {line}: So kann die Zeit eines Untertitels nicht aussehen",
    "Line {line}: this text has no time": "Zeile {line}: Dieser Text hat keine Zeit",
    "The file ends in the middle of a subtitle": "Die Datei endet mitten in einem Untertitel",
    "It doesn't begin with WEBVTT, as such a file has to": "Sie beginnt nicht mit WEBVTT, wie es bei so einer Datei sein muss",
    "It has no part called [Events], where the subtitles stand": "Ihr fehlt der Teil [Events], in dem die Untertitel stehen",
    "Line {line}: the subtitles begin before it is said what they have":
        "Zeile {line}: Die Untertitel beginnen, bevor gesagt ist, was sie haben",
    "Line {line}: something is missing in this subtitle": "Zeile {line}: In diesem Untertitel fehlt etwas",
    "It is too large for subtitles": "Sie ist zu groß für Untertitel",
    "There is no text in it": "Es ist kein Text darin",
    "There are no subtitles in it": "Es sind keine Untertitel darin",

    // The table
    Begins: "Beginnt",
    Seconds: "Sekunden",
    Text: "Text",
    Problem: "Problem",
    "Overlaps the next": "Überschneidet den nächsten",
    "Too fast to read": "Zu schnell zum Lesen",
    "Line too long": "Zeile zu lang",
    "Ends before it begins": "Endet vor dem Beginn",
    "Nothing is wrong with them": "Mit ihnen ist alles in Ordnung",

    // The editor
    "Times of {name}": "Zeiten von {name}",
    Move: "Verschieben",
    Stretch: "Strecken",
    Overlaps: "Überschneidungen",
    "By how much": "Um wie viel",
    "Less than 0 is earlier. All are moved while none is ticked":
        "Weniger als 0 ist früher. Ist keiner angehakt, werden alle verschoben",
    "Type by how much to move them": "Geben Sie ein, um wie viel sie verschoben werden",
    "One subtitle": "Ein Untertitel",
    "Another one after it": "Ein anderer danach",
    "It is to begin at": "Er soll beginnen bei",
    "All others are moved in proportion": "Alle anderen werden im Verhältnis dazu verschoben",
    "There is no subtitle with this number": "Es gibt keinen Untertitel mit dieser Nummer",
    "Type a time such as 1:02:03.5": "Geben Sie eine Zeit wie 1:02:03,5 ein",
    "The first one has to begin before the other": "Der erste muss vor dem anderen beginnen",
    "Subtitle {number} would begin before the film": "Untertitel {number} würde vor dem Film beginnen",
    "Least gap": "Kleinste Lücke",
    "The earlier one ends sooner. In ASS, subtitles can overlap on purpose":
        "Der frühere endet eher. In ASS können sich Untertitel mit Absicht überschneiden",
    "Put overlaps right": "Überschneidungen beheben",
    "There are no overlaps": "Es gibt keine Überschneidungen",
    Undo: "Rückgängig",
    "Your changes aren't saved yet": "Ihre Änderungen sind noch nicht gespeichert",
    "Save over the file": "In die Datei speichern",
    "Save beside it": "Daneben speichern",
    "{name} edited": "{name} bearbeitet",
    "Saved as {name}": "Gespeichert als {name}",

    // The letters of old files
    "Letters of the old file": "Buchstaben der alten Datei",
    "The file isn't in UTF-8. If letters are wrong, choose others. It is written as UTF-8":
        "Die Datei ist nicht in UTF-8. Wenn Buchstaben falsch sind, wählen Sie andere. Geschrieben wird UTF-8",
    "For files that aren't in UTF-8": "Für Dateien, die nicht in UTF-8 sind",
    "Western Europe": "Westeuropa",
    "Central Europe": "Mitteleuropa",
    Cyrillic: "Kyrillisch",
    Greek: "Griechisch",
    Turkish: "Türkisch",
    Hebrew: "Hebräisch",
    Arabic: "Arabisch",

    // The converter
    "Convert subtitles": "Untertitel umwandeln",
    "Convert into": "Umwandeln in",
    "Only bold, italic and underlined go along. Places, colors and names of speakers are lost":
        "Nur fett, kursiv und unterstrichen bleiben. Positionen, Farben und Namen der Sprecher gehen verloren",
    File: "Datei",
    "Not converted because": "Nicht umgewandelt, weil",
};
