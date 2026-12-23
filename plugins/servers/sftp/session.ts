// A conversation in SFTP: any number of requests can wait for their answers, which come in any order.

import { stoppable } from "../parallel.ts";
import { Gone, SaidNo, forbidden, goneBy, missing } from "../reasons.ts";
import { say } from "../words.ts";
import { KIND, packet, packetsIn, readerOf, type Reader } from "./packets.ts";

/** What carries the packets: a program that reads and writes, or whatever stands in for it. */
export interface Carrier {
    heard: AsyncIterable<Uint8Array>;
    says(bytes: Uint8Array): void;
    end(): void;
}

export interface Session {
    /** What the server can do beside version 3. */
    readonly extensions: ReadonlySet<string>;
    /**
     * Asks for something, and gives what is in the answer. A {@link Failure} is thrown. Once a `signal` says that the person
     * has stopped it, nobody waits for the answer any more.
     */
    ask(signal: AbortSignal | null, kind: number, ...parts: (number | Uint8Array)[]): Promise<Reader>;
    /** Whether the server is still there. */
    isOpen(): boolean;
    close(): void;
}

/** The code that says there is no more in a file or a folder. */
export const END = 1;

/** Why something wasn't done, by the other codes. */
const REASONS: Record<number, () => string> = {
    2: missing,
    3: forbidden,
    8: () => say("This server can't do that"),
};

// OpenSSH says "Failure" for a full disk, a name that is taken and all else.
const inItsWords = (words: string) =>
    words === "" || words === "Failure"
        ? say("The server didn't do it, and doesn't say why")
        : say("The server didn't do it: {words}", { words });

export class Failure extends SaidNo {
    readonly code: number;

    constructor(code: number, words: string) {
        super(REASONS[code]?.() ?? inItsWords(words));
        this.code = code;
    }
}

/** Begins a conversation, once the server has said that it speaks SFTP. */
export async function sessionWith(carrier: Carrier): Promise<Session> {
    const waiting = new Map<number, PromiseWithResolvers<Reader>>();
    let last = 0;
    /** Why nothing can be asked any more. */
    let lost: unknown;

    const packets = packetsIn(carrier.heard);
    carrier.says(packet(KIND.init, 3));
    const { value: first } = await packets.next();
    if (first?.[0] !== KIND.version) throw new Error(say("The server doesn't speak SFTP"));

    async function hear() {
        try {
            for await (const answer of packets) take(answer);
            lost ??= hungUp();
        } catch (error) {
            lost = goneBy(error);
        }
        for (const { reject } of waiting.values()) reject(lost);
        waiting.clear();
    }

    function take(answer: Uint8Array) {
        const has = readerOf(answer.subarray(1));
        const id = has.number();
        const code = answer[0] === KIND.status ? has.number() : 0;
        // Old servers give no words with it.
        const words = code !== 0 && has.has() ? new TextDecoder().decode(has.bytes()) : "";
        if (code === 0) waiting.get(id)?.resolve(has);
        else waiting.get(id)?.reject(new Failure(code, words));
        waiting.delete(id);
    }

    void hear();
    return {
        extensions: extensionsIn(readerOf(first.subarray(1))),
        async ask(signal, kind, ...parts) {
            if (lost) throw lost;
            signal?.throwIfAborted();
            last = (last + 1) >>> 0;
            const answer = Promise.withResolvers<Reader>();
            waiting.set(last, answer);
            carrier.says(packet(kind, last, ...parts));
            return signal ? stoppable(answer.promise, signal) : answer.promise;
        },
        isOpen: () => lost === undefined,
        close() {
            lost ??= hungUp();
            carrier.end();
        },
    };
}

const hungUp = () => new Gone(say("The server has hung up"));

/** The names of the extensions. Each has a value behind it, mostly its version. */
function extensionsIn(has: Reader): Set<string> {
    const names = new Set<string>();
    has.number();
    while (has.has()) {
        names.add(new TextDecoder().decode(has.bytes()));
        has.bytes();
    }
    return names;
}
