// The shelf of stories, and the making of a new world step by step. What has been answered is kept in the browser until the
// story begins, so that leaving the page loses nothing.
import { dress, offerLanguages, t } from "/lang/page.js";
import { ask, el, noticed } from "/eye/desk.js";

const $ = (s) => document.querySelector(s), me = await ask("/me.json"), KEPT = `walkable.draft${me.name ? `.${me.name}` : ""}`, here = document.documentElement.lang || "en";

dress(); offerLanguages();
const lang = document.documentElement.lang || here, known = await ask("/create.json"), named = (x) => x[lang] ?? x.en, REDRAW = `${KEPT}.redraw`;
let draft = { dials: {}, you: {}, archetypes: [], changes: [] }, made = known.made, at = 0, isBusy = false, into = null, drawnKey = made?.key;
try { draft = { ...draft, ...JSON.parse(localStorage[KEPT] ?? "{}") }; } catch { /* a spoilt draft is no draft */ }
if (!Object.hasOwn(known.tells, draft.language ?? "")) draft.language = Object.hasOwn(known.tells, lang) ? lang : "en";
if (made && (made.language !== draft.language || (drawnKey && drawnKey === localStorage[REDRAW]))) made = null;
const keep = () => { localStorage[KEPT] = JSON.stringify(draft); };

const field = (label, input, how = null) => el("label", { className: "field" }, el("span", { textContent: t(label) }), input, how && el("small", { textContent: t(how) }));
const line = (get, put, hint = null, most = 300, tag = "input") => { const e = el(tag, { value: get() ?? "", maxLength: most, placeholder: hint ? t(hint) : "" }); if (tag === "input") e.type = "text"; e.addEventListener("input", () => { put(e.value); keep(); }); return e; };
const choice = (name, options, now, put) => el("div", { className: "choices" }, ...options.map(([value, words]) => { const i = el("input", { type: "radio", name, checked: value === now }); i.addEventListener("change", () => { put(value); keep(); }); return el("label", {}, i, ` ${t(words)}`); }));
const head = (title, how) => [el("h2", { textContent: t(title) }), how && el("p", { className: "how", textContent: t(how) })];

/** What the world looks like so far. It is told without its secrets, which the server never sends. */
function seen() {
  if (!made) return null;
  const p = (words, className = "") => el("p", { textContent: words, className }), list = (x) => x.join(", ");
  return el("div", { id: "seen" }, p(made.title, "title"), p(t("forge.place", { town: made.town, region: made.region })), p(made.premise), made.sun ? p(t(`forge.sun-${made.sun}`)) : null, made.relief && made.relief !== "none" ? p(t(`forge.high-${made.relief}`)) : null, made.great && p(t("forge.great", { where: made.great.where, what: made.great.what })), p(t("forge.land", { places: list(made.land.map((l) => l.name)) })), p(t("forge.beyond", { places: list(made.beyond) })), made.goesTo?.length ? p(t("forge.goes-to", { places: list(made.goesTo) })) : null, made.wide ? p(t("forge.wide", { name: made.wide })) : null, p(t("forge.houses", { houses: list(made.houses) })), p(t("forge.folk", { n: made.people })), p(made.factions.length ? t("forge.factions", { factions: list(made.factions) }) : t("forge.no-factions")), made.isPlain && !made.isAlone && p(t("forge.no-master")));
}
async function draw(isPlain) {
  await busy("forge.drawing", async () => {
    made = await ask("/create/world", { draft: { ...draft, isPlain }, key: made?.key });
    drawnKey = made.key; delete localStorage[REDRAW];
  });
  show();
}

/** The language of the story itself. A world is written in it, so another one means another world. */
function tongue() {
  const list = el("select", {}, ...Object.entries(known.tells).map(([value, name]) => el("option", { value, textContent: name, lang: value })));
  list.value = draft.language; list.addEventListener("change", () => { draft.language = list.value; if (made?.language !== list.value) made = null; keep(); foot(); });
  return list;
}

/** How many dungeons there are is not part of the tone, but it is a dial like the others. */
function delves() {
  const out = el("output", { textContent: draft.delves ?? 3 }), i = el("input", { type: "range", min: 0, max: 10, value: draft.delves ?? 3 });
  i.addEventListener("input", () => { draft.delves = Number(i.value); out.textContent = i.value; keep(); });
  return el("div", {}, el("label", { className: "dial" }, el("span", { textContent: t("forge.delves") }), i, out), el("small", { textContent: t("forge.delves-how") }));
}

