// Tests which folders are projects, and of which kind they are said to be.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cells, ON_MAIN, start, type Repository } from "./start.ts";

/** The projects that are found in these files, with their kinds. */
async function found(files: string[], repositories: Record<string, Repository> = {}): Promise<Record<string, string>> {
    const glint = await start({ files: Object.fromEntries(files.map((file) => [file, ""])), repositories });
    const page = await glint.place("Projects");
    return Object.fromEntries(cells(page, "Project", "Kind"));
}

test("the kind of a project is told by the file that its tools want there", async () => {
    const signs = {
        Unity: "ProjectSettings\\ProjectVersion.txt",
        Unreal: "Game.uproject",
        Godot: "project.godot",
        Rust: "Cargo.toml",
        Go: "go.mod",
        ".NET": "Shop.Api.csproj",
        "C++": "CMakeLists.txt",
        Dart: "pubspec.yaml",
        Swift: "Package.swift",
        Java: "build.gradle.kts",
        Scala: "build.sbt",
        PHP: "composer.json",
        Ruby: "shop.gemspec",
        Elixir: "mix.exs",
        Haskell: "shop.cabal",
        Zig: "build.zig",
        Elm: "elm.json",
        Python: "pyproject.toml",
        Terraform: "main.tf",
        Node: "package.json",
    };
    const files = Object.entries(signs).map(([kind, file]) => `${kind.replace(".", "dot")} here\\${file}`);
    const kinds = Object.keys(signs).map((kind) => [`${kind.replace(".", "dot")} here`, kind]);
    assert.deepEqual(await found([...files, "notes\\list.txt"]), Object.fromEntries(kinds));
});

test("the outermost folder says what a project is made with, and then what most of the others have", async () => {
    const files = [
        "shop\\package.json",
        "shop\\server\\Api\\Api.csproj",
        "shop\\server\\Core\\Core.csproj",
        "shop\\tools\\release\\go.mod",
        // What is far below is only an example, however many there are.
        ...["a", "b", "c"].map((name) => `shop\\docs\\examples\\rust\\${name}\\Cargo.toml`),
    ];
    assert.deepEqual(await found(files), { shop: "Node, .NET" });
});

test("a language comes before the package.json that is only there for its tools", async () => {
    assert.deepEqual(await found(["app\\package.json", "app\\Cargo.toml"]), { app: "Rust" });
});

test("what an engine writes for each system isn't a second kind", async () => {
    const files = [
        "game\\ProjectSettings\\ProjectVersion.txt",
        "game\\Assembly-CSharp.csproj",
        "app\\pubspec.yaml",
        "app\\android\\build.gradle",
        "app\\windows\\CMakeLists.txt",
    ];
    assert.deepEqual(await found(files), { game: "Unity", app: "Dart" });
});

test("a solution is one project, and those in it say what it is made with", async () => {
    const files = ["shop\\Shop.slnx", "shop\\src\\Api\\Api.csproj", "shop\\src\\Web\\Web.fsproj"];
    assert.deepEqual(await found(files), { shop: ".NET" });
});

test("a project in another belongs to that one, unless it is a repository of its own", async () => {
    const files = ["shop\\package.json", "shop\\packages\\cart\\package.json", "shop\\vendored\\engine\\Cargo.toml"];
    const repositories = { shop: {}, "shop\\vendored\\engine": {} };
    assert.deepEqual(await found(files, repositories), { shop: "Node", "shop\\vendored\\engine": "Rust" });
});

test("a repository without code is a project, too", async () => {
    assert.deepEqual(await found(["book\\one.md"], { book: {} }), { book: "" });
});

test("a submodule belongs to the project that has it, and its changes are changes there", async () => {
    const glint = await start({
        files: { "shop\\lib\\.git": "gitdir: ../.git/modules/lib\n", "shop\\lib\\go.mod": "" },
        repositories: {
            shop: { status: [...ON_MAIN, "? new.txt"] },
            "shop\\lib": { status: [...ON_MAIN, "# stash 1", "? one.go", "? two.go"], ahead: 5 },
        },
    });
    const page = await glint.place("Projects");
    assert.deepEqual(cells(page, "Project", "Changes", "Stashes", "To push"), [["shop", 3, 1, 5]]);
});

