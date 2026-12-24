// The pages on the web: one with all plugins, made from `site/index.html`, and one for each of them, from
// `site/plugin.html`.

import { Buffer } from "node:buffer";
import { filled, markup } from "./html.js";
import { htmlOf } from "./markdown.js";
import { addsOf, rightsOf, trustOf } from "./rights.js";

/** What the kinds of plugins are called, as in Glint. */
const KINDS = {
    pictures: "Pictures",
    documents: "Documents and data",
    media: "Video and audio",
    developer: "Development",
    places: "Places and devices",
    order: "Tidying up",
    looks: "Appearance",
};

/** How many others of its maker are on the page of a plugin. */
const MOST_OTHERS = 3;

const number = (count) => count.toLocaleString("en");
const many = (count, what) => `${number(count)} ${what}${count === 1 ? "" : "s"}`;
const days = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const languages = new Intl.DisplayNames("en", { type: "language" });

const latestOf = ({ releases: [latest] }) => latest;
const kindsOf = (offer) => latestOf(offer).manifest.categories;
const makerOf = (offer) => (offer.by === "glint" ? "Glint" : latestOf(offer).manifest.author);

/**
 * The files of the pages, by their paths. `files` are those in `site/`, `offers` the plugins in the list, `counts` how
 * often each was installed, and `textAt` gives the text of a file of the list.
 */
export function pagesWith(files, offers, counts, textAt) {
    const pages = new Map(files);
    const [index, plugin] = ["index.html", "plugin.html"].map((path) => pages.get(path).toString("utf8"));
    pages.delete("plugin.html");
    const all = offers.map((offer) => ({ ...offer, installs: counts[offer.id] ?? 0 })).sort(byInstalls);
    pages.set("index.html", Buffer.from(filled(index, indexOf(all))));
    for (const offer of all) {
        const page = filled(plugin, pageOf(offer, all, textAt(offer.page)));
        pages.set(`${offer.id}/index.html`, Buffer.from(page));
    }
    return pages;
}

/** The most installed first, and of the others the newest. The page orders them in the same way (`site.js`). */
function byInstalls(a, b) {
    const isOlder = a.since === b.since ? 0 : a.since < b.since ? 1 : -1;
    return (
        b.installs - a.installs || isOlder || latestOf(a).manifest.name.localeCompare(latestOf(b).manifest.name, "en")
    );
}

function indexOf(all) {
    const installs = all.reduce((sum, offer) => sum + offer.installs, 0);
    const kinds = Object.entries(KINDS).flatMap(([kind, title]) => {
        const count = all.filter((offer) => kindsOf(offer).includes(kind)).length;
        if (count === 0) return [];
        return markup`<button type="button" data-kind="${kind}">${title}<small>${count}</small></button>`;
    });
    return {
        count: `${many(all.length, "plugin")}${installs > 0 ? ` with ${many(installs, "install")}` : ""}`,
        kinds,
        plugins: all.map((offer, nth) => hung(offer, { isFirst: nth === 0, isIndex: true })),
    };
}

/** A plugin on the wall. The first one hangs larger, and says why it is first. */
function hung(offer, { isFirst = false, isIndex = false } = {}) {
    const { id, icon, installs, since } = offer;
    const { name, description } = latestOf(offer).manifest;
    const root = isIndex ? "" : "../";
    const why = isFirst && markup`<p class="why quiet">${installs > 0 ? "Most installed" : "The newest"}</p>`;
    return markup`
        <li class="${isFirst ? "plugin first" : "plugin"}" data-installs="${installs}" data-since="${since}" data-kinds="${kindsOf(offer).join(" ")}">
          ${shot(offer, root, isFirst)}
          <div>
            ${why}
            <div class="named">
              <img src="${root}${icon.at}" alt="" width="40" height="40">
              <div>
                <h2><a href="${root}${id}/">${name}</a></h2>
                <p class="quiet">by ${makerOf(offer)}</p>
              </div>
            </div>
            <p class="about">${description}</p>
            ${installs > 0 && markup`<p class="count">${many(installs, "install")}</p>`}
          </div>
        </li>`;
}

/** The first picture of a plugin, or its icon where it has none. */
function shot({ pictures = [], icon }, root, isFirst) {
    const [first] = pictures;
    const loading = isFirst ? "eager" : "lazy";
    if (!first) return markup`<p class="window bare"><img src="${root}${icon.at}" alt="" width="112" height="112"></p>`;
    return markup`<p class="window"><img src="${root}${first.at}" alt="" loading="${loading}" decoding="async"></p>`;
}

