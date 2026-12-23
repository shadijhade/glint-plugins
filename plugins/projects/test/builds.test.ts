// Tests which folders are offered as something that a project's tools make again, and which never are.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cells, ROOT, start, type Repository } from "./start.ts";

/** What can be freed below these files: the folders of each project, by the tool that makes them. */
async function offered(files: string[], repositories: Record<string, Repository> = {}): Promise<string[]> {
    const all = Object.fromEntries(files.map((file) => [file, "x"]));
    const glint = await start({ files: all, repositories, picked: [] });
    const page = await glint.run("Free up space…", ROOT);
    if (page.rows.length === 0) return [];
    return cells(page, "Project", "Folders", "Made by")
        .map((row) => row.join(" | "))
        .toSorted();
}

test("the file beside a folder says that a tool made it", async () => {
    const made: [by: string, beside: string, file: string][] = [
        ["Cargo", "Cargo.toml", "target\\debug\\app.exe"],
        ["Maven", "pom.xml", "target\\app.jar"],
        ["sbt", "build.sbt", "target\\app.jar"],
        ["Gradle", "build.gradle.kts", "build\\libs\\app.jar"],
        ["Unity", "ProjectSettings\\ProjectVersion.txt", "Library\\ArtifactDB"],
        [".NET", "Api.csproj", "obj\\project.assets.json"],
        [".NET", "Api.fsproj", "bin\\Release\\Api.dll"],
        ["Visual Studio", "Shop.sln", ".vs\\Shop\\v17\\index.db"],
        ["Visual C++", "Engine.vcxproj", "x64\\Debug\\engine.obj"],
        ["Unreal", "Game.uproject", "Intermediate\\Build\\game.obj"],
        ["Godot", "project.godot", ".godot\\editor\\cache.cfg"],
        ["CMake", "CMakeLists.txt", "out\\build\\x64-Debug\\CMakeCache.txt"],
        ["Python", "requirements.txt", ".venv\\pyvenv.cfg"],
        ["tox", "tox.ini", ".tox\\py313\\a.py"],
        ["Dart", "pubspec.yaml", "build\\app.dill"],
        ["Go", "go.mod", "vendor\\modules.txt"],
        ["Mix", "mix.exs", "_build\\dev\\a.beam"],
        ["Cabal", "shop.cabal", "dist-newstyle\\a.o"],
        ["Zig", "build.zig", "zig-out\\app.exe"],
        ["Elm", "elm.json", "elm-stuff\\a.elmi"],
        ["Terraform", "main.tf", ".terraform\\providers\\a.exe"],
    ];
    const files = made.flatMap(([, beside, file], at) => [`p${at}\\${beside}`, `p${at}\\${file}`]);
    const all = made.map(([by, , file], at) => `p${at} | ${file.split("\\")[0]} | ${by}`);
    assert.deepEqual(await offered(files), all.toSorted());
});

test("a folder that only has the name of a build stays", async () => {
    const files = [
        "a\\target\\plan.txt",
        "b\\bin\\tool.txt",
        // Old websites have the libraries there that somebody gave them.
        "c\\Web.csproj",
        "c\\bin\\Given.dll",
        // Nobody could make this one again, as nothing says what was in it.
        "d\\venv\\pyvenv.cfg",
        "e\\build\\notes.txt",
        "e\\CMakeLists.txt",
        "f\\Shop.sln",
        "f\\x64\\native.dll",
        "g\\requirements.txt",
        "g\\venv\\travel.txt",
    ];
    assert.deepEqual(await offered(files), []);
});

test("what Python keeps for itself needs no file beside it", async () => {
    const files = ["tool\\a\\__pycache__\\x.pyc", "tool\\b\\__pycache__\\y.pyc", "tool\\b\\.pytest_cache\\z"];
    assert.deepEqual(await offered(files, { tool: {} }), ["tool | .pytest_cache, __pycache__ | Python"]);
});

test("packages and builds of Node need a lock file, as installed programs have such folders, too", async () => {
    const files = [
        "shop\\package.json",
        "shop\\pnpm-lock.yaml",
        "shop\\node_modules\\left\\package.json",
        "shop\\node_modules\\left\\dist\\left.js",
        "shop\\.next\\build.js",
        "Editor\\package.json",
        "Editor\\dist\\editor.js",
        "Editor\\node_modules\\left\\left.js",
        "Wiki\\composer.json",
        "Wiki\\composer.lock",
        "Wiki\\vendor\\autoload.php",
    ];
    assert.deepEqual(await offered(files), ["shop | .next | Node", "shop | node_modules | npm"]);
});

test("where Git keeps what is around them, they need none", async () => {
    const files = [
        "shop\\packages\\cart\\package.json",
        "shop\\packages\\cart\\dist\\cart.js",
        "shop\\server\\composer.json",
        "shop\\server\\vendor\\autoload.php",
        // Somebody has unpacked this in the project, and Git passes it over.
        "shop\\tools\\Editor\\package.json",
        "shop\\tools\\Editor\\dist\\editor.js",
    ];
    const keeps = ["packages/cart/package.json", "server/composer.json"];
    const all = ["shop | dist | Node", "shop | vendor | Composer"];
    assert.deepEqual(await offered(files, { shop: { keeps } }), all);
});

test("what Git keeps is never offered, whatever its capitals", async () => {
    const files = [
        "site\\package.json",
        "site\\package-lock.json",
        "site\\Dist\\index.html",
        "site\\out\\deep\\page.html",
        "site\\coverage\\index.html",
        "tool\\Tool.csproj",
        "tool\\obj\\a.cache",
    ];
    const repositories = {
        // The second one is a submodule, of which Git keeps only the folder.
        site: { keeps: ["package.json", "DIST/index.html", "out/deep"] },
        tool: { keeps: ["Tool.csproj", "obj"] },
    };
    assert.deepEqual(await offered(files, repositories), ["site | coverage | Node"]);
});

test("a build that is published from a repository of its own stays", async () => {
    const files = ["site\\package.json", "site\\yarn.lock", "site\\dist\\index.html"];
    assert.deepEqual(await offered(files, { "site\\dist": {} }), []);
});

test("nothing is offered where programs are installed", async () => {
    const program = ["package.json", "package-lock.json", "dist\\a.js", "node_modules\\b\\b.js"];
    const places = [
        "AppData\\Local\\Programs\\Editor",
        ".vscode\\extensions\\left",
        "scoop\\apps\\editor\\current",
        "Editor\\resources\\app",
        "go\\pkg\\mod\\example.com\\tool@v1.0.0\\web",
    ];
    const files = places.flatMap((place) => program.map((file) => `${place}\\${file}`));
    assert.deepEqual(await offered(files), []);
    const inside = { "C:\\Program Files\\Editor\\package.json": "", "C:\\Program Files\\Editor\\yarn.lock": "" };
    const glint = await start({ files: { ...inside, "C:\\Program Files\\Editor\\dist\\a.js": "x" } });
    assert.deepEqual((await glint.run("Free up space…", "C:\\Program Files")).rows, []);
});
