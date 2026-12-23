// Tells what kind of project is in a folder, by the files that its tools want there.

/**
 * The signs of each kind: names in small letters, in which a `*` stands for any text. That of a folder ends with a `\`.
 * Where a folder has the signs of several, the first of them counts. An engine writes the files of a language beside its
 * own, and many projects have a package.json only for their tools.
 */
const KINDS: readonly (readonly [kind: string, ...signs: string[]])[] = [
    ["Unity", "projectsettings\\"],
    ["Unreal", "*.uproject"],
    ["Godot", "project.godot"],
    ["Rust", "cargo.toml"],
    ["Go", "go.mod"],
    [".NET", "*.csproj", "*.fsproj", "*.vbproj"],
    ["C++", "*.vcxproj", "cmakelists.txt", "meson.build"],
    ["Dart", "pubspec.yaml"],
    ["Swift", "package.swift", "podfile"],
    ["Java", "pom.xml", "build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"],
    ["Scala", "build.sbt"],
    ["PHP", "composer.json"],
    ["Ruby", "gemfile", "*.gemspec"],
    ["Elixir", "mix.exs"],
    ["Haskell", "stack.yaml", "*.cabal"],
    ["Zig", "build.zig"],
    ["Elm", "elm.json"],
    ["Python", "pyproject.toml", "setup.py", "requirements.txt", "pipfile"],
    ["Terraform", "*.tf"],
    ["Node", "package.json"],
];

/** These write projects of other kinds below their own, for each system that they build for. */
const ENGINES: readonly string[] = ["Unity", "Unreal", "Godot", "Dart"];

/** A solution has projects of .NET or of C++ below it, and these say which. */
const SOLUTIONS = ["*.sln", "*.slnx"];

export const KIND_SIGNS = [...KINDS.flatMap(([, ...signs]) => signs), ...SOLUTIONS];

/** Whether a folder with these `signs` has a project of some kind in it. */
export function isCode(signs: ReadonlySet<string>): boolean {
    return kindOf(signs) !== undefined || SOLUTIONS.some((sign) => signs.has(sign));
}

/** The kind of what has these `signs` in its folder. */
export function kindOf(signs: ReadonlySet<string>): string | undefined {
    return KINDS.find(([, ...each]) => each.some((sign) => signs.has(sign)))?.[0];
}

/**
 * What a project is made with, from the kinds of the folders in it and how deep they are: that of the outermost one, and
 * the one that most of the others have. What is far below is only in a test or an example.
 */
export function mainKinds(each: readonly { kind: string; depth: number }[]): string[] {
    const order = (kind: string) => KINDS.findIndex(([other]) => other === kind);
    const inwards = each.toSorted((one, other) => one.depth - other.depth || order(one.kind) - order(other.kind));
    const [first, ...others] = inwards;
    if (!first) return [];
    if (ENGINES.includes(first.kind)) return [first.kind];
    const near = others.filter(({ kind, depth }) => kind !== first.kind && depth <= first.depth + 2);
    const groups = [...Map.groupBy(near, ({ kind }) => kind)].sort(([, one], [, other]) => other.length - one.length);
    return [first.kind, ...groups.map(([kind]) => kind)].slice(0, 2);
}
