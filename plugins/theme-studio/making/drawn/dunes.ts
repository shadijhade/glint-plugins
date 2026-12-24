// A desert under a low sun: dunes with a bright side and a dark one, and the ripples that the wind draws between them.

import { dice } from "../chance.ts";
import { behindName, HEAD, type How, type Maker, SCENE, slider } from "./maker.ts";
import { type Field, field } from "./noise.ts";
import { blend, drawing, graded, path, pen, type Point, tag } from "./svg.ts";

export const dunes: Maker = {
    id: "dunes",
    label: "Dunes",
    detail: "Sand with lines drawn by the wind",
    uses: ["scene", "head"],
    sliders: [
        slider("dunes", "Dunes", 2, 8, 5),
        slider("swing", "Height of the dunes", 0, 100, 50),
        slider("ripples", "Ripples", 0, 14, 7),
        slider("sun", "Sun", 0, 100, 50),
    ],
    draw: (how) => (how.use === "head" ? head(how) : scene(how)),
};

function scene({ seed, values }: How): string {
    const { wide, high } = SCENE;
    const crests = crestsOf(seed, values.dunes, {
        from: 0,
        wide,
        step: 80,
        long: 620,
        tall: 40 + values.swing * 2.4,
        farthest: 480,
        nearest: 930,
    });
    const place: Point = [dice(`${seed} sun`).between(1020, 1300), 420 - values.swing * 0.6];
    const { defs, shapes } = sand(crests, high, values.ripples, 1.5);
    const sun = values.sun > 0 ? sunAt(place, 40 + values.sun * 1.7) : NO_SUN;
    return drawing(wide, high, tag("defs", {}, sun.defs + defs), sun.shape, shapes);
}

function head({ seed, values }: How): string {
    const { from, wide, high } = HEAD;
    const crests = crestsOf(seed, Math.round(1 + values.dunes / 2), {
        from,
        wide,
        step: 40,
        long: 330,
        tall: 12 + values.swing * 0.5,
        farthest: 58,
        nearest: 96,
    });
    const { defs, shapes } = sand(crests, high, Math.ceil(values.ripples / 2), 1);
    const place: Point = [dice(`${seed} sun`).between(1720, 1860), 44];
    const sun = values.sun > 0 ? sunAt(place, 10 + values.sun * 0.5) : NO_SUN;
    return behindName(sun.defs + defs, sun.shape, shapes);
}

/** A sun that goes from one color to another, as it does when it is low. */
const sunAt = ([x, y]: Point, size: number) => ({
    defs: graded("sun", blend("@accent", "@second"), [x, y - size], [x, y + size]),
    shape: tag("circle", { cx: x, cy: y, r: size, fill: "url(#sun)" }),
});

const NO_SUN = { defs: "", shape: "" };

/** Where the dunes are, and what they are like. */
interface Lie {
    /** Where they begin, and where they end. */
    from: number;
    wide: number;
    /** How far it is from one place of a crest to the next. */
    step: number;
    /** How long and how high a dune is. */
    long: number;
    tall: number;
    /** How far down the farthest one is, and the nearest. */
    farthest: number;
    nearest: number;
}

/** The crest of each dune, from the farthest to the nearest. */
function crestsOf(seed: number, many: number, lie: Lie): Point[][] {
    const { from, wide, step, long, tall, farthest, nearest } = lie;
    const land: Field = field(dice(`${seed} dunes`));
    return Array.from({ length: many }, (_, nth) => {
        const near = many === 1 ? 1 : nth / (many - 1);
        const [y, size] = [farthest + (nearest - farthest) * near ** 0.9, 0.8 + near * 0.7];
        const count = Math.ceil((wide - from) / step) + 2;
        return Array.from({ length: count }, (_, at): Point => {
            const x = from + (at - 0.5) * step;
            // The crests are not where those before them are, and the wind comes from the left.
            const lean = land(x / long / size + nth * 3.7, nth * 5.1);
            return [x, y - tall * (1 - near * 0.45) * (lean * 1.1 + (x / wide - 0.5) * 0.5)];
        });
    });
}

/** The dunes, each with so many ripples between its crest and the next one. `thin` is how broad those are. */
function sand(crests: readonly (readonly Point[])[], high: number, ripples: number, thin: number) {
    const defs: string[] = [];
    const shapes = crests.map((crest, nth) => {
        const near = crests.length === 1 ? 1 : nth / (crests.length - 1);
        const below = crests[nth + 1] ?? crest.map(([x, y]): Point => [x, Math.max(y + 40, high + 60)]);
        const top = Math.min(...crest.map(([, y]) => y));
        const colors = blend(`@folder-${Math.round(26 + near * 32)}`, `@accent-${Math.round(12 + near * 22)}`);
        defs.push(graded(`d${nth}`, colors, [0, top], [0, top + (high - top) * 0.9]));
        const last = crest[crest.length - 1];
        const body = pen().soft(crest).line(last[0], high).line(crest[0][0], high).close();
        const lines = pen();
        for (let ripple = 1; ripple <= ripples; ripple += 1) {
            const far = (ripple / (ripples + 1)) ** 1.35;
            lines.soft(crest.map(([x, y], at): Point => [x, y + (below[at][1] - y) * far]));
        }
        return (
            path(body, { fill: `url(#d${nth})` }) +
            path(lines, { fill: "none", stroke: "@folder", "stroke-opacity": 0.32, "stroke-width": thin })
        );
    });
    return { defs: defs.join(""), shapes: shapes.join("") };
}
