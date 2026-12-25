// Tests how the tables of winget and Scoop are read.

import assert from "node:assert/strict";
import { test } from "node:test";
import { powershellTable, wingetTables } from "../tables.ts";

const lines = (text: string) => text.split("\n");

// Lines that `winget upgrade --include-unknown` of winget 1.30 wrote, all in their places.
const UPGRADES = `Name                          Id                                 Version       Available      Source
----------------------------------------------------------------------------------------------------
Google Cloud SDK              Google.CloudSDK                    Unknown       596.0.1        winget
PowerToys (Preview) x64       Microsoft.PowerToys                0.102.3290.0  0.103.3551     winget
Zoom Workplace                Zoom.Zoom.EXE                      7.2.5 (51704) 7.3.0 (55624)  winget
22 upgrades available.

The following packages have an upgrade available, but require explicit targeting for upgrade:
Name    Id              Version  Available Source
-------------------------------------------------
Discord Discord.Discord 1.0.9251 1.0.9275  winget
`;

test("the tables of winget are read with the line above them, and without those that follow", () => {
    const [first, second] = wingetTables(lines(UPGRADES));
    assert.deepEqual(first.rows, [
        ["Google Cloud SDK", "Google.CloudSDK", "Unknown", "596.0.1", "winget"],
        ["PowerToys (Preview) x64", "Microsoft.PowerToys", "0.102.3290.0", "0.103.3551", "winget"],
        ["Zoom Workplace", "Zoom.Zoom.EXE", "7.2.5 (51704)", "7.3.0 (55624)", "winget"],
    ]);
    assert.equal(first.above, "");
    assert.deepEqual(second.rows, [["Discord", "Discord.Discord", "1.0.9251", "1.0.9275", "winget"]]);
    assert.match(second.above, /explicit targeting for upgrade:$/);
});

test("a letter of Chinese takes two places, as in the terminal that winget writes for", () => {
    // Written by `winget search tencent`.
    const [table] = wingetTables(
        lines(`Name                             Id                                        Version         Match        Source
--------------------------------------------------------------------------------------------------------------
Tencent Meeting                  Tencent.TencentMeeting                    3.50.0.441      Tag: tencent winget
腾讯视频                         Tencent.TencentVideo                      11.195.4346.0   Tag: tencent winget
比译                             Biyi.Biyi                                 0.6.0+19        Tag: tencent winget
Octop                            Tencent.Octop                             1.0.3b4                      winget`),
    );
    assert.deepEqual(table.rows.slice(1), [
        ["腾讯视频", "Tencent.TencentVideo", "11.195.4346.0", "Tag: tencent", "winget"],
        ["比译", "Biyi.Biyi", "0.6.0+19", "Tag: tencent", "winget"],
        ["Octop", "Tencent.Octop", "1.0.3b4", "", "winget"],
    ]);
});

test("emoji take two places, and letters with a mark of their own take one", () => {
    const [table] = wingetTables([
        "Name      Id    Version",
        "-----------------------",
        "🎬 Films  A.One 1",
        "Cafe\u0301 Bar  B.Two 2",
    ]);
    assert.deepEqual(table.rows, [
        ["🎬 Films", "A.One", "1"],
        ["Cafe\u0301 Bar", "B.Two", "2"],
    ]);
});

test("a flag takes one place, and a letter that winget measures otherwise hides none of the rows below it", () => {
    // The emoji is newer than Windows, which gives it one place.
    const [first, second] = wingetTables([
        "Name             Id           Version",
        "-------------------------------------",
        "7-Zip            7zip.7zip    26.06",
        "\u{1f1fa}\u{1f1e6} Radio          Some.Radio   1.0",
        "\u{1fadf} Splash         Some.Splash  2.0",
        "VLC media player VideoLAN.VLC 3.0.24",
        "4 packages.",
        "Name             Id           Version",
        "-------------------------------------",
        "Zoom             Zoom.Zoom    7.2",
    ]);
    assert.deepEqual(
        first.rows.map(([, id, version]) => [id, version]),
        [
            ["7zip.7zip", "26.06"],
            ["Some.Radio", "1.0"],
            ["VideoLAN.VLC", "3.0.24"],
        ],
    );
    assert.deepEqual(second.rows, [["Zoom", "Zoom.Zoom", "7.2"]]);
});

