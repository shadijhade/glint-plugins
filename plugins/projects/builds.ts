// Tells which folders a project's tools make again: builds, packages and caches. A name alone is no proof. What stands
// beside the folder or in it has to say that it is one.

import { itemAt, type Item } from "glint";

interface Rule {
    /** The tool that makes it. */
    by: string;
    /** What the folder is called, in small letters. */
    names: readonly string[];
    /** One of these is beside it, written as the signs in kinds.ts are. */
    beside?: readonly string[];
    /** One of these is in it. */
    inside?: readonly string[];
    /**
     * Programs that somebody installed have such a folder beside such a file, too, and nothing makes theirs again. So one
     * of these has to be beside it as well, unless Git keeps what is around it.
     */
    locks?: readonly string[];
}

/** What a tool can make again. */
export interface Made {
    by: string;
    /** Whether it is certain without asking Git that this was made here. */
    isSure: boolean;
}

const GRADLE = ["build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"];
const DOTNET = ["*.csproj", "*.fsproj", "*.vbproj"];

/** Files that say which packages a Python environment had. Without one of them, nobody could make it again. */
const REQUIREMENTS = ["requirements.txt", "pyproject.toml", "setup.py", "pipfile"];

/** What the tools that run with Node write into, and what is there once they have fetched a project's packages. */
const NODE = [
    ...[".next", ".nuxt", ".output", ".svelte-kit", ".angular", ".expo", ".vite", ".turbo", ".parcel-cache", ".cache"],
    ...["dist", "out", "coverage", "storybook-static"],
];
const NODE_LOCKS = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb"];

const CMAKE = ["build", "cmake-build-debug", "cmake-build-release", "cmake-build-relwithdebinfo"];

const RULES: readonly Rule[] = [
    { by: "npm", names: ["node_modules"], beside: ["package.json"], locks: NODE_LOCKS },
    { by: "Node", names: NODE, beside: ["package.json"], locks: NODE_LOCKS },
    { by: "Cargo", names: ["target"], beside: ["cargo.toml"] },
    { by: "Maven", names: ["target"], beside: ["pom.xml"] },
    { by: "sbt", names: ["target"], beside: ["build.sbt"] },
    { by: "Gradle", names: [".gradle", "build", ".cxx", ".externalnativebuild"], beside: GRADLE },
    // Before .NET, whose files Unity writes beside its own.
    { by: "Unity", names: ["library", "temp", "obj", "logs"], beside: ["projectsettings\\"] },
    { by: ".NET", names: ["obj", "testresults"], beside: DOTNET },
    // Old websites keep the libraries that they were given in "bin" itself.
    { by: ".NET", names: ["bin"], beside: DOTNET, inside: ["Debug", "Release", "x64", "x86"] },
    { by: "Visual Studio", names: [".vs"], beside: [...DOTNET, "*.vcxproj", "*.sln", "*.slnx"] },
    { by: "Visual C++", names: ["debug", "release", "x64", "arm64", "ipch"], beside: ["*.vcxproj"] },
    { by: "Unreal", names: ["binaries", "intermediate", "deriveddatacache"], beside: ["*.uproject"] },
    { by: "Godot", names: [".godot", ".import"], beside: ["project.godot"] },
    { by: "CMake", names: CMAKE, inside: ["CMakeCache.txt"] },
    // Visual Studio has a folder in it for each way to build.
    { by: "CMake", names: ["out"], beside: ["cmakelists.txt"], inside: ["build", "CMakeCache.txt"] },
    { by: "Python", names: [".venv", "venv"], beside: REQUIREMENTS, inside: ["pyvenv.cfg"] },
    // Nothing else is called so.
    { by: "Python", names: ["__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "htmlcov"] },
    { by: "tox", names: [".tox"], beside: ["tox.ini", "pyproject.toml", "setup.cfg"] },
    { by: "Nox", names: [".nox"], beside: ["noxfile.py"] },
    { by: "PDM", names: ["__pypackages__"], beside: ["pyproject.toml"] },
    { by: "Dart", names: [".dart_tool", "build"], beside: ["pubspec.yaml"] },
    { by: "Swift", names: [".build"], beside: ["package.swift"] },
    // Whole applications are given away with it, and with the file that has its versions.
    { by: "Composer", names: ["vendor"], beside: ["composer.json"], inside: ["autoload.php"], locks: [] },
    { by: "Go", names: ["vendor"], beside: ["go.mod"], inside: ["modules.txt"] },
    { by: "Mix", names: ["_build", ".elixir_ls"], beside: ["mix.exs"] },
    { by: "Stack", names: [".stack-work"], beside: ["stack.yaml"] },
    { by: "Cabal", names: ["dist-newstyle"], beside: ["*.cabal"] },
    { by: "Zig", names: [".zig-cache", "zig-cache", "zig-out"], beside: ["build.zig"] },
    { by: "Elm", names: ["elm-stuff"], beside: ["elm.json"] },
    { by: "Terraform", names: [".terraform"], beside: ["*.tf"] },
];

/** All names that such a folder can have, in small letters. */
export const BUILD_NAMES: ReadonlySet<string> = new Set(RULES.flatMap(({ names }) => names));

export const BUILD_SIGNS = RULES.flatMap(({ beside = [], locks = [] }) => [...beside, ...locks]);

/** What makes a `folder` again that has these signs `beside` it. There is nothing for a folder of the person's own. */
export async function makerOf(folder: Item, beside: ReadonlySet<string>): Promise<Made | undefined> {
    const name = folder.name.toLowerCase();
    const isBeside = (sign: string) => beside.has(sign);
    for (const { by, names, beside: signs, inside, locks } of RULES) {
        if (!names.includes(name) || (signs && !signs.some(isBeside))) continue;
        if (inside && !(await hasOne(folder, inside))) continue;
        // Some publish what they built from a repository of its own, and there can be work in that.
        if (await hasOne(folder, [".git"])) return undefined;
        return { by, isSure: !locks || locks.some(isBeside) };
    }
    return undefined;
}

async function hasOne(folder: Item, names: readonly string[]): Promise<boolean> {
    for (const name of names) {
        if (await itemAt(`${folder.path}\\${name}`)) return true;
    }
    return false;
}
