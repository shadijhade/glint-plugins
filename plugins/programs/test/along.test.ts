// Tests the list “Take along”: what it saves, and what it installs from such a file.

import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, startPc, until, type Package } from "./pc.ts";

const winget = (): Package[] => [
    { id: "7zip.7zip", name: "7-Zip", version: "26.06" },
    { id: "Mozilla.Firefox", name: "Firefox", newest: "162.0.2" },
];
const scoop = (): Package[] => [
    { id: "ripgrep", version: "15.1.0" },
    { id: "neovim", newest: "0.12.0", source: "extras" },
];

/** As `winget export` writes it. */
const EXPORTED = `{
	"$schema" : "https://aka.ms/winget-packages.schema.2.0.json",
	"CreationDate" : "2026-12-23T08:15:00.000-00:00",
	"Sources" : 
	[
		{
			"Packages" : 
			[
				{
					"PackageIdentifier" : "7zip.7zip"
				},
				{
					"PackageIdentifier" : "Mozilla.Firefox",
					"Version" : "162.0.1"
				}
			],
			"SourceDetails" : 
			{
				"Argument" : "https://cdn.winget.microsoft.com/cache",
				"Identifier" : "Microsoft.Winget.Source_8wekyb3d8bbwe",
				"Name" : "winget",
				"Type" : "Microsoft.PreIndexed.Package"
			}
		}
	],
	"WinGetVersion" : "1.30.320"
}`;

type On = Parameters<typeof startPc>[0];

async function openList(on: On, files: Record<string, string | Uint8Array | null>) {
    const { glint, asked } = await startPc(on, { files, picks: ["C:\\Lists"] });
    const page = await glint.place("Programs");
    await page.fill("Show", "Take along");
    await page.press("Open a list…");
    return { glint, asked, page };
}

test("the list is saved as winget and Scoop write it themselves", async () => {
    const files = { "C:\\Lists\\": null };
    const { glint, asked } = await startPc({ winget: winget(), scoop: scoop() }, { files, picks: ["C:\\Lists"] });
    const page = await glint.place("Programs");
    await page.fill("Show", "Take along");
    await page.press("Save the list…");
    assert.deepEqual(glint.paths.toSorted(), [
        "C:\\Lists\\Programs of Scoop.json",
        "C:\\Lists\\Programs of winget.json",
    ]);
    assert.ok(page.texts.some((text) => text.includes("“Programs of winget.json” is in “Lists”")));
    const [source] = JSON.parse(glint.text("C:\\Lists\\Programs of winget.json")).Sources;
    assert.deepEqual(source.Packages, [{ PackageIdentifier: "7zip.7zip" }]);
    assert.deepEqual(JSON.parse(glint.text("C:\\Lists\\Programs of Scoop.json")).apps[0].Name, "ripgrep");
    assert.deepEqual(changes(asked), []);
});

test("where there is no Scoop, only winget's list is saved", async () => {
    const files = { "C:\\Lists\\": null };
    const { glint } = await startPc({ winget: winget() }, { files, picks: ["C:\\Lists"] });
    const page = await glint.place("Programs");
    await page.fill("Show", "Take along");
    assert.deepEqual(page.rows, []);
    await page.press("Save the list…");
    assert.equal(glint.paths.length, 1);
    assert.deepEqual(page.texts.slice(1), ["“Programs of winget.json” is in “Lists”"]);
});

test("a list from another PC is installed, but for what is here already", async () => {
    const buckets = [
        { Name: "main", Source: "https://github.com/ScoopInstaller/Main" },
        { Name: "extras", Source: "https://github.com/ScoopInstaller/Extras" },
        { Name: "unused", Source: "https://github.com/somebody/unused" },
    ];
    const apps = [
        { Name: "ripgrep", Version: "15.0.0", Source: "main", Info: "" },
        { Name: "neovim", Version: "0.12.0", Source: "extras", Info: "" },
    ];
    const { asked, page } = await openList(
        { winget: winget(), scoop: scoop() },
        {
            "C:\\Lists\\a.json": EXPORTED,
            "C:\\Lists\\a.txt": "This isn't a list",
            "C:\\Lists\\b.json": JSON.stringify({ buckets, apps }),
        },
    );
    const installed = { chip: "installed", tone: "good" };
    assert.deepEqual(page.rows, [
        ["7-Zip", "winget", installed],
        ["Mozilla.Firefox", "winget", null],
        ["ripgrep", "Scoop", installed],
        ["neovim", "Scoop", null],
    ]);
    assert.deepEqual(page.ticked.table, [1, 3]);
    await page.press("Install 2 programs");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "scoop bucket add extras https://github.com/ScoopInstaller/Extras",
        "winget install --exact --id Mozilla.Firefox --source winget --disable-interactivity",
        "scoop install extras/neovim",
    ]);
});