function pageOf(offer, all, readme) {
    const { id, icon, installs, pictures = [], releases, since, source } = offer;
    const { manifest, date } = latestOf(offer);
    const maker = makerOf(offer);
    const others = all.filter((other) => other !== offer && makerOf(other) === maker).slice(0, MOST_OTHERS);
    return {
        id,
        name: manifest.name,
        description: manifest.description,
        icon: `../${icon.at}`,
        card: `https://shadijhade.github.io/glint-plugins/${pictures[0]?.at ?? "card.jpg"}`,
        shots: shotsOf(manifest.name, offer),
        by: `by ${maker}, version ${manifest.version}, ${days.format(new Date(date))}`,
        installs: installs > 0 && markup`<p class="quiet">${many(installs, "install")}</p>`,
        kinds: kindsOf(offer).map((kind) => markup`<a href="../#kind=${kind}">${KINDS[kind]}</a>`),
        source,
        report: reportOf(id, manifest.version),
        readme: htmlOf(withoutTitle(readme), source.replace("/tree/", "/blob/")),
        adds: addsOf(manifest).map(
            ({ title, each }) => markup`<h3>${title}</h3><dl class="lines">${each.map(added)}</dl>`,
        ),
        rights: rightsOf(manifest).map(right),
        trust: trustOf(manifest),
        news: releases.some(({ news }) => news) && newsOf(releases),
        facts: factsOf(manifest, since, latestOf(offer).file),
        others: others.length > 0 && othersOf(maker, others),
    };
}

/** The name of a plugin stands above its page already. */
const withoutTitle = (readme) => readme.replace(/^\s*# .*\n/, "");

const reportOf = (id, version) =>
    `https://github.com/shadijhade/glint-plugins/issues/new?template=report.yml&plugin=${id}&version=${version}`;

/** The pictures: the first one large, and all of them small below it when there are several. */
function shotsOf(name, { pictures = [], icon }) {
    if (pictures.length === 0) return shot({ icon }, "../", true);
    const picture = (nth) => `${name}, picture ${nth + 1} of ${pictures.length}`;
    const small = pictures.map(
        ({ at }, nth) =>
            markup`<li><a class="window" href="../${at}" title="Picture ${nth + 1}"><img src="../${at}" alt="${picture(nth)}"></a></li>`,
    );
    return markup`
          <a id="shot" class="window" href="../${pictures[0].at}"><img src="../${pictures[0].at}" alt="${picture(0)}"></a>
          ${pictures.length > 1 && markup`<ul id="shots">${small}</ul>`}`;
}

const added = ({ name, where }) => markup`<div><dt>${name}</dt><dd>${where}</dd></div>`;

const right = ({ means, why }) =>
    markup`<li>${means.map((text) => markup`<p>${text}</p>`)}<p class="quiet">${why}</p></li>`;

const newsOf = (releases) => markup`
          <section>
            <h2>What’s new</h2>
            <dl class="lines">${releases.map(
                ({ manifest, news, date }) =>
                    markup`<div><dt>${manifest.version}</dt><dd>${news ?? "The first one"}<br><span class="quiet">${days.format(new Date(date))}</span></dd></div>`,
            )}</dl>
          </section>`;

/** The languages that a plugin with these `words` speaks, by name: "pt-BR" is Portuguese. What it doesn't say is in English. */
const spokenIn = (words = {}) =>
    [...new Set(["en", ...Object.keys(words)].map((code) => languages.of(code.split("-")[0])))].sort().join(", ");

function factsOf({ license, glint, words }, since, { size }) {
    const facts = [
        ["Speaks", spokenIn(words)],
        ["Needs", `Glint ${glint} or later`],
        ["Download", `${number(Math.max(1, Math.round(size / 1024)))} KB`],
        ["License", license],
        ["Here since", days.format(new Date(since))],
    ];
    return facts.map(([name, where]) => added({ name, where }));
}

const othersOf = (maker, others) => markup`
      <section class="others">
        <h2>Also by ${maker}</h2>
        <ul class="wall">${others.map((other) => hung(other))}
        </ul>
      </section>`;

/** What shields.io makes a badge of: how many there are of what `label` says. */
export function badgeOf(label, count, color) {
    const badge = { schemaVersion: 1, label, message: number(count), color };
    return Buffer.from(`${JSON.stringify(badge)}\n`);
}
