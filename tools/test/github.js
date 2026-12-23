// A GitHub that is made up, for tests: one repository with its issues and pull requests, and the files that people have
// put into its forms.

import { GitHub, ROBOT } from "../lib/github.js";

const ROOT = "https://api.github.com/repos/ada/plugins";
const FILES = "https://github.com/user-attachments/files/";

export class Played {
    /** The issues and the pull requests by their numbers, which they share. */
    issues = new Map();
    pulls = new Map();
    comments = new Map();
    files = new Map();
    /** The commits of a pull request, by the name of its branch. */
    commits = new Map();
    /** Whether workflows may open pull requests, which is a switch in a repository's settings. */
    letsRobots = true;
    #next = 1;

    /** This GitHub, as the tools ask it. */
    asked = new GitHub("ada/plugins", "token", (address, options) => this.fetch(address, options));

    fetch = async (address, { method = "GET", body } = {}) => {
        if (address.startsWith(FILES)) {
            const file = this.files.get(address);
            return file ? new Response(file) : new Response("", { status: 404 });
        }
        if (!address.startsWith(ROOT)) throw new Error(`Nobody asks for ${address}`);
        const { pathname, searchParams } = new URL(address);
        const path = pathname.slice(new URL(ROOT).pathname.length);
        const [status, answer] = this.#answers(`${method} ${path}`, body && JSON.parse(body), searchParams);
        return status === 204 ? new Response(null, { status }) : Response.json(answer, { status });
    };

    #answers(asked, body, query) {
        const [, of, number] = /\/(\w+)(?:\/(?:comments\/)?(\d+))?/.exec(asked);
        const known = of === "pulls" ? this.pulls : this.issues;
        if (/^GET \/pulls$/.test(asked)) {
            const branch = query.get("head").split(":")[1];
            return [200, [...this.pulls.values()].filter((pull) => pull.state === "open" && pull.head.ref === branch)];
        }
        if (/^GET \/pulls\/\d+\/commits$/.test(asked)) {
            return [200, this.commits.get(this.pulls.get(Number(number)).head.ref)];
        }
        if (/^GET \/issues$/.test(asked)) {
            const isAsked = ({ state, user }) => state === query.get("state") && user.login === query.get("creator");
            return [200, [...this.issues.values()].filter(isAsked)];
        }
        if (/^POST \/pulls$/.test(asked)) {
            if (!this.letsRobots) return [403, { message: "GitHub Actions is not permitted to create pull requests" }];
            return [201, this.opens(body)];
        }
        if (/^(GET|POST) \/issues\/\d+\/comments$/.test(asked)) {
            if (asked.startsWith("GET")) return [200, this.said(Number(number))];
            return [201, this.says(Number(number), body.body)];
        }
        if (/^DELETE \/issues\/comments\/\d+$/.test(asked)) {
            this.comments.delete(Number(number));
            return [204];
        }
        if (/^PATCH \/(issues|pulls)\/\d+$/.test(asked)) return [200, Object.assign(known.get(Number(number)), body)];
        throw new Error(`Nobody asks for ${asked}`);
    }

    /** Somebody fills in the form with `file`. Gives the issue. */
    sends(user, file, title = "A plugin") {
        const number = this.#next++;
        const address = `${FILES}${number}/plugin.zip`;
        if (file) this.files.set(address, file);
        const box = file ? `[plugin.zip](${address})` : "_No response_";
        const body = `### The file\r\n\r\n${box}\r\n\r\n### Anything to say about it?\r\n\r\n_No response_`;
        this.issues.set(number, { number, title, body, user, state: "open" });
        return this.issues.get(number);
    }

    opens({ title, body, head, base }) {
        const number = this.#next++;
        const user = { id: ROBOT.id, login: ROBOT.name, type: "Bot" };
        this.pulls.set(number, { number, title, body, user, state: "open", head: { ref: head }, base: { ref: base } });
        return this.pulls.get(number);
    }

    says(number, body, user = { id: ROBOT.id }) {
        const id = this.#next++;
        this.comments.set(id, { id, number, body, user });
        return this.comments.get(id);
    }

    said = (number) => [...this.comments.values()].filter((comment) => comment.number === number);
}
