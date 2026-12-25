// What came of a step, in plain words. winget says it with a code, and Scoop with a sentence.

import type { Outcome } from "./program.ts";
import type { Ended } from "./terminal.ts";
import { say } from "./words.ts";

/** What winget's codes mean, those of https://learn.microsoft.com/windows/package-manager/winget/returnCodes. */
const REASONS: Record<number, string> = {
    0x800704c7: "Windows asked for permission, and the answer was no",
    0x8a150002: "This winget is too old. Update “App Installer” in the Microsoft Store",
    0x8a150005: "It was stopped",
    0x8a150008: "It couldn't be downloaded. Look at your connection, then try again",
    0x8a150010: "It has nothing for this PC",
    0x8a150011: "What was downloaded isn't what its publisher announced, so it wasn't opened. Try again in a few days",
    0x8a150014: "winget doesn't know it any more",
    0x8a150016: "winget knows more than one program by this name. Do it in Windows' settings, under “Installed apps”",
    0x8a150019: "It takes an administrator. Do it in a terminal that runs as one",
    0x8a15001b: "This PC allows no programs from the Microsoft Store",
    0x8a15001c: "This PC allows no programs from the Microsoft Store",
    0x8a15001e: "The Microsoft Store couldn't install it",
    0x8a15002b: "Nothing newer fits this PC",
    0x8a15002d: "Windows' check for harmful files refused it",
    0x8a15002e: "The download was cut off. Try again",
    0x8a15002f: "It doesn't say how it is removed. Do it in Windows' settings, under “Installed apps”",
    0x8a15003a: "This PC doesn't allow it. Ask whoever looks after it",
    0x8a150041: "It has terms that you have to agree to first",
    0x8a150045: "winget can't reach its sources. Look at your connection, then try again",
    0x8a15004b: "winget can't reach its sources. Look at your connection, then try again",
    0x8a15004f: "What there is isn't newer than what is here",
    0x8a150050: "Nobody knows which version is here",
    0x8a150052: "Its files couldn't be put in their place",
    0x8a150056: "It can't be installed by an administrator. Start Glint as you are, then try again",
    0x8a150057: "Its files couldn't be removed. Close what uses them, then try again",
    0x8a150060: "Windows' check for harmful files refused it",
    0x8a150061: "It is installed already",
    0x8a150068: "winget was told to keep this version. In a terminal, “winget pin remove” ends that",
    0x8a15006d: "The Microsoft Store is busy. Try again later",
    0x8a150086: "The download was empty. Try again later",
    0x8a15008e: "The new version installs in another way. Remove the old one first, then install the new one",
    0x8a150101: "It is running. Close it, then try again",
    0x8a150102: "Another installation is under way. Try again when that is done",
    0x8a150103: "One of its files is in use. Close what uses it, then try again",
    0x8a150104: "It needs another program that isn't here",
    0x8a150105: "The disk is full",
    0x8a150106: "There isn't enough memory. Close a few programs, then try again",
    0x8a150107: "Its installer needs the internet. Look at your connection, then try again",
    0x8a150109: "Restart Windows to finish it",
    0x8a15010a: "Restart Windows first, then try again",
    0x8a15010b: "Windows restarts to finish it",
    0x8a15010c: "It was cancelled",
    0x8a15010d: "Another version of it is here already",
    0x8a15010e: "A newer version of it is here already",
    0x8a15010f: "This PC doesn't allow it. Ask whoever looks after it",
    0x8a150110: "Something that it needs couldn't be installed",
    0x8a150111: "Another program uses it. Close that, then try again",
    0x8a150113: "It doesn't run on this Windows",
    0x8a150114: "It can't be updated. Remove it first, then install it anew",
};

const TERMS = 0x8a150041;

/** With these, all is done but for a restart. */
const DONE = new Set([0, 0x8a150109, 0x8a15010b]);

/** What the code of an installer itself means, which stands at the end of a line of winget's: Windows' own numbers. */
const INSTALLERS: Record<number, string> = {
    5: "It takes an administrator. Do it in a terminal that runs as one",
    112: "The disk is full",
    740: "It takes an administrator. Do it in a terminal that runs as one",
    1223: "Windows asked for permission, and the answer was no",
    1602: "It was cancelled",
    1618: "Another installation is under way. Try again when that is done",
    1625: "This PC doesn't allow it. Ask whoever looks after it",
    1638: "Another version of it is here already",
};

export function outcomeOfWinget({ lines, code }: Ended): Outcome {
    const reason = REASONS[code];
    if (reason || DONE.has(code)) {
        return { isDone: DONE.has(code), text: reason ? say(reason) : "", hasTerms: code === TERMS };
    }
    const own = lines.map((line) => /[:：]\s*(\d+)$/.exec(line)).findLast((found) => found !== null)?.[1];
    if (own === undefined) return { isDone: false, text: lastOf(lines) };
    const known = INSTALLERS[Number(own)];
    return {
        isDone: false,
        text: known ? say(known) : say("Its own installer failed, with the code {code}", { code: own }),
    };
}

/** What Scoop writes when something fails, and what that means. */
const FAILURES: readonly [sign: RegExp, reason: string][] = [
    [/still running/, "It is running. Close it, then try again"],
    [/may be in use|Folder in use|Access denied/, "One of its files is in use. Close what uses it, then try again"],
    [
        /admin rights/,
        "It was installed for all users, so it takes an administrator. Do it in a terminal that runs as one",
    ],
    [
        /hash check failed/i,
        "What was downloaded isn't what its publisher announced, so it wasn't opened. Try again in a few days",
    ],
    [/Download failed|Failed to clone/i, "It couldn't be downloaded. Look at your connection, then try again"],
    [/No manifest available|Couldn't find manifest/, "Scoop doesn't know it any more"],
    [/doesn't support current architecture/, "It has nothing for this PC"],
    [/scoop install git/, "Scoop needs Git for that. Install Git with it first"],
    [/isn't installed/, "It isn't installed any more"],
];

/**
 * What Scoop writes once it is done with something. It ends with the code 0 after most failures, too, and has such a
 * line for each program that comes along with another.
 */
const SUCCESS = /was installed successfully|was uninstalled|is already installed|was (?:added|updated) successfully/;

/** What came of what Scoop did with the program or the bucket that is called `name`. */
export function outcomeOfScoop({ lines, code }: Ended, name: string): Outcome {
    const isDone = code === 0 && lines.some((line) => SUCCESS.test(line) && line.split(/[\s']+/).includes(name));
    // The notes of a program follow, and they can speak of anything: “This application requires admin rights”.
    if (isDone) return { isDone, text: "" };
    const failed = lines.flatMap((line) => FAILURES.find(([sign]) => sign.test(line))?.[1] ?? [])[0];
    return { isDone, text: failed ? say(failed) : (errorIn(lines) ?? lastOf(lines)) };
}

/** What Scoop calls an error first, if it does. */
export const errorIn = (lines: string[]) => lines.find((line) => line.startsWith("ERROR "))?.slice("ERROR ".length);

/** What a program wrote last, which says why it ended when nothing else does. */
export const lastOf = (lines: string[]) =>
    lines.findLast((line) => line.trim() !== "")?.trim() ?? say("It didn't say why");
