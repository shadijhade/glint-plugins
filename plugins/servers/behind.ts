// What tidies up after the person has stopped something. Glint ends all that a button's function asks for then, and what
// would tidy up in it, too. So this is done in the name of the page itself, which goes on.

import { queue } from "./parallel.ts";

/** Does something behind the page in a moment, and ends when it is done or has failed. */
export type Behind = (work: () => Promise<unknown>) => Promise<void>;

/** How long that moment is, in milliseconds. A server has to notice first that something was cut off. */
const MOMENT = 500;

/** To be called by the function that shows the page, as all is done in the name of that one. */
export function behindThePage(): Behind {
    const works = queue<() => void>();
    void (async () => {
        for await (const some of works.waits()) for (const work of some) setTimeout(work, MOMENT);
    })();
    return (work) =>
        new Promise((done) => {
            // Nobody is there any more to hear why it has failed.
            const isOver = () => done();
            works.add(() => work().then(isOver, isOver));
        });
}
