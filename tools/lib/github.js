// What the tools ask of GitHub and tell it, in the name of the workflow that they run in.

/** The account in whose name GitHub's workflows push and open pull requests. */
export const ROBOT = { id: 41898282, name: "github-actions[bot]" };

const HIDDEN = /^(\d+)\+[^@\s]+@users\.noreply\.github\.com$/;

/** The address that stands for a GitHub account in commits, without saying what its owner's is. */
export const addressOf = ({ id, login }) => `${id}+${login}@users.noreply.github.com`;

/** The number of the account that such an `address` stands for. */
export const accountOf = (address) => (HIDDEN.test(address) ? Number(HIDDEN.exec(address)[1]) : undefined);

/** A repository at GitHub. */
export class GitHub {
    #token;
    #get;

    /** `name` is "owner/repository", and `get` fetches an address as `fetch` does. */
    constructor(name, token, get = fetch) {
        this.name = name;
        this.#token = token;
        this.#get = get;
    }

    /** What GitHub answers when it is asked for what is at `path` in the repository, or told `body` there. */
    async ask(path, { method = "GET", body } = {}) {
        const answer = await this.#get(`https://api.github.com/repos/${this.name}${path}`, {
            method,
            headers: {
                accept: "application/vnd.github+json",
                authorization: `Bearer ${this.#token}`,
                "x-github-api-version": "2022-11-28",
                ...(body && { "content-type": "application/json" }),
            },
            ...(body && { body: JSON.stringify(body) }),
        });
        if (!answer.ok) {
            const { message } = await answer.json().catch(() => ({}));
            throw new Error(`GitHub answers ${answer.status} to ${method} ${path}: ${message ?? "it doesn't say why"}`);
        }
        return answer.status === 204 ? undefined : answer.json();
    }

    /** The pull request that is open for `branch`, if there is one. */
    async pullOf(branch) {
        const [owner] = this.name.split("/", 1);
        const pulls = await this.ask(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`);
        return pulls[0];
    }

    /**
     * The number of the account that a pull request comes from: whoever opened it, or filled in the form that a
     * workflow has made it of. The commit has that one's name then.
     */
    async senderOf({ number, user }) {
        if (user.id !== ROBOT.id) return user.id;
        const [first] = await this.ask(`/pulls/${number}/commits`);
        return accountOf(first.commit.author.email);
    }
}
