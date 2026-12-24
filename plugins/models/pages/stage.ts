// Where a model stands on a page: the person turns it, moves it aside and sees it larger.

import { pictureOf, ui, type Content, type Picture, type Pixels, type Pointed, type Seen } from "glint";
import type { View } from "../draw/camera.ts";
import type { Drawing, Wish } from "../draw/drawing.ts";
import { say } from "../words.ts";

/** What is to be seen: a drawing, and all that can be wished of it but from where one looks. */
export interface Scene extends Omit<Wish, "view"> {
    readonly drawing: Drawing;
    /** What is done with each picture before it is shown, such as a ground behind it. */
    readonly finish?: (picture: Picture) => Picture;
}

/** How large a picture on a page is. A pane is up to 450 wide, and its display can have twice as many pixels. */
export const SHOWN = { width: 800, height: 600 };

const whole = (turn: number, tilt: number): View => ({ turn, tilt, zoom: 1, across: 0, up: 0 });

/** From where one looks at first: a corner, and a little from above. */
export const CORNER = whole(-35, 28);

/** How far it can be seen from, and from how near. */
const [LEAST_ZOOM, MOST_ZOOM] = [0.5, 40];

/** From this on, there is something to move to. */
const LARGE = 1.3;

/** How many radiuses of the model fit into the shorter side of the picture when all of it is seen. */
const WIDE = 2.04;

export class Stage {
    #view = CORNER;
    /** Whether dragging moves the model, and doesn't turn it. */
    #isMoved = false;
    /**
     * The last picture of each drawing that stood still, as a page is drawn again whenever something on it changes. It
     * goes together with the drawing, which can be large.
     */
    readonly #last = new WeakMap<Drawing, { scene: Scene; view: View; picture: Pixels }>();

    /** The picture of a `scene`, called `name`, and what one looks at it with. */
    show(scene: Scene, name: string): Content {
        const look = (label: string, view: View) => ui.button(label, () => void (this.#view = view));
        const { width, height } = scene;
        const shorter = Math.min(width, height);
        const [wide, high] = [width / shorter, height / shorter];
        // One that fills the picture has no way to go.
        const goes = !scene.isFitted && {
            pan: (across: number, down: number) => this.#move(across * wide, down * high),
            zoom: (times: number, { across, down }: Pointed) =>
                this.#zoom(times, (across - 0.5) * wide, (down - 0.5) * high),
        };
        return [
            ui.picture(({ isMoving }) => this.#drawn(scene, isMoving), name, {
                id: "model",
                drag: (across, down) => this.#drag(across * wide, down * high),
                ...goes,
            }),
            look(say("Front"), whole(0, 0)),
            look(say("Side"), whole(-90, 0)),
            look(say("Above"), whole(0, 90)),
            look(say("Corner"), CORNER),
            this.#view.zoom >= LARGE && this.#dragField(),
        ];
    }

    /** The field for what dragging does. */
    #dragField(): Content {
        const ways = [
            { value: "turns", label: say("Turns it") },
            { value: "moves", label: say("Moves it") },
        ];
        const change = (way: string) => void (this.#isMoved = way === "moves");
        return ui.choice(say("Dragging"), this.#isMoved ? "moves" : "turns", ways, { change });
    }

    /** The picture of a scene as it stands on the page, but as large as this scene says. */
    pictureOf(scene: Scene): Picture {
        const picture = pictureOf(scene.drawing.draw({ ...scene, view: this.#view }));
        return scene.finish ? scene.finish(picture) : picture;
    }

    #drawn(scene: Scene, isMoving: boolean): Seen {
        const wish = { ...scene, view: this.#view };
        const finish = scene.finish ?? ((picture) => picture);
        if (isMoving) return finish(pictureOf(scene.drawing.sketch(wish)).resize(scene.width, scene.height));
        const last = this.#last.get(scene.drawing);
        if (last?.view === this.#view && isSame(last.scene, scene)) return finish(pictureOf(last.picture));
        const picture = scene.drawing.draw(wish);
        this.#last.set(scene.drawing, { scene, view: this.#view, picture });
        return finish(pictureOf(picture));
    }

    /** Drags it to the right and down, by so many times the shorter side of the picture. */
    #drag(across: number, down: number): void {
        const view = this.#view;
        if (this.#isMoved && view.zoom >= LARGE) {
            this.#move(across, down);
            return;
        }
        // The larger it is seen, the less of it goes by.
        const less = Math.max(view.zoom, 1);
        const tilt = Math.min(Math.max(view.tilt + (down * 180) / less, -90), 90);
        this.#view = { ...view, turn: view.turn + (across * 180) / less, tilt };
    }

    /** Moves it to the right and down, by so many times the shorter side of the picture. */
    #move(across: number, down: number): void {
        const view = this.#view;
        const wide = WIDE / view.zoom;
        this.#view = { ...view, across: near(view.across - across * wide), up: near(view.up + down * wide) };
    }

    /**
     * Shows it so many `times` as large. What the person points at stays where it is: that is so many times the shorter
     * side of the picture to the right of its middle and below it.
     */
    #zoom(times: number, right: number, below: number): void {
        const view = this.#view;
        const zoom = Math.min(Math.max(view.zoom * times, LEAST_ZOOM), MOST_ZOOM);
        if (zoom <= 1) {
            this.#view = { ...view, zoom, across: 0, up: 0 };
            return;
        }
        const closer = WIDE / view.zoom - WIDE / zoom;
        this.#view = { ...view, zoom, across: near(view.across + right * closer), up: near(view.up - below * closer) };
    }
}

/** A place in the model, in radiuses from its middle: beyond 1 there is nothing of it to be seen. */
const near = (place: number): number => Math.min(Math.max(place, -1), 1);

/** Whether two scenes with the same drawing look the same. */
function isSame(one: Scene, other: Scene): boolean {
    return (
        one.up === other.up &&
        one.width === other.width &&
        one.height === other.height &&
        one.coat === other.coat &&
        one.marks === other.marks &&
        one.hasEdges === other.hasEdges &&
        one.isFitted === other.isFitted
    );
}
