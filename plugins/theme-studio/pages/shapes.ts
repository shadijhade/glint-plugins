// The tab "Shapes and text": corners, lines and shadows, the fonts, and the glass.

import { format } from "glint";
import { say } from "../words.ts";
import { titleCorner } from "./background/near-title.ts";
import { windowNear } from "./background/near-window.ts";
import { near } from "./background/views.ts";
import { inWords } from "./background/words.ts";
import { behindGlass, GLASS } from "./glass.ts";
import type { Side, Studio } from "./studio.ts";
import { type Kind, shelved } from "./ways.ts";

const SHAPES: Kind = {
    id: "shape-ways",
    of: [
        "corners",
        "cornerRows",
        "cornerTabs",
        "cornerControls",
        "cornerPanels",
        "cornerSheet",
        "cornerBar",
        "lines",
        "depth",
        "sheet",
        "buttons",
    ],
    ways: {
        "Soft card": { corners: "round", sheet: "card", depth: ["soft", "deep"] },
        Islands: { corners: ["soft", "round"], lines: ["soft", "clear"], sheet: "islands" },
        Comic: { corners: ["slight", "soft"], lines: "bold", depth: "hard", sheet: "card" },
        "Technical drawing": { corners: "square", lines: "clear", depth: "none" },
        Pebbles: { corners: "full", lines: "none", sheet: "islands", depth: ["none", "deep"], buttons: "dots" },
        Newspaper: { corners: "square", lines: "bold", depth: "none", sheet: "open" },

        "Paper on a desk": { corners: ["square", "slight"], lines: "none", depth: "deep", sheet: "card" },
        Balloons: { corners: "full", lines: "bold", depth: "none", sheet: "islands", buttons: "dots" },
        Open: { corners: ["soft", "full"], lines: "none", depth: "none", sheet: "open" },
        "Glass plates": { corners: "round", lines: "clear", depth: "deep", sheet: "islands", buttons: "dots" },
        Tickets: { corners: "square", cornerBar: "full", cornerControls: "full", lines: "clear", sheet: "card" },
        "Old computer": { corners: "square", lines: "bold", depth: "hard", sheet: "islands" },

        "Toy blocks": { corners: "round", lines: "bold", depth: "hard", sheet: "islands", buttons: "dots" },
        "Fine frame": { corners: "slight", lines: "clear", depth: "none", sheet: "card" },
        "Round buttons": {
            corners: "slight",
            cornerBar: "full",
            cornerControls: "full",
            cornerRows: "full",
            lines: "clear",
        },
        "All flat": { corners: ["square", "slight"], lines: "none", depth: "none" },
        Floating: { corners: "full", lines: "soft", depth: "deep", sheet: "islands" },
        "Cut stone": { corners: "square", lines: "clear", depth: "deep", sheet: "islands" },
    },
    picture: near(windowNear, titleCorner),
};

/** Fonts that go together. All of them have come with Windows since version 1809 of Windows 10. */
const TEXTS: Kind = {
    id: "text-ways",
    of: ["font", "headFont", "codeFont", "textWeight"],
    ways: {
        Newspaper: { headFont: "Times New Roman", font: "Georgia", codeFont: "Courier New" },
        "Road signs": { headFont: "Bahnschrift", font: "Bahnschrift", codeFont: "Consolas" },
        Typewriter: { headFont: "Courier New", font: "Courier New", codeFont: "Courier New", textWeight: "bold" },
        Headlines: { headFont: "Impact", font: "Calibri", codeFont: "Consolas", textWeight: "bold" },
        "By hand": { headFont: "Segoe Script", font: "Segoe Print", codeFont: "Consolas" },
        Comic: { headFont: "Comic Sans MS", font: "Comic Sans MS", codeFont: "Lucida Console" },

        Invitation: { headFont: "Gabriola", font: "Constantia", codeFont: "Consolas" },
        Terminal: { headFont: "Lucida Console", font: "Consolas", codeFont: "Lucida Console" },
        "Old book": { headFont: "Palatino Linotype", font: "Palatino Linotype", codeFont: "Courier New" },
        "Felt pen": { headFont: "Ink Free", font: "Segoe UI", codeFont: "Consolas", textWeight: "semibold" },
        "Bold and plain": { headFont: "Arial", font: "Arial", codeFont: "Consolas", textWeight: "bold" },
        "Soft letters": { headFont: "Candara", font: "Candara", codeFont: "Consolas" },

        Letterhead: { headFont: "Cambria", font: "Calibri", codeFont: "Consolas" },
        "Old web page": { headFont: "Trebuchet MS", font: "Verdana", codeFont: "Courier New" },
        Blackboard: { headFont: "MV Boli", font: "Segoe Print", codeFont: "Lucida Console" },
        "Old windows": { headFont: "Tahoma", font: "Tahoma", codeFont: "Lucida Console" },
        Magazine: { headFont: "Georgia", font: "Corbel", codeFont: "Consolas" },
        Gallery: { headFont: "Franklin Gothic Medium", font: "Sylfaen", codeFont: "Consolas" },
    },
    picture: inWords,
    detail: ({ headFont = "", font = "" }) => format.list(new Set([headFont, font])),
};

export const shapes = (studio: Studio): Side =>
    shelved(studio, [
        { kind: SHAPES, label: () => say("Shapes"), sections: ["corners", "surfaces"] },
        { kind: TEXTS, label: () => say("Text"), sections: ["fonts"] },
        { kind: GLASS, label: () => say("Glass"), below: behindGlass, sections: ["surfaces"] },
    ]);