/** Left alone, the idea and wishes say who lives in the world. */
function rarity(key) {
  const out = el("output", { textContent: draft[key] ?? 0 }), i = el("input", { type: "range", min: 0, max: 10, value: draft[key] ?? 0 });
  i.addEventListener("input", () => {
    draft[key] = Number(i.value); out.textContent = i.value; if (made) made = null;
    // The server still has the old drawing if the page is reloaded before drawing again.
    if (drawnKey) localStorage[REDRAW] = drawnKey;
    keep(); foot();
  });
  return el("div", {}, el("label", { className: "dial" }, el("span", { textContent: t(`forge.${key}`) }), i, out), el("small", { textContent: t(`forge.${key}-how`) }));
}

/** Something great may go on in the world. Left alone, nothing does unless a wish asks for it. */
function great() {
  const words = field("forge.greats-own", line(() => draft.greatWords ?? "", (v) => { draft.greatWords = v; if (made) made = null; }, "forge.greats-hint", 200)); words.hidden = draft.great !== "own";
  return el("div", {}, el("span", { textContent: t("forge.greats") }), choice("great", [["none", "forge.greats-none"], ["surprise", "forge.greats-surprise"], ["own", "forge.greats-own"]], draft.great ?? "none", (v) => { draft.great = v; words.hidden = v !== "own"; if (made) made = null; foot(); }), el("small", { textContent: t("forge.greats-how") }), words);
}

function peopleChoice() {
  const list = (into ?? made)?.peoples ?? [];
  if (!list.length) { delete draft.you.people; return []; }
  if (!list.some((p) => p.id === draft.you.people)) delete draft.you.people;
  // "Los elfos" and "elves" both begin the line, so both begin with a capital.
  const capital = (x) => `${x[0].toUpperCase()}${x.slice(1)}`;
  const choices = [{ id: "", name: t("regard.humans"), how: "" }, ...list.map((p) => ({ id: p.id, name: capital(named(p).many), how: [p.gift, p.limit].filter(Boolean).map(named).join(" ") }))];
  return [el("fieldset", {}, el("legend", { textContent: t("forge.your-people") }), el("div", { className: "folk" },
    ...choices.map(({ id, name, how }) => {
      const i = el("input", { type: "radio", name: "people", checked: id === (draft.you.people ?? "") });
      i.addEventListener("change", () => { if (id) draft.you.people = id; else delete draft.you.people; keep(); });
      return el("label", {}, i, el("b", { textContent: name }), how && el("small", { textContent: how }));
    })))];
}

function natureChoice() {
  const list = known.natures, chosen = list.find((n) => n.id === draft.you.nature?.id);
  const select = el("select"), animal = el("label", { className: "animal" }, el("span", { textContent: t("forge.your-animal") }), select);
  const showAnimals = (n) => {
    animal.hidden = !n?.animals;
    select.replaceChildren(...(n?.animals ?? []).map((a) => el("option", { value: a.kind, textContent: named(a) })));
    if (n?.animals) select.value = draft.you.nature.animal;
  };
  select.addEventListener("change", () => { draft.you.nature.animal = select.value; keep(); });
  showAnimals(chosen);
  const options = [{ id: "", name: t("forge.no-nature") }, ...list.map((n) => ({ ...n, ...named(n) }))];
  return el("fieldset", {}, el("legend", { textContent: t("forge.your-nature") }), el("div", { className: "folk" },
    ...options.flatMap((n) => {
      const input = el("input", { type: "radio", name: "nature", checked: n.id === (chosen?.id ?? "") });
      input.addEventListener("change", () => {
        if (!n.id) delete draft.you.nature;
        else draft.you.nature = { id: n.id, ...(n.animals ? { animal: n.animals[0].kind } : {}) };
        showAnimals(n); keep();
      });
      return [el("label", {}, input, el("b", { textContent: n.name }), n.gift && el("small", { textContent: `${n.gift} ${n.limit}` })), ...(n.animals ? [animal] : [])];
    })));
}

