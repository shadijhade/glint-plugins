// The programs with an agent in them that the person connects by hand: what each of them has to be told, and where that
// goes.

/** What an agent starts to get to the studio. */
export interface Way {
    readonly command: string;
    readonly args: readonly string[];
}

export interface Program {
    readonly id: string;
    /** What it is called, in each language the same. The one without a name stands for all others. */
    readonly name?: string;
    /** The file that the text goes into. */
    readonly file?: string;
    /** What one chooses there to have that file opened. */
    readonly menu?: string;
    /** What the text is written in. Without it, it is typed in a terminal. */
    readonly language?: "json" | "toml";
    write(way: Way): string;
}

/** What the studio is called there. */
const NAME = "theme-studio";

/** For how many seconds a tool can take, where one has to say that: the person may think about what they choose. */
const PATIENCE = 600;

const servers = (server: object): string => JSON.stringify({ mcpServers: { [NAME]: server } }, null, 2);

/** What most of them have in their settings. */
const usual = ({ command, args }: Way): string => servers({ command, args });

/** What is typed in a terminal: the words by which a program takes something in, and what that is. */
const typed = (takes: string, { command, args }: Way): string => `${takes} "${command}" ${args.join(" ")}`;

export const PROGRAMS: readonly Program[] = [
    {
        id: "claude-desktop",
        name: "Claude Desktop",
        file: "%APPDATA%\\Claude\\claude_desktop_config.json",
        menu: "Settings > Developer > Edit Config",
        language: "json",
        write: usual,
    },
    {
        id: "claude-code",
        name: "Claude Code",
        write: (way) => typed(`claude mcp add --scope user ${NAME}`, way),
    },
    {
        id: "codex",
        name: "Codex",
        file: "%USERPROFILE%\\.codex\\config.toml",
        language: "toml",
        write: ({ command, args }) =>
            [
                `[mcp_servers.${NAME}]`,
                `command = ${JSON.stringify(command)}`,
                `args = ${JSON.stringify(args)}`,
                `tool_timeout_sec = ${PATIENCE}`,
            ].join("\n"),
    },
    {
        id: "cursor",
        name: "Cursor",
        file: "%USERPROFILE%\\.cursor\\mcp.json",
        language: "json",
        write: usual,
    },
    {
        id: "gemini",
        name: "Gemini CLI",
        write: (way) => typed(`gemini mcp add --scope user --timeout ${PATIENCE * 1000} ${NAME}`, way),
    },
    {
        id: "antigravity",
        name: "Antigravity",
        file: "%USERPROFILE%\\.gemini\\config\\mcp_config.json",
        language: "json",
        write: usual,
    },
    {
        id: "opencode",
        name: "opencode",
        // PowerShell can keep a -- to itself that has no quotes.
        write: (way) => typed(`opencode mcp add ${NAME} --global "--"`, way),
    },
    {
        id: "vs-code",
        name: "VS Code",
        file: "%USERPROFILE%\\.copilot\\mcp-config.json",
        language: "json",
        write: ({ command, args }) => servers({ type: "stdio", command, args, tools: ["*"] }),
    },
    { id: "other", language: "json", write: usual },
];
