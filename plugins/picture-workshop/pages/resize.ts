// "Resize and convert…": on one side how a picture looks with the settings, and on the other the settings.

import { format, ui, type Call, type Content, type Item, type View } from "glint";
import { make, seen, type Made } from "../making/make.ts";
import type { Recipe, Size } from "../making/recipe.ts";
import { say } from "../words.ts";
import { closeWhenAllAreMade, leftOf, makeEach, nothingYet, reasonOf, shownOutcome, type Outcome } from "./batch.ts";
import { keepRecipes, readRecipes, type Recipes } from "./kept.ts";
import { faultIn, named, namesField } from "./names.ts";
import { firstOnly, formatFields, lookFields, pictureField, shapeFields, sizeFields } from "./settings.ts";

interface State {
    items: Item[];
    recipe: Recipe;
    recipes: Recipes;
    /** The name of the kept settings that are in use, as long as nothing in them is changed. */
    inUse: string;
    /** The name for the settings that the person is about to keep. */
    newName?: string;
    /** The picture that is looked at, and what the recipe makes of it, or why nothing comes of it. */
    looked: Item;
    look: { made?: Made; trouble?: string };
    outcome: Outcome;
}

export async function resize(call: Call): Promise<View> {
    const { items } = call;
    const recipes = await readRecipes();
    const state: State = {
        items,
        recipe: recipes.last,
        recipes,
        inUse: "",
        looked: items[0],
        look: {},
        outcome: nothingYet(),
    };
    const page = () => view(state, call);
    call.show(page);
    await look(state);
    return page;
}

/** Has another recipe from now on, by which nothing is made yet. */
function follow(state: State, recipe: Recipe, inUse = ""): void {
    state.recipe = recipe;
    state.inUse = inUse;
    state.outcome = nothingYet();
}

/** Follows the recipe for the picture that is looked at. */
async function look(state: State): Promise<void> {
    // When the person changes something before this is there, another one takes its place, and nobody sees it any more.
    const coming: State["look"] = {};
    state.look = coming;
    try {
        coming.made = await make(state.looked, state.recipe);
    } catch (error) {
        coming.trouble = reasonOf(error);
    }
}

function view(state: State, call: Call) {
    const { items, recipe, outcome } = state;
    const set = (change: Partial<Recipe>) => {
        follow(state, { ...state.recipe, ...change });
        return look(state);
    };
    const rename = (names: string) => follow(state, { ...state.recipe, names }, state.inUse);
    const types = items.map(({ type }) => type);
    return ui.page(
        say("Resize and convert {n} pictures", { n: items.length }),
        shownOutcome(outcome),
        ui.columns(
            [lookedAt(state), formatFields(recipe, types, set), namesField(recipe.names, rename)],
            [keptField(state), sizeFields(recipe, set), shapeFields(recipe, set), lookFields(recipe, set)],
        ),
        state.newName === undefined ? mainButtons(state, call) : keepingFields(state, state.newName),
    );
}

/** The picture that is looked at, before and after. */
function lookedAt(state: State): Content {
    const { items, looked } = state;
    const { made, trouble } = state.look;
    const choose = (item: Item) => {
        state.looked = item;
        return look(state);
    };
    return [
        pictureField(items, looked, choose),
        trouble !== undefined && ui.note(trouble, "bad"),
        !made && !trouble && ui.progress(looked.name),
        made && [
            firstOnly(looked, made.was.pages),
            ui.compare(made.before, seen(made), looked.name),
            factsOf(state, made),
        ],
    ];
}

function factsOf({ items, looked, recipe }: State, { was, size, format: { type }, bytes }: Made): Content {
    const about = { name: looked.stem, number: items.indexOf(looked) + 1, of: items.length, ...size };
    return ui.facts([
        [say("Before"), pixelsAndBytes(was, looked.size)],
        [say("After"), pixelsAndBytes(size, bytes.length)],
        [say("New file"), `${named(recipe.names, about)}.${type}`],
    ]);
}

function pixelsAndBytes({ width, height }: Size, bytes: number): string {
    return say("{pixels}, {size}", { pixels: `${width} × ${height}`, size: format.size(bytes) });
}

/** The settings with a name, to have them again. */
function keptField(state: State): Content {
    const { recipes, inUse } = state;
    const names = Object.keys(recipes.named);
    if (names.length === 0) return undefined;
    const use = (name: string) => {
        follow(state, recipes.named[name] ?? state.recipe, name);
        return look(state);
    };
    const forget = () => {
        delete recipes.named[inUse];
        state.inUse = "";
        return keepRecipes(recipes);
    };
    const choices = [{ value: "", label: say("As they are now") }, ...names];
    return [
        ui.choice(say("Settings"), inUse, choices, { change: use }),
        inUse !== "" && ui.button(say("Forget “{name}”", { name: inUse }), forget),
    ];
}

function mainButtons(state: State, call: Call): Content {
    const { items, recipe, outcome } = state;
    const label = say("Make {n} pictures", { n: leftOf(items, outcome).length });
    const isOff = faultIn(recipe.names) !== undefined;
    return [
        ui.button(label, () => makeAll(state, call), { main: true, off: isOff }),
        ui.button(say("Keep these settings…"), () => void (state.newName = "")),
    ];
}

/** What asks for the name of settings that are to be kept. */
function keepingFields(state: State, newName: string): Content {
    const keep = () => {
        state.inUse = (state.newName ?? newName).trim();
        state.newName = undefined;
        state.recipes.named[state.inUse] = state.recipe;
        return keepRecipes(state.recipes);
    };
    return [
        ui.input(say("Keep these settings as"), newName, {
            placeholder: say("For the web"),
            change: (name) => void (state.newName = name),
        }),
        ui.button(say("Keep"), keep, { main: true, off: newName.trim() === "" }),
        ui.button(say("Back"), () => void (state.newName = undefined), { icon: "arrow-left", keys: "Escape" }),
    ];
}

async function makeAll({ items, recipe, recipes, outcome }: State, call: Call): Promise<void> {
    recipes.last = recipe;
    await keepRecipes(recipes);
    await makeEach(call, items, outcome, async (item, number) => {
        const { size, format, bytes } = await make(item, recipe);
        const name = named(recipe.names, { name: item.stem, number: number + 1, of: items.length, ...size });
        await item.beside(`${name}.${format.type}`).write(bytes);
    });
    closeWhenAllAreMade(outcome, call);
}