test("the heads can be in any language, and one of them can have two words", () => {
    const [table] = wingetTables([
        "이름  ID         버전   사용 가능 원본",
        "--------------------------------------",
        "7-Zip 7zip.7zip  25.01  26.06     winget",
        "Git   Git.Git    2.56.1           winget",
        "Zoom  Zoom.Zoom  7.2    7.30 (55) winget",
    ]);
    // The second word of a value begins where that of the head does, but another value goes on there.
    assert.deepEqual(table.rows, [
        ["7-Zip", "7zip.7zip", "25.01", "26.06", "winget"],
        ["Git", "Git.Git", "2.56.1", "", "winget"],
        ["Zoom", "Zoom.Zoom", "7.2", "7.30 (55)", "winget"],
    ]);
});

test("a version with a blank below that of its head is one version, also when no other row shows that", () => {
    const rows = (heads: string, row: string) => wingetTables([heads, "-".repeat(row.length), row])[0].rows;
    const zoom = ["Zoom", "Zoom.Zoom", "7.2", "7.30 (55)"];
    assert.deepEqual(rows("이름 장치 ID   버전 사용 가능", "Zoom Zoom.Zoom 7.2  7.30 (55)"), [zoom]);
    assert.deepEqual(rows("이름 장치 ID   버전 사용 가능 원본", "Zoom Zoom.Zoom 7.2  7.30 (55) winget"), [
        [...zoom, "winget"],
    ]);
});

test("programs that are from no source have names with spaces, and an older winget cuts long ones", () => {
    const [table] = wingetTables([
        "Name              Id                             Version",
        "-------------------------------------------------------",
        "SQL Server        ARP\\Machine\\X64\\Microsoft SQL  17.0",
        "Calculator        MSIX\\Microsoft.WindowsCalcula… 11.2607",
        "Visual Studio Co… Microsoft.VisualStudioCo…      < 1.151",
        "Emoticons         9NP49GZ57VX6                   Unknown",
    ]);
    assert.deepEqual(
        table.rows.map(([, id]) => id),
        [
            "ARP\\Machine\\X64\\Microsoft SQL",
            "MSIX\\Microsoft.WindowsCalcula…",
            "Microsoft.VisualStudioCo…",
            "9NP49GZ57VX6",
        ],
    );
});

test("what isn't a table gives none, and a table can have no rows", () => {
    assert.deepEqual(wingetTables([]), []);
    assert.deepEqual(wingetTables(["-----"]), []);
    assert.deepEqual(wingetTables(lines("No installed package found matching input criteria.\n")), []);
    assert.deepEqual(wingetTables(["Name Id Version", "---------------", "Nothing is there."]), [
        { above: "", rows: [] },
    ]);
});

test("a table of PowerShell is read by its heads, as far as it had room for them", () => {
    // Written by `scoop status`.
    const rows = powershellTable(
        lines(`WARN  Scoop out of date. Run 'scoop update' to get the latest changes.

Name       Installed Version Latest Version Missing Dependencies Info
----       ----------------- -------------- -------------------- ----
glint      0.26.0            0.27.0
7zip       26.05             26.06

Something else`),
    );
    assert.deepEqual(
        rows.map((row) => [row.get("Name"), row.get("Installed Version"), row.get("Latest Version"), row.get("Info")]),
        [
            ["glint", "0.26.0", "0.27.0", ""],
            ["7zip", "26.05", "26.06", ""],
        ],
    );
    const [narrow] = powershellTable(["Name Version", "---- -------", "7zip 26.06"]);
    assert.deepEqual([narrow.get("Version"), narrow.get("Info")], ["26.06", undefined]);
    assert.deepEqual(powershellTable(["WARN  No matches found."]), []);
});
