// Starts the plugin for a test, with a Git that is made up.

import { startGlint, type Glint, type Started, type Written } from "glint/test";
import plugin from "../main.ts";
import manifest from "../plugin.json" with { type: "json" };

/** Where the repositories of the tests are. */
export const ROOT = "D:\\Site";

/** What Git answers. Its settings and "-c" don't stand among the `args`: these begin with the command. */
export type Git = (args: string[], about: Started) => Written;

type Options = Omit<Parameters<typeof startGlint>[0], "plugin" | "manifest" | "programs">;

export function start(git: Git, options: Options = {}): Promise<Glint> {
    const programs = { git: (args: string[], about: Started) => git(withoutSettings(args), about) };
    return startGlint({ plugin, manifest, files: { [`${ROOT}\\`]: null }, programs, ...options });
}

function withoutSettings(args: string[]): string[] {
    let at = 0;
    while (args[at].startsWith("-") && args[at] !== "--version") at += args[at] === "-c" ? 2 : 1;
    return args.slice(at);
}

/** A Git that answers each of its commands with what stands here for it. */
export function answering(answers: Record<string, Written | Git>): Git {
    return (args, about) => {
        const [command] = args;
        if (!Object.hasOwn(answers, command)) throw new Error(`The test has no answer to “git ${args.join(" ")}”`);
        const answer = answers[command];
        return typeof answer === "function" ? answer(args, about) : answer;
    };
}

/** Words as Git writes them with "-z": a NUL ends each. */
export function ended(...words: string[]): string {
    return words.map((word) => `${word}\0`).join("");
}

/** What Git says of where a folder is: the first folder of the repository, or one in it. */
export const inRepository: Git = (args, { folder = ROOT }) => {
    if (args.includes("--verify")) return "3f2a1c8d9e0b4a5c6d7e8f901a2b3c4d5e6f7a8b\n";
    const prefix = folder.slice(ROOT.length + 1).replaceAll("\\", "/");
    const where = prefix && `${prefix}/`;
    return args.includes("--is-inside-work-tree") ? `true\n${where}\n` : `${where}\n`;
};