test("a submodule that Git can't read is told, beside what is known of the rest", async () => {
    const files = {
        "shop\\lib\\.git": "gitdir: ../.git/modules/lib\n",
        "shop\\more\\.git": "gitdir: ../.git/modules/m\n",
    };
    const refusal = "fatal: gitfile does not point to a valid repository: D:/Code/shop/lib/.git\n";
    const repositories = {
        shop: { status: [...ON_MAIN, "? new.txt"] },
        "shop\\lib": { refusal },
        "shop\\more": { ahead: 2 },
    };
    const page = await (await start({ files, repositories })).place("Projects");
    assert.deepEqual(cells(page, "Branch", "Changes", "To push"), [
        [{ chip: "Git can't read it", tone: "warn" }, 1, 2],
    ]);
    assert.match(page.texts[1], /^Git can't read some of these projects\./);
});

test("a worktree is a project, and what its repository has besides counts only there", async () => {
    const calls: string[][] = [];
    const glint = await start({
        files: { "shop-fix\\.git": "gitdir: D:/Code/shop/.git/worktrees/shop-fix\n" },
        repositories: {
            shop: { status: [...ON_MAIN, "# stash 2"] },
            "shop-fix": { status: ["# branch.oid 096eb9ea", "# branch.head fix", "# stash 2"] },
        },
        calls,
    });
    const page = await glint.place("Projects");
    const rows = cells(page, "Project", "Branch", "Stashes").toSorted();
    assert.deepEqual(rows, [
        ["shop", "main", 2],
        ["shop-fix", "fix", null],
    ]);
    const counted = calls.filter((args) => args.includes("rev-list")).map((args) => args.includes("--branches"));
    assert.deepEqual(counted.toSorted(), [false, true]);
});

test("a folder of the person's own can have the name of a build", async () => {
    const files = ["build\\tools\\go.mod", "Library\\app\\Cargo.toml", "target\\readme.txt"];
    assert.deepEqual(await found(files, { target: {} }), {
        "build\\tools": "Go",
        "Library\\app": "Rust",
        target: "",
    });
});

test("one of them that nobody can read is passed over, as any other folder is", async () => {
    const files = {
        "shop\\go.mod": "",
        "logs\\": { fails: "Access is denied" },
        "more\\": { fails: "Access is denied" },
    };
    assert.deepEqual(cells(await (await start({ files })).place("Projects"), "Project"), [["shop"]]);
    // It says why when that is the folder in which all of them should be.
    const closed = await start({ files: { "D:\\Work\\": { fails: "Access is denied" } }, picked: ["D:\\Work"] });
    await assert.rejects(closed.place("Projects"), /Access is denied/);
});

test("programs and packages that were installed aren't projects of the person", async () => {
    const files = [
        "scoop\\apps\\editor\\1.2\\package.json",
        "Editor\\resources\\app\\package.json",
        "go\\pkg\\mod\\example.com\\tool@v1.0.0\\go.mod",
        "notes\\node_modules\\left\\package.json",
        ".cargo\\registry\\left\\Cargo.toml",
        "You\\AppData\\Local\\Editor\\package.json",
        "shop\\go.mod",
    ];
    assert.deepEqual(await found(files), { shop: "Go" });
});

test("one file beside all projects doesn't make a single one of them", async () => {
    assert.deepEqual(await found(["package.json", "api\\go.mod", "site\\package.json"]), { api: "Go", site: "Node" });
    // Somebody can also pick the project's own folder.
    assert.deepEqual(await found(["package.json", "src\\main.js"]), { Code: "Node" });
});

test("a folder with thousands of files says how far it is", async () => {
    const pages = Array.from({ length: 12_000 }, (_, number) => `book\\page ${number}.md`);
    const glint = await start({
        files: Object.fromEntries(pages.map((path) => [path, ""])),
        repositories: { book: {} },
    });
    const page = await glint.place("Projects");
    assert.deepEqual(
        page.progress.slice(0, 2).map(({ text }) => text),
        ["Code: 5,000 files so far", "Code: 10,000 files so far"],
    );
    // Then Git is asked, and what can be freed is measured.
    assert.deepEqual(page.progress.at(-1), { done: 0, of: 2, text: "book" });
});

test("a drive can be picked, and what Windows keeps there is passed over", async () => {
    const parts = Array.from({ length: 5_000 }, (_, number) => `E:\\Windows\\WinSxS\\part ${number}\\go.mod`);
    const files = Object.fromEntries(["E:\\shop\\go.mod", ...parts].map((path) => [path, ""]));
    const page = await (await start({ files, picked: ["E:\\"] })).place("Projects");
    assert.deepEqual(cells(page, "Project"), [["shop"]]);
    assert.ok(!page.progress.some(({ text }) => text?.includes("so far")));
});
