// Why a service that speaks S3 didn't do something. It says so in XML, with a code that all services have in common.

import { SaidNo, missing } from "../reasons.ts";
import { reasonBy } from "../web.ts";
import { say } from "../words.ts";
import { readXml, textAt, type Element } from "../xml.ts";

const REASONS: Record<string, () => string> = {
    AccessDenied: () => say("This key isn't allowed to do that"),
    NoSuchBucket: () => say("There is no bucket with this name"),
    NoSuchKey: missing,
    InvalidAccessKeyId: () => say("The service doesn't know this key ID"),
    SignatureDoesNotMatch: () => say("The secret key is wrong"),
    RequestTimeTooSkewed: () =>
        say("The clock of this PC is wrong. Set it right, as the service compares it with its own"),
    InvalidObjectState: () => say("It is in an archive. Have the service bring it back first"),
};

/** The codes of a signature for the wrong region. */
const WRONG_REGION = ["AuthorizationHeaderMalformed", "InvalidRegion"];

export class Refusal extends SaidNo {
    readonly status: number;
    readonly code: string;
    /** The region that the service wants a signature for, when it was one for another. */
    readonly region?: string;

    /** The `answer` came for `url`, and this is what it `said`, unless a gateway answered that speaks no S3. */
    constructor(answer: Response, url: string, said: Element | undefined) {
        const code = textAt(said, "Code");
        const words = textAt(said, "Message");
        const inItsWords = words && say("The service didn't do it: {words}", { words });
        super(REASONS[code]?.() ?? (inItsWords || reasonBy(answer, url)));
        this.status = answer.status;
        this.code = code;
        if (WRONG_REGION.includes(code)) this.region = textAt(said, "Region") || /expecting '([^']+)'/.exec(words)?.[1];
    }
}

/** Why the service didn't do what it was asked for at `url`. */
export async function refusalIn(answer: Response, url: string): Promise<SaidNo> {
    const region = answer.headers.get("x-amz-bucket-region");
    if (answer.status < 400 && region) {
        return new SaidNo(say("This bucket is in the region {region}. Use the address of that one", { region }));
    }
    return new Refusal(answer, url, xmlIn(await answer.text()));
}

/** Throws what is wrong when an answer says that only after it has begun with a 200, or says nothing after that. */
export async function throwIfRefused(answer: Response): Promise<void> {
    const said = xmlIn(await answer.text());
    if (!said || said.name === "Error") throw new Refusal(answer, answer.url, said);
}

/** What a service says, unless it says nothing or isn't one that speaks S3. */
export function xmlIn(answer: string): Element | undefined {
    try {
        return readXml(answer);
    } catch {
        return undefined;
    }
}
