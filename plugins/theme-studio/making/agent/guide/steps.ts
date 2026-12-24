// How the guide tells of the calls that make a theme: what was thought before each one, and the call itself.

/** One call of an example. */
export interface Step {
    /** Why it was made, and what there is to learn from it. */
    readonly says: string;
    readonly tool: string;
    readonly input: Readonly<Record<string, unknown>>;
}

/** A drawing that is written on many lines, on one: an agent reads it as the text of a call. */
export const svg = (parts: TemplateStringsArray, ...values: readonly string[]): string =>
    String.raw({ raw: parts }, ...values)
        .replace(/>\s*\n\s*/g, ">")
        .replace(/\s*\n\s*/g, " ");

/** All steps of an example, one after another. */
export const written = (steps: readonly Step[]): string =>
    steps
        .map(
            ({ says, tool, input }, at) =>
                `## ${at + 1}. ${tool}\n${says}\n\`\`\`json\n${JSON.stringify(input)}\n\`\`\``,
        )
        .join("\n\n");
