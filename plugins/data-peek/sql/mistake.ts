// A mistake in a question.

/** What is wrong in a question, and where: `at` counts from its beginning. */
export class Mistake extends Error {
    readonly at: number;

    constructor(at: number, message: string) {
        super(message);
        this.at = at;
    }
}
