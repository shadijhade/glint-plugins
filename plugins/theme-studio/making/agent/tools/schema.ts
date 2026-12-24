// How the tools say what they take, as JSON schema. Each part has a type: some agents leave out a tool otherwise.

type Schema = Record<string, unknown>;

export const text = (description: string, more: Schema = {}): Schema => ({ type: "string", description, ...more });
export const oneOf = (description: string, of: readonly string[]): Schema => text(description, { enum: of });
export const number = (description: string, minimum: number, maximum: number): Schema => {
    return { type: "integer", description, minimum, maximum };
};
export const flag = (description: string): Schema => ({ type: "boolean", description });
export const list = (description: string, items: Schema, minItems: number, maxItems: number): Schema => {
    return { type: "array", description, items, minItems, maxItems };
};

/** An object with these keys, of which some are always needed. */
export const takes = (properties: Record<string, Schema>, ...required: string[]): Schema => {
    return { type: "object", properties, ...(required.length > 0 && { required }), additionalProperties: false };
};

/** What the person reads of a change. */
export const STEP = text(
    "What the person reads for this in the list of all steps, where they can take it back: two to five words in " +
        'their language about what is seen, such as "Dark water, warm lamps". No names of options.',
    { minLength: 1, maxLength: 60 },
);

/** What there is to see of a window. */
export const VIEWS = ["window", "tiles", "head", "icons"] as const;