const STEPS = [
  () => [...head("forge.idea", "forge.idea-how"), el("div", { className: "cards" }, ...known.archetypes.map((a) => {
    const i = el("input", { type: "checkbox", checked: draft.archetypes.includes(a.id) }), n = draft.archetypes.indexOf(a.id);
    i.addEventListener("change", () => { draft.archetypes = i.checked ? [...draft.archetypes, a.id].slice(-2) : draft.archetypes.filter((x) => x !== a.id); keep(); show(); $(`[data-id="${a.id}"] input`)?.focus(); });
    const card = el("label", { className: "card" }, i, el("b", { textContent: named(a.name) }), el("span", { textContent: named(a.about) }), n >= 0 && draft.archetypes.length > 1 ? el("i", { textContent: String(n + 1) }) : null); card.dataset.id = a.id; return card;
  })), field("forge.words", line(() => draft.idea, (v) => { draft.idea = v; }, "forge.words-hint"), "forge.words-how"), el("div", {}, el("span", { textContent: t("forge.passages") }), choice("passages", [[true, "forge.places"], [false, "forge.one-place"]], draft.hasPassages !== false, (v) => { draft.hasPassages = v; if (made) made = null; foot(); })), el("div", {}, el("span", { textContent: t("forge.sky") }), choice("sky", [[null, "forge.sky-idea"], ["usual", "forge.sky-usual"], ["never", "forge.sky-never"], ["always", "forge.sky-always"]], draft.sun ?? null, (v) => { draft.sun = v; if (made) made = null; foot(); })), el("div", {}, el("span", { textContent: t("forge.relief") }), choice("relief", [[null, "forge.sky-idea"], ["none", "forge.relief-none"], ["some", "forge.relief-some"], ["many", "forge.relief-many"]], draft.relief ?? null, (v) => { draft.relief = v; if (made) made = null; foot(); })), field("forge.told-in", tongue(), "forge.told-how")],
  () => [...head("forge.tone", "forge.tone-how"), ...known.dials.map((k) => { const out = el("output", { textContent: draft.dials[k] ?? 5 }), i = el("input", { type: "range", min: 0, max: 10, value: draft.dials[k] ?? 5 }); i.addEventListener("input", () => { draft.dials[k] = Number(i.value); out.textContent = i.value; keep(); }); return el("label", { className: "dial" }, el("span", { textContent: t(`forge.${k}`) }), i, out); }), delves(), rarity("peoples"), rarity("natures"),
    el("div", { className: "row" }, ...[["forge.real", "isReal"], ["forge.believed", "isBelieved"]].map(([words, k]) => el("div", {}, el("span", { textContent: t(words) }), choice(k, [[null, "forge.as-dial"], [true, "forge.yes"], [false, "forge.no"]], draft[k] ?? null, (v) => { draft[k] = v; }))), el("div", {}, el("span", { textContent: t("forge.dice") }), choice("hardness", known.hardness.map((h) => [h, `forge.${h}`]), draft.hardness ?? "standard", (v) => { draft.hardness = v; })))],
  () => [...head("forge.wishes", "forge.wishes-how"), line(() => draft.wishes, (v) => { draft.wishes = v; }, "forge.wishes-hint", 500, "textarea"), great()],
  () => {
    const again = line(() => "", (v) => { draft.wanted = v; }, "forge.again-hint"), press = (words, isPlain, className = "") => { const b = el("button", { type: "button", className, textContent: t(words) }); b.addEventListener("click", () => { if (made && !isPlain && draft.wanted?.trim()) draft.changes = [...(draft.changes ?? []), draft.wanted.trim()].slice(-6); draft.wanted = ""; keep(); draw(isPlain); }); return b; };
    return [...head("forge.world", "forge.world-how"), seen(), made ? field("forge.again-how", again) : null, el("div", { className: "row" }, press(made ? "forge.again" : "forge.draw", false, made ? "" : "main"), press("forge.draw-plain", true)), el("p", { className: "how", textContent: t("forge.plain-how") })];
  },
  () => [...head("forge.you", "forge.you-how"), ...peopleChoice(), natureChoice(), field("forge.name", line(() => draft.you.name, (v) => { draft.you.name = v; }, null, 40)), field("forge.who", line(() => draft.you.who, (v) => { draft.you.who = v; }, "forge.who-hint", 160)), field("forge.looks", line(() => draft.you.looks, (v) => { draft.you.looks = v; }, null, 160)), field("forge.want", line(() => draft.you.want, (v) => { draft.you.want = v; }, null, 160))],
  () => { const ties = el("input", { type: "checkbox", checked: draft.hasTies === true }); ties.addEventListener("change", () => { draft.hasTies = ties.checked; keep(); }); return [...head("forge.begins", "forge.points"), choice("begins", known.begins.map((b) => [b, `forge.${b}`]), draft.begins ?? "road", (v) => { draft.begins = v; }), el("label", {}, ties, ` ${t("forge.ties")}`)]; },
];
const WORLD = 3, YOU = 4;
/** The steps on the way: all of them for a new world, and only what concerns the player for one that is there already. */
const steps = () => (into ? [STEPS[YOU], () => [...STEPS[YOU + 1](), el("div", { className: "row" }, el("div", {}, el("span", { textContent: t("forge.dice") }), choice("hardness", known.hardness.map((h) => [h, `forge.${h}`]), draft.hardness ?? "standard", (v) => { draft.hardness = v; })))]] : STEPS);