test("the menu of a program in a list installs that one alone, from the bucket that it needs", async () => {
    const buckets = [{ Name: "extras", Source: "https://github.com/ScoopInstaller/Extras" }];
    const apps = ["neovim", "fzf"].map((Name) => ({ Name, Version: "1.0", Source: "extras", Info: "" }));
    const list = JSON.stringify({ buckets, apps });
    const { asked, page } = await openList({ winget: [], scoop: scoop() }, { "C:\\Lists\\scoop.json": list });
    assert.deepEqual(page.menu(1), ["Show more", "Install"]);
    await page.choose("Install", 1);
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "scoop bucket add extras https://github.com/ScoopInstaller/Extras",
        "scoop install extras/fzf",
    ]);
});

test("a list that was saved again stands beside the old one, and what is in both is installed once", async () => {
    const { glint } = await startPc(
        { winget: winget(), scoop: scoop() },
        { files: { "C:\\Lists\\": null }, picks: ["C:\\Lists", "C:\\Lists"] },
    );
    const page = await glint.place("Programs");
    await page.fill("Show", "Take along");
    await page.press("Save the list…");
    await page.press("Save the list…");
    const files = Object.fromEntries(glint.paths.map((path) => [path, glint.text(path)]));
    assert.equal(glint.paths.length, 4);
    const other = await openList({ winget: [], scoop: [] }, files);
    assert.deepEqual(other.page.rows, [
        ["7zip.7zip", "winget", null],
        ["ripgrep", "Scoop", null],
    ]);
    assert.deepEqual(other.page.ticked.table, [0, 1]);
});

test("a list that PowerShell wrote in its own encoding is read, too", async () => {
    const units = Uint16Array.from(`\ufeff${EXPORTED}`, (letter) => letter.charCodeAt(0));
    const { page } = await openList({ winget: winget() }, { "C:\\Lists\\programs.json": new Uint8Array(units.buffer) });
    assert.deepEqual(page.ticked.table, [1]);
});

test("nothing in a list becomes an option or a command", async () => {
    const list = {
        Sources: [
            {
                SourceDetails: { Name: "--override" },
                Packages: [
                    { PackageIdentifier: "--all" },
                    { PackageIdentifier: "a b" },
                    { PackageIdentifier: 7 },
                    null,
                ],
            },
            { SourceDetails: null, Packages: [{ PackageIdentifier: "Good.One" }] },
            "nothing",
        ],
        apps: [
            { Name: "a;calc", Source: "main" },
            { Name: "good", Source: "https://example.com/good.json" },
            { Name: "fine", Source: "mine" },
        ],
        buckets: [{ Name: "mine", Source: "file:///C:/mine & calc" }],
    };
    const { asked, page } = await openList({ winget: [], scoop: [] }, { "C:\\Lists\\list.json": JSON.stringify(list) });
    assert.deepEqual(page.rows, [
        ["Good.One", "winget", null],
        ["fine", "Scoop", null],
    ]);
    await page.press("Install 2 programs");
    await until(() => page.buttons.includes("Back"));
    assert.deepEqual(changes(asked), [
        "winget install --exact --id Good.One --disable-interactivity",
        "scoop install mine/fine",
    ]);
});

test("a folder without a list says so, whatever else is in it", async () => {
    const files = {
        "C:\\Lists\\settings.json": '{"Sources": 5}',
        "C:\\Lists\\broken.json": "{",
        "C:\\Lists\\a.txt": EXPORTED,
    };
    await assert.rejects(openList({ winget: winget() }, files), /There is no list of programs in “Lists”/);
});

test("without a Scoop that works, what is from winget is installed, and the rest says why it isn't", async () => {
    const apps = [{ Name: "ripgrep", Version: "15.0.0", Source: "main", Info: "" }];
    const files = { "C:\\Lists\\a.json": EXPORTED, "C:\\Lists\\b.json": JSON.stringify({ apps }) };
    const broken: On = { scoop: [], instead: { scoop: { text: "It is broken\r\n", code: 1 } } };
    for (const [scoop, reason] of [
        [{}, "scoop isn't on this PC"],
        [broken, "It is broken"],
    ] as const) {
        const { page } = await openList({ winget: winget(), ...scoop }, files);
        await page.tick(2);
        await page.press("Install 2 programs");
        await until(() => page.buttons.includes("Back"));
        assert.deepEqual(page.rows, [
            ["Mozilla.Firefox", "Install", { chip: "done", tone: "good" }, ""],
            ["ripgrep", "Install", { chip: "failed", tone: "bad" }, reason],
        ]);
    }
});

test("programs of Scoop aren't ticked where there is no Scoop", async () => {
    const apps = [{ Name: "ripgrep", Version: "15.0.0", Source: "main", Info: "" }];
    const { page } = await openList({ winget: [] }, { "C:\\Lists\\scoop.json": JSON.stringify({ apps }) });
    assert.deepEqual(page.ticked.table, []);
    assert.deepEqual(page.menu(0), []);
    assert.ok(page.texts.some((text) => text.includes("Get it at scoop.sh first")));
});
