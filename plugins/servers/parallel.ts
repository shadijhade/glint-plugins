// Several things at once, as each of them mostly waits for a server.

/** Does `work` with each of `all`, so many `atOnce`. Once one fails, no other is begun, and those under way end first. */
export async function inParallel<One>(
    all: Iterable<One> | AsyncIterable<One>,
    atOnce: number,
    work: (one: One) => Promise<unknown>,
): Promise<void> {
    // The workers share it, and it ends for all of them when one of them fails.
    const left = (async function* () {
        yield* all;
    })();
    const worker = async () => {
        for await (const one of left) await work(one);
    };
    const ended = await Promise.allSettled(Array.from({ length: atOnce }, worker));
    for (const end of ended) if (end.status === "rejected") throw end.reason;
}

/** Does `make` for the first who asks, and gives the others what came of it. When it has failed, the next one tries anew. */
export function once<Given extends unknown[], Made>(
    make: (...given: Given) => Promise<Made>,
): (...given: Given) => Promise<Made> {
    let made: Promise<Made> | undefined;
    return (...given) =>
        (made ??= make(...given).catch((error) => {
            made = undefined;
            throw error;
        }));
}

/** What a `promise` gives, or a failure as soon as `signal` says that the person has stopped it. */
export async function stoppable<Of>(promise: Promise<Of>, signal: AbortSignal): Promise<Of> {
    const stopped = Promise.withResolvers<never>();
    const stop = () => stopped.reject(signal.reason);
    signal.addEventListener("abort", stop);
    if (signal.aborted) stop();
    try {
        return await Promise.race([promise, stopped.promise]);
    } finally {
        signal.removeEventListener("abort", stop);
    }
}

/** What some add, for one who waits for it. */
export interface Queue<One> {
    add(one: One): void;
    /** Nobody adds any more. */
    end(): void;
    /** All that was added since the last time, as soon as there is something. */
    waits(): AsyncIterable<One[]>;
}

export function queue<One>(): Queue<One> {
    let added: One[] = [];
    let isOver = false;
    let more = Promise.withResolvers<void>();
    return {
        add(one) {
            added.push(one);
            more.resolve();
        },
        end() {
            isOver = true;
            more.resolve();
        },
        async *waits() {
            while (!isOver || added.length) {
                await more.promise;
                more = Promise.withResolvers();
                const now = added;
                added = [];
                if (now.length) yield now;
            }
        },
    };
}