/** Holds the page while the server works, and says what went wrong if it did. */
async function busy(words, work) {
  if (isBusy) return;
  isBusy = true; $("#wrong").hidden = true; $("#step").inert = true; for (const b of document.querySelectorAll("#forge footer button")) b.disabled = true; $("#next").textContent = t(words); $("#forge").setAttribute("aria-busy", "true");
  try { await work(); } catch (error) { $("#wrong").textContent = error.message; $("#wrong").hidden = false; } finally { isBusy = false; $("#step").inert = false; $("#forge").removeAttribute("aria-busy"); foot(); }
}
function foot() { const isLast = at === steps().length - 1; $("#next").textContent = t(isLast ? "forge.begin" : "forge.next"); $("#next").disabled = !into && at >= WORLD && !made; $("#before").disabled = at === 0; $("#leave").disabled = false; $("#count").textContent = t("forge.steps", { n: at + 1, all: steps().length }); }
function show() { $("#step").replaceChildren(...steps()[at]().filter(Boolean)); foot(); }
function go(to) { at = to; $("#wrong").hidden = true; show(); $("#step h2").tabIndex = -1; $("#step h2").focus(); scrollTo(0, 0); }

async function shelf() {
  $("#forge").hidden = true; $("#shelf").hidden = false; $("#title").textContent = document.title = t("tales.title");
  const list = await ask("/stories.json");
  const worlds = await ask("/worlds.json"), notice = noticed(me.notice);
  $("#who").hidden = !me.name; $("#me").textContent = me.name ? t("me.name", { name: me.name }) : ""; $("#house").hidden = !me.isAdmin; $("#notice").hidden = !notice; $("#notice a").textContent = notice ?? "";
  $("#back").hidden = !list.some((s) => s.isOpen); $("#none").hidden = list.length > 0; $("#worlds-part").hidden = !worlds.length;
  $("#worlds").replaceChildren(...worlds.map((w) => {
    const begin = el("button", { textContent: t("worlds.begin") }), share = w.isMine && me.name && el("button", { textContent: t(w.isShared ? "worlds.unshare" : "worlds.share") }), small = (words) => el("small", { textContent: words, className: "line" });
    begin.addEventListener("click", () => { into = w; forge(t("forge.into", { world: w.title }), 0); });
    if (share) share.addEventListener("click", async () => { try { await ask("/worlds/share", { world: w.id, isShared: !w.isShared }); await shelf(); } catch (error) { share.textContent = error.message; } });
    return el("li", { className: "tale" }, el("div", {}, el("b", { textContent: w.title }), el("span", { textContent: w.premise }), small([w.isMine ? t("worlds.mine") : t("worlds.by", { name: w.by ?? "?" }), t("worlds.told-in", { language: known.tells[w.language] ?? w.language }), ...(w.isMine && me.name ? [t(w.isShared ? "worlds.shared" : "worlds.private")] : [])].join(" · "))), el("div", { className: "acts" }, begin, share));
  }));
  $("#tales").replaceChildren(...list.map((s) => {
    const open = el("button", { textContent: t(s.isOpen ? "tales.now" : "tales.open"), disabled: s.isOpen });
    open.addEventListener("click", async () => { try { await ask("/stories/open", { id: s.id }); location.href = "/walk"; } catch (error) { open.textContent = error.message; } });
    const quiet = s.isQuiet !== undefined && el("input", { type: "checkbox", checked: !s.isQuiet }); if (quiet) quiet.addEventListener("change", async () => { try { await ask("/stories/quiet", { id: s.id, isQuiet: !quiet.checked }); } catch { quiet.checked = !quiet.checked; } });
    return el("li", { className: "tale" }, el("div", {}, el("b", { textContent: s.title ?? t("tales.first") }), s.who ? el("small", { textContent: t("tales.at", { who: s.who, town: s.town, day: s.day }) }) : null, quiet && el("label", { className: "line" }, quiet, " ", el("small", { textContent: t("tales.heard") }))), open);
  }));
}
function forge(title, to) { $("#shelf").hidden = true; $("#forge").hidden = false; $("#title").textContent = document.title = title; go(to); }
$("#new").addEventListener("click", () => { into = null; forge(t("forge.title"), made ? WORLD : 0); });
$("#out").addEventListener("click", async () => { await ask("/door/out", {}).catch(() => {}); location.href = "/door"; });
$("#change").addEventListener("submit", async (e) => {
  e.preventDefault(); const out = $("#changed"); out.hidden = false;
  try { await ask("/me/password", { old: $("#old").value, password: $("#fresh").value }); e.target.reset(); out.textContent = t("me.changed"); } catch (error) { out.textContent = error.message; }
});
$("#leave").addEventListener("click", shelf); $("#before").addEventListener("click", () => go(Math.max(0, at - 1)));
$("#forge").addEventListener("submit", (e) => {
  e.preventDefault(); if (isBusy || $("#next").disabled) return;
  if (at < steps().length - 1) return go(at + 1);
  busy("forge.beginning", async () => { if (into) await ask("/worlds/begin", { world: into.id, draft }); else { await ask("/create/begin", { draft, key: made?.key }); delete localStorage[KEPT]; } location.href = "/walk"; });
});
await shelf();
