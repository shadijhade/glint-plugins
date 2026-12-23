// The plugins are all on the page without this. Here is what picks and orders them, and what changes the large picture
// on a plugin's own page. The address says what was picked, so that it can be sent to somebody: #kind=media&q=cut

const byId = (id) => document.getElementById(id);

// ------------------------------------------------------------------------------------------------------- All plugins

function makeWall(wall) {
    const none = byId("none");
    const said = byId("said");
    const words = byId("words");
    const plugins = [...wall.querySelectorAll(".plugin")].map((element) => ({
        element,
        name: element.querySelector("h2").textContent,
        installs: Number(element.dataset.installs),
        since: element.dataset.since,
        kinds: element.dataset.kinds.split(" "),
        text: element.textContent.toLowerCase(),
    }));

    const compare = new Intl.Collator("en", { numeric: true }).compare;
    const byName = (a, b) => compare(a.name, b.name);
    const bySince = (a, b) => compare(b.since, a.since);
    const ORDERS = {
        popular: (a, b) => b.installs - a.installs || bySince(a, b) || byName(a, b),
        newest: (a, b) => bySince(a, b) || byName(a, b),
        name: byName,
    };
    const USUAL = { q: "", kind: "", order: "popular" };
    const picked = { ...USUAL };
    const buttonsFor = (what) => [...document.querySelectorAll(`button[data-${what}]`)];

    function hang() {
        const typed = picked.q.toLowerCase().split(/\s+/).filter(Boolean);
        const isPicked = ({ kinds, text }) =>
            (picked.kind === "" || kinds.includes(picked.kind)) && typed.every((word) => text.includes(word));
        const shown = plugins.filter(isPicked).sort(ORDERS[picked.order]);
        const isAll = picked.q === "" && picked.kind === "";
        shown.forEach(({ element }, nth) => {
            element.classList.toggle("first", isAll && picked.order === "popular" && nth === 0);
        });
        none.hidden = shown.length > 0;
        wall.replaceChildren(...shown.map(({ element }) => element), none);
        for (const what of ["kind", "order"]) {
            for (const button of buttonsFor(what)) {
                button.setAttribute("aria-pressed", String(button.dataset[what] === picked[what]));
            }
        }
        if (words.value !== picked.q) words.value = picked.q;
        said.textContent = isAll ? "" : shown.length === 1 ? "1 plugin" : `${shown.length} plugins`;
    }

    function pick(what) {
        Object.assign(picked, what);
        const others = Object.entries(picked).filter(([key, value]) => value !== USUAL[key]);
        const address = others.length > 0 ? `#${new URLSearchParams(others)}` : location.pathname + location.search;
        history.replaceState(undefined, "", address);
        hang();
    }

    /** Picks what the address says. An address of a place on this page picks nothing. */
    function read() {
        const said = new URLSearchParams(location.hash.slice(1));
        const isKind = buttonsFor("kind").some((button) => button.dataset.kind === said.get("kind"));
        picked.q = said.get("q") ?? "";
        picked.kind = isKind ? said.get("kind") : "";
        picked.order = Object.hasOwn(ORDERS, said.get("order") ?? "") ? said.get("order") : "popular";
        hang();
    }

    words.addEventListener("input", () => pick({ q: words.value }));
    for (const button of buttonsFor("kind")) {
        const { kind } = button.dataset;
        button.addEventListener("click", () => pick({ kind: picked.kind === kind ? "" : kind }));
    }
    for (const button of buttonsFor("order")) {
        button.addEventListener("click", () => pick({ order: button.dataset.order }));
    }
    addEventListener("hashchange", read);
    addEventListener("keydown", (event) => {
        if (event.key !== "/" || event.target === words) return;
        event.preventDefault();
        words.focus();
    });
    for (const hidden of document.querySelectorAll(".picks [hidden]")) hidden.hidden = false;
    read();
}

// ------------------------------------------------------------------------------------------------------- One of them

/** The small pictures change the large one. Without this, they lead to the pictures. */
function makeShots(large, small) {
    const links = [...small.querySelectorAll("a")];
    const show = (link) => {
        large.href = link.href;
        const picture = large.querySelector("img");
        picture.src = link.href;
        picture.alt = link.querySelector("img").alt;
        for (const other of links) other.toggleAttribute("aria-current", other === link);
    };
    for (const link of links) {
        link.addEventListener("click", (event) => {
            if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            show(link);
        });
    }
    show(links[0]);
}

const wall = byId("plugins");
if (wall) makeWall(wall);
const [large, small] = [byId("shot"), byId("shots")];
if (large && small) makeShots(large, small);
