// State, fetching, and rendering.
//
// Vanilla, no build step: the whole interface is this file, one stylesheet and
// one HTML shell, served straight off disk. Deploying is copying `Web/`.
//
// The shape follows the server's: one `sheet` object describes the whole panel
// and one `scene` object describes a turn, so nothing here has to work out which
// of six endpoints to re-fetch after something changed.

import { renderMarkdown } from "/assets/markdown.js";

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const state = {
  campaign: null,     // slug of the game being played
  draft: null,        // the world awaiting approval
  sheet: null,        // last sheet, so the panel can diff and pulse
  suggestions: [],    // what is currently on offer, so an aside can leave it alone
  settingsFrom: "campaigns",  // where Settings was opened from, so Back goes there
  busy: false,
  events: null,       // EventSource
};

// ── Options offered by the wizard ────────────────────────────────────
//
// Genres are a starting point, never a fence: the free-text field beside them is
// what stops this list quietly becoming the only worlds the game can make.

const GENRES = [
  "medieval fantasy", "futuristic dystopia", "1920s gangsters", "space opera",
  "weird west", "cosmic horror", "post-apocalypse", "gaslamp fantasy",
];

const SCALES = [
  ["city", "One place, known well"],
  ["region", "A few towns and the road between"],
  ["continent", "Kingdoms, borders, long journeys"],
  ["planet", "One world, many cultures"],
  ["system", "Planets and the ships between them"],
  ["galaxy", "Everything, and it is very large"],
];

const DIFFICULTIES = [
  ["forgiving", "The dice are kind"],
  ["standard", "Standard"],
  ["harsh", "The dice are not kind"],
];

const MODES = [
  ["standard", "Infinite Adventure — free-text adventure in a world you invent. English."],
  ["japanese", "MugenMonogatari 無限物語 — the same game in Japanese, at a level you raise as you improve."],
];

// Labelled by what the level does to a sentence rather than by its grammar, because
// the grammar list means nothing to somebody who has not met it yet, and sentence
// length is the thing a reader can feel immediately.
const LEVELS = [
  ["n5", "N5 — one short clause at a time, furigana on every kanji"],
  ["n4", "N4 — one or two clauses, furigana on every kanji"],
  ["n3", "N3 — two or three clauses, furigana on uncommon kanji"],
  ["n2", "N2 — paragraphs, furigana only where it is rare"],
  ["n1", "N1 — anything, no furigana"],
  ["free", "Free — no ceiling at all"],
];

/// Japanese over English for the play view's own furniture.
///
/// `[id, japanese]`, applied to the heading's text and leaving the English behind it
/// as a `<small>`. Japanese alone would be right for immersion and wrong for an N5
/// player who cannot find the way out of a campaign — a lesson this interface has
/// already paid for once, in a panel foot whose last button was off the screen.
///
/// The HTML stays the English source of truth. Nothing here is translated twice, and
/// a standard campaign never runs any of it.
const CHROME = [
  ["panel-here-heading", "ここ"],
  ["panel-bag-heading", "持ち物"],
  ["panel-quests-heading", "課題"],
  ["show-character", "あなた"],
  ["show-story", "物語"],
  ["show-bible", "世界"],
  ["show-rewind", "巻き戻し"],
];

const TONE = [
  ["humour", "Humour", 4],
  ["grit", "Grit", 5],
  ["darkness", "Darkness", 5],
  ["weirdness", "Weirdness", 5],
  ["power", "Magic or tech", 5],
  ["combat", "Violence", 4],
];

// ── Talking to the server ────────────────────────────────────────────

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
  });

  if (!response.ok) {
    throw new Error(await reason(response));
  }

  return response.status === 204 ? null : response.json();
}

/// The human sentence behind a failed request.
///
/// The conflicts that matter carry a written explanation — "this campaign
/// already has a world" — and Hummingbird wraps it as `{"error":{"message":…}}`.
/// Showing the player that sentence beats showing them the JSON it arrived in,
/// and beats "HTTP 409" by a wider margin still.
async function reason(response) {
  const body = await response.text().catch(() => "");

  try {
    const parsed = JSON.parse(body);
    const message = parsed?.error?.message || parsed?.message;
    if (message) return message;
  } catch {
    // Not JSON. Plain text is just as good, if there is any.
  }

  return body.trim() || `Request failed (${response.status})`;
}

// ── Views ────────────────────────────────────────────────────────────

function show(name) {
  for (const view of document.querySelectorAll(".view")) {
    view.classList.toggle("active", view.id === `view-${name}`);
  }
  $("app").hidden = false;
  $("boot").hidden = true;
}

function fail(message) {
  $("boot").hidden = false;
  $("app").hidden = true;
  $("boot-message").textContent = message;
}

// ── Campaign picker ──────────────────────────────────────────────────

async function showCampaigns() {
  const { campaigns } = await api("/api/campaigns");
  const list = $("campaign-list");
  list.replaceChildren();

  for (const campaign of campaigns) {
    const button = el("button", "campaign");
    button.append(el("strong", null, campaign.title));

    const detail = campaign.stage === "playing"
      ? `${campaign.characterName || "no one yet"} · level ${campaign.level} · turn ${campaign.turn}`
      : `${campaign.genre} · unfinished — ${stageLabel(campaign.stage)}`;
    button.append(el("span", null, detail));

    button.addEventListener("click", () => resume(campaign));
    list.append(button);
  }

  if (!campaigns.length) {
    list.append(el("p", "muted", "No worlds yet."));
  }

  show("campaigns");
}

function stageLabel(stage) {
  return { world: "no world", character: "no character", opening: "not begun" }[stage] || stage;
}

/// Picks up a campaign wherever it was left.
///
/// Resumable because the *server* remembers the stage; the browser only routes on
/// it. A campaign still at `world` has no approved bible, so it starts the wizard
/// over — but one at `character` has a world that was invented, refined and paid
/// for, and `/creation` hands its options back so a closed tab does not strand it.
async function resume(campaign) {
  state.campaign = campaign.slug;

  if (campaign.stage === "world") return startWorldWizard();

  if (campaign.stage === "character") {
    state.draft = await api(`/api/campaigns/${campaign.slug}/creation`);
    return startCharacterWizard();
  }

  return openGame();
}

// ── World wizard ─────────────────────────────────────────────────────

function startWorldWizard() {
  buildChips("mode-chips", MODES, "mode", "standard");
  buildChips("level-chips", LEVELS, "jlptLevel", "n5");
  // The level question only exists for a mode that has levels. Wired here rather
  // than inside buildChips because it is the only group on this screen that
  // reveals another, and a general "chips can show things" would be a guess at a
  // requirement that does not exist yet.
  for (const chip of $("mode-chips").children) {
    chip.addEventListener("click", () => toggleLevelField(chip.dataset.value));
  }
  toggleLevelField("standard");

  buildChips("genre-chips", GENRES.map((g) => [g, null]), "genre");
  buildChips("scale-chips", SCALES, "scale", "region");
  buildChips("difficulty-chips", DIFFICULTIES, "difficulty", "standard");
  buildSliders("tone-sliders", TONE);
  show("world");
}

/// Shows the level question for a mode that teaches a language, and hides it for
/// one that does not.
///
/// `hidden` is set as the attribute and removed entirely, never toggled through a
/// class: `[hidden]` loses to an id rule that sets a `display`, which this project
/// has already been bitten by once — see AGENTS.md on `#boot`.
function toggleLevelField(mode) {
  const field = $("level-field");
  if (mode === "japanese") field.removeAttribute("hidden");
  else field.setAttribute("hidden", "");
}

/// Selects a chip by value, as though it had been clicked.
///
/// Actually clicks it, rather than setting `aria-pressed` here: the handler in
/// `buildChips` also clears the free-text field beside the group, and a second
/// implementation of "a chip is chosen" would drift from that the first time
/// either changed.
function pickChip(containerId, value) {
  const chip = [...$(containerId).children].find((node) => node.dataset.value === value);
  chip?.click();
}

/// A chip group behaving as one radio control.
///
/// `aria-pressed` rather than a hidden radio input: the chips are buttons, and
/// a screen reader should hear a pressed button rather than an unlabelled input.
function buildChips(containerId, options, name, selected) {
  const container = $(containerId);
  container.replaceChildren();
  container.dataset.name = name;
  container.dataset.value = selected || "";

  for (const [value, description] of options) {
    const chip = el("button", "chip", description || value);
    chip.type = "button";
    chip.dataset.value = value;
    chip.setAttribute("aria-pressed", String(value === selected));

    chip.addEventListener("click", () => {
      container.dataset.value = value;
      for (const other of container.children) {
        other.setAttribute("aria-pressed", String(other === chip));
      }
      // Choosing a chip clears the free-text alternative beside it, so the two
      // can never both be answering the same question.
      const other = container.parentElement.querySelector('input[type="text"]');
      if (other) other.value = "";
    });

    container.append(chip);
  }
}

function buildSliders(containerId, rows) {
  const container = $(containerId);
  container.replaceChildren();

  for (const [key, label, initial] of rows) {
    const row = el("div", "slider-row");
    const input = Object.assign(document.createElement("input"), {
      type: "range", min: 0, max: 10, step: 1, value: initial, id: `tone-${key}`,
    });
    const output = el("output", null, String(initial));

    input.addEventListener("input", () => { output.textContent = input.value; });

    const labelNode = el("label", null, label);
    labelNode.htmlFor = input.id;
    row.append(labelNode, input, output);
    container.append(row);
  }
}

function chipValue(containerId, fallbackInputId) {
  const chosen = $(containerId).dataset.value;
  const typed = fallbackInputId ? $(fallbackInputId).value.trim() : "";
  return typed || chosen;
}

$("world-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const genre = chipValue("genre-chips", "genre-other");
  if (!genre) return setStatus("Pick a kind of world, or describe one.");

  const tone = Object.fromEntries(TONE.map(([key]) => [key, Number($(`tone-${key}`).value)]));

  await withProgress("Inventing a world…", async () => {
    state.draft = await api("/api/campaigns", {
      method: "POST",
      body: JSON.stringify({
        genre,
        scale: chipValue("scale-chips"),
        difficulty: chipValue("difficulty-chips"),
        tone,
        wishes: $("wishes").value.trim(),
        mode: chipValue("mode-chips"),
        // Always sent. The server ignores it unless the mode wants it, which is
        // one place deciding rather than two agreeing.
        jlptLevel: chipValue("level-chips"),
      }),
    });
    state.campaign = state.draft.slug;
    renderDraft();
  });
});

// ── Draft review ─────────────────────────────────────────────────────

function renderDraft() {
  const draft = state.draft;
  $("draft-title").textContent = draft.title;
  $("draft-currency").textContent =
    `Money is called ${draft.currencyName} · `
    + draft.statLabels.map((s) => s.label).join(", ");

  const body = $("draft-body");
  body.replaceChildren();

  body.append(el("p", null, draft.premise));

  body.append(el("h3", null, "What the game master sees every turn"));
  body.append(el("p", "digest", draft.digest));

  body.append(el("h3", null, "What is possible here"));
  body.append(el("p", null, draft.rulesOfTheWorld));

  body.append(el("h3", null, "Places"));
  const places = el("ul");
  for (const region of draft.regions) {
    const item = el("li", null, region.name);
    item.append(el("em", null, [region.feel, region.tension].filter(Boolean).join(" — ")));
    places.append(item);
  }
  body.append(places);

  body.append(el("h3", null, "Powers"));
  const powers = el("ul");
  for (const faction of draft.factions) {
    const item = el("li", null, faction.name);
    item.append(el("em", null, `Wants ${faction.wants}. Hates ${faction.hates}.`));
    powers.append(item);
  }
  body.append(powers);

  if (draft.lore.length) {
    body.append(el("h3", null, "History"));
    const lore = el("ul");
    for (const fact of draft.lore) lore.append(el("li", null, fact));
    body.append(lore);
  }

  show("draft");
}

$("refine-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const instruction = $("refine-input").value.trim();
  if (!instruction) return;

  await withProgress("Revising…", async () => {
    state.draft = await api(`/api/campaigns/${state.campaign}/refine`, {
      method: "POST",
      body: JSON.stringify({ instruction }),
    });
    $("refine-input").value = "";
    renderDraft();
  });
});

$("approve-world").addEventListener("click", async () => {
  await withProgress("Writing the world…", async () => {
    const approved = await api(`/api/campaigns/${state.campaign}/approve`, { method: "POST" });
    state.draft = approved;
    startCharacterWizard();
  });
});

// ── Character wizard ─────────────────────────────────────────────────

function startCharacterWizard() {
  const draft = state.draft;

  buildChips("origin-chips", draft.origins.map((o) => [o, null]), "origin", draft.origins[0]);
  buildChips("profession-chips", draft.professions.map((p) => [p, null]), "profession", draft.professions[0]);
  buildChips("background-chips", draft.backgrounds.map((b) => [b, null]), "background", draft.backgrounds[0]);

  $("char-name").value = draft.nameExamples[0] || "";
  $("name-examples").textContent = draft.nameExamples.length
    ? `Names here sound like: ${draft.nameExamples.slice(0, 4).join(", ")}`
    : "";

  buildStatSliders(draft);
  show("character");
}

/// Stat sliders that cannot overspend.
///
/// Each is capped live at what is left, so the pool is a fact of the controls
/// rather than a rule the player has to obey and the server has to catch. The
/// server validates anyway — a stale page must not be able to mint a stronger
/// character — but nobody should ever *meet* that validation.
function buildStatSliders(draft) {
  const container = $("stat-sliders");
  container.replaceChildren();

  const inputs = [];
  const budget = draft.statPool;

  const spent = () => inputs.reduce((total, input) => total + Number(input.value) - 1, 0);

  const refresh = () => {
    const left = budget - spent();
    $("points-left").textContent = String(left);
    for (const input of inputs) {
      // The cap for one stat is its own value plus whatever is unspent.
      input.max = Math.min(10, Number(input.value) + left);
      input.nextElementSibling.textContent = input.value;
    }
  };

  for (const stat of draft.statLabels) {
    const row = el("div", "slider-row");
    const input = Object.assign(document.createElement("input"), {
      type: "range", min: 1, max: 10, step: 1, value: 1, id: `stat-${stat.key}`,
    });
    input.dataset.key = stat.key;

    const label = el("label", null, stat.label);
    label.htmlFor = input.id;

    row.append(label, input, el("output", null, "1"));
    container.append(row);
    inputs.push(input);
    input.addEventListener("input", refresh);
  }

  container.dataset.pool = String(budget);
  refresh();
}

$("character-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const stats = {};
  for (const input of $("stat-sliders").querySelectorAll("input")) {
    stats[input.dataset.key] = Number(input.value);
  }

  const body = {
    name: $("char-name").value.trim(),
    origin: chipValue("origin-chips"),
    profession: chipValue("profession-chips"),
    background: chipValue("background-chips"),
    motivation: $("char-motivation").value.trim(),
    appearance: $("char-appearance").value.trim(),
    stats,
  };

  if (!body.name) return setStatus("You need a name.");

  await withProgress("Furnishing a life, then opening the scene…", async () => {
    const result = await api(`/api/campaigns/${state.campaign}/character`, {
      method: "POST",
      body: JSON.stringify(body),
    });

    show("play");
    $("scenes").replaceChildren();
    renderScene(result.scene);
    renderSheet(result.sheet);
  });
});

// ── The game ─────────────────────────────────────────────────────────

async function openGame() {
  connectEvents();
  show("play");

  const { sheet } = await api(`/api/campaigns/${state.campaign}`);
  const scene = await reloadScenes();
  renderSheet(sheet);

  // A campaign whose scene was never opened — the character was made and then
  // the tab closed. Play the opening rather than showing an empty column with
  // nothing to react to.
  if (!scene.turn) {
    await withProgress("Opening the scene…", async () => {
      const result = await api(`/api/campaigns/${state.campaign}/turn`, {
        method: "POST",
        body: JSON.stringify({ input: "" }),
      });
      renderSuggestions(result.scene.suggestedActions || []);
    });
  }
}

/// Rebuilds the prose column from what the server currently has.
///
/// Shared by opening a campaign and by a rewind, which need the same thing for
/// the same reason: after a rewind the turns that followed are gone from the
/// database, and a browser still showing their prose would be displaying a story
/// the game has no record of. Trimming the column client-side would mean the
/// browser holding its own opinion about what happened, which is the one thing
/// this design keeps out of it.
async function reloadScenes() {
  const { scene } = await api(`/api/campaigns/${state.campaign}`);
  const { turns, asides } = await api(`/api/campaigns/${state.campaign}/history?limit=12`);

  $("scenes").replaceChildren();

  // An aside is read after the turn it followed, so the column is walked as one
  // sequence rather than two lists concatenated. The server carries `afterTurn`
  // precisely so the browser never has to guess where a question belongs — which
  // is how one ends up above the scene that prompted it.
  const first = turns[0]?.turn ?? 0;
  const last = turns.at(-1)?.turn ?? 0;

  // Asked after the turn just before this window, so read at the top of it.
  for (const aside of asidesAfter(asides, first - 1)) renderAside(aside);

  // History first, then the live scene is simply the last of them — so a reload
  // reads as the same page it was, not a fresh start.
  for (const past of turns) {
    renderScene(past, { quiet: true });
    for (const aside of asidesAfter(asides, past.turn)) renderAside(aside);
  }
  if (!turns.length && scene.turn) renderScene(scene);

  // And anything asked since the newest turn, which is where a question waiting
  // to be answered by the next move lands.
  for (const aside of (asides || []).filter((a) => a.afterTurn > last)) renderAside(aside);

  // Rewinding past the opening leaves nothing at all, and an empty column reads
  // as a broken page rather than as a world waiting to start.
  if (!turns.length && !scene.turn) {
    $("scenes").append(el("p", "said", "Nothing has happened yet. Say what you do."));
  }

  renderSuggestions(turns.at(-1)?.suggestedActions || scene.suggestedActions || []);
  scrollToEnd(false);
  return scene;
}

function asidesAfter(asides, turn) {
  return (asides || []).filter((aside) => aside.afterTurn === turn);
}

/// A question and its answer, marked as being outside the story.
///
/// Deliberately not built like a scene: no roll rule beneath it, no suggestions
/// off it, and the markdown renderer is not reached for. An aside is the game
/// master talking to the player rather than prose about the world, and the one
/// thing it has to communicate before it is read is that nothing happened.
function renderAside(aside) {
  const block = el("div", "aside");
  block.append(el("p", "aside-question", aside.question));
  block.append(el("p", "aside-answer", aside.answer));
  block.append(el("p", "aside-note", "Out of character — nothing moved."));
  $("scenes").append(block);
}

/// Puts the Japanese in front of the English, once.
///
/// Idempotent by checking for the mark it leaves: `renderVocabulary` runs on every
/// sheet, which is every turn, and a function that appended each time would have the
/// panel reading ここここここ by turn five.
function applyChrome() {
  for (const [id, japanese] of CHROME) {
    const node = $(id);
    if (!node || node.dataset.chrome) continue;
    const english = node.textContent;
    node.dataset.chrome = "done";
    node.textContent = `${japanese} `;
    node.append(el("small", null, english));
  }
}

const LEVEL_ORDER = ["n5", "n4", "n3", "n2", "n1", "free"];

function fillLevels(current) {
  const select = $("level-select");
  if (select.dataset.filled) {
    select.value = current;
    return;
  }

  select.dataset.filled = "done";
  for (const value of LEVEL_ORDER) {
    const option = el("option", null, value === "free" ? "自由" : value.toUpperCase());
    option.value = value;
    select.append(option);
  }
  select.value = current;

  select.addEventListener("change", async () => {
    const chosen = select.value;
    try {
      // The sheet comes back from the write and also over SSE. This one is what
      // repaints the tab that made the change; the broadcast is for the others.
      renderSheet(await api(`/api/campaigns/${state.campaign}/level`, {
        method: "PUT",
        body: JSON.stringify({ level: chosen }),
      }));
      setStatus(`Level ${chosen.toUpperCase()} — from the next turn on.`);
    } catch (error) {
      // Put the control back where the server still is, rather than leaving it
      // showing a level the campaign is not at.
      select.value = state.sheet ? state.sheet.jlptLevel : chosen;
      setStatus(error.message);
    }
  });
}

/// A turn that was handed back rather than played.
///
/// Built like an aside and not like a scene, because it is the same kind of event:
/// the story did not move. It says so in the same words, for the same reason — the
/// one thing it has to communicate before it is read is that nothing was spent.
function renderRefusal(refusal) {
  const block = el("div", "aside refused");
  block.append(el("p", "aside-question", refusal.input));
  block.append(el("p", "aside-answer", refusal.message));
  block.append(el("p", "aside-note", "No turn was played — your words are back in the box."));
  $("scenes").append(block);
  scrollToEnd(true);
}

function renderScene(scene, { quiet = false } = {}) {
  const scenes = $("scenes");

  if (scene.playerInput) {
    scenes.append(el("p", "said", scene.playerInput));
    // Under the player's own line rather than after the scene, because it is about
    // that line. The dice go below the prose because they are about the prose; the
    // shared treatment is the thin rule, not the position.
    for (const correction of scene.corrections || []) {
      scenes.append(renderCorrection(correction));
    }
  }

  const article = el("article", "scene");
  // The only HTML that reaches the page comes from `markdown.js`, which escapes
  // before it inserts. The prose is invented seconds earlier by a model and can
  // quote a sign, a letter or a ledger.
  article.innerHTML = renderMarkdown(scene.narration || "");
  scenes.append(article);

  const roll = renderRoll(scene);
  if (roll) scenes.append(roll);

  for (const warning of scene.warnings || []) {
    scenes.append(el("p", "warning", `⚠ ${warning}`));
  }

  if (!quiet) scrollToEnd(true);
}

/// What the sensei made of the player's Japanese.
///
/// Quiet when there is nothing to fix. A turn written correctly earns a mark and a
/// note, never a correction arrow pointing at the sentence it already got right —
/// which is the whole reason `severity` exists rather than the presence of the
/// entry being the signal.
///
/// Everything here goes through `el`, which sets `textContent`. The note is written
/// by a model seconds earlier and quotes the player's own words back; nothing in it
/// may reach the page as markup.
function renderCorrection(correction) {
  const severity = correction.severity || "fine";
  const row = el("div", `fix fix-${severity}`);

  const head = el("p", "fix-head");
  head.append(el("span", "fix-mark", severity === "fine" ? "✓" : "✎"));

  const replaced = correction.shouldBe && correction.shouldBe !== correction.wrote;

  if (severity === "fine") {
    // Nothing to replace, and an arrow from the sentence to itself would read as a
    // correction that changed nothing — worse than silence, because the player stops
    // to look for the difference.
    head.append(el("span", "fix-fixed", correction.wrote));
  } else if (replaced) {
    head.append(el("span", "fix-wrote", correction.wrote));
    head.append(el("span", "fix-arrow", "→"));
    head.append(el("span", "fix-fixed", correction.shouldBe));
  } else {
    // Something is wrong and the game master offered no single replacement. It does
    // this when there are two valid readings — ドアが開けます can become ドアを開けます
    // or ドアが開きます, and choosing for the player would be guessing at what they
    // meant. Found by playing it: rendering this branch as `fix-fixed` put the
    // player's *wrong* sentence on screen in the colour that means "this is the
    // correct one", which is the worst thing this component could say.
    head.append(el("span", "fix-queried", correction.wrote));
  }

  row.append(head);
  row.append(el("p", "fix-note", correction.note));
  return row;
}

/// The thin rule under a scene: the dice, and what they cost.
function renderRoll(scene) {
  const parts = [];

  if (scene.check) {
    const check = scene.check;
    const verdict = el("span", check.succeeded ? "ok" : "fail",
      `${check.statLabel} · ${check.tier} · ${check.succeeded ? "succeeded" : "failed"} `
      + `by ${check.margin >= 0 ? "+" : ""}${check.margin}`);
    parts.push(verdict);

    const sign = check.modifier >= 0 ? "+" : "";
    parts.push(el("span", null, `d20 ${check.roll} ${sign}${check.modifier} vs ${check.dc}`));
  }

  if (scene.damageDealt) parts.push(el("span", null, `dealt ${scene.damageDealt}`));
  if (scene.damageTaken) parts.push(el("span", "hurt", `took ${scene.damageTaken}`));
  if (scene.xpAwarded) parts.push(el("span", "gain", `+${scene.xpAwarded} XP`));
  if (scene.levelsGained) parts.push(el("span", "gain", "LEVEL UP"));

  if (scene.death) {
    const death = scene.death;
    const dropped = death.itemDropped ? `, dropped ${death.itemDropped} where you fell` : "";
    parts.push(el("span", "hurt",
      `died — lost ${death.currencyLost} and ${death.xpLost} XP${dropped}; woke at ${death.healedTo} HP`));
  }

  if (!parts.length) return null;

  const row = el("div", "roll");
  row.append(...parts);
  return row;
}

function renderSuggestions(actions) {
  const container = $("suggestions");
  container.replaceChildren();
  state.suggestions = actions;

  for (const action of actions.slice(0, 4)) {
    const button = el("button", "suggestion", action);
    button.type = "button";
    // Fills the box rather than submitting. A suggestion is a prompt, never a
    // menu — the free-text field stays the real interface.
    button.addEventListener("click", () => {
      const input = $("turn-input");
      input.value = action;
      input.focus();
      resize(input);
    });
    container.append(button);
  }
}

function renderSheet(sheet) {
  const previous = state.sheet;
  state.sheet = sheet;

  $("panel-name").textContent = sheet.name;
  $("panel-sub").textContent = [sheet.origin, sheet.profession].filter(Boolean).join(" ");

  const ratio = sheet.hpMax ? sheet.hp / sheet.hpMax : 0;
  const fill = $("hp-fill");
  fill.style.width = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
  fill.classList.toggle("low", ratio <= 0.25);

  setText("hp-text", `HP ${sheet.hp}/${sheet.hpMax}`, previous && previous.hp !== sheet.hp);
  setText("xp-text", `· level ${sheet.level} · ${sheet.xp}/${sheet.xpForNextLevel} XP `
    + `· ${sheet.currency} ${sheet.currencyName}`,
    previous && (previous.xp !== sheet.xp || previous.currency !== sheet.currency));

  const stats = $("panel-stats");
  stats.replaceChildren();
  for (const stat of sheet.stats) {
    const row = el("div", "stat");
    row.append(el("span", null, stat.label), el("span", null, String(stat.value)));
    stats.append(row);
  }

  $("panel-conditions").textContent = sheet.conditions.length ? `⚑ ${sheet.conditions.join(", ")}` : "";

  $("panel-location").textContent = sheet.location || "—";
  fillList("panel-present", sheet.present.map((p) => ({ text: p.name, detail: p.summary })));

  $("bag-count").textContent = sheet.inventory.length ? `(${sheet.inventory.length})` : "";
  fillList("panel-bag", sheet.inventory.map((item) => ({
    text: item.quantity > 1 ? `${item.item} ×${item.quantity}` : item.item,
    quest: item.isQuestItem,
  })));

  fillList("panel-quests", sheet.quests.map((quest) => ({ text: quest.title, detail: quest.notes })));
  renderVocabulary(sheet);
}

/// This turn's words, or nothing at all outside a Japanese campaign.
///
/// Driven by `sheet.mode` rather than by whether the list is empty, because a
/// Japanese turn that taught nothing new has an empty list too — and hiding the
/// block on those turns would make it flicker in and out as the story went on.
function renderVocabulary(sheet) {
  const block = $("vocab-block");
  if (sheet.mode !== "japanese") {
    block.setAttribute("hidden", "");
    return;
  }
  block.removeAttribute("hidden");
  applyChrome();
  fillLevels(sheet.jlptLevel);

  // This turn's count beside this turn's heading. The glossary total is a
  // different number about a different thing and gets its own line — the two sat
  // together for one screenshot and read as though the scene had taught 48 words.
  $("vocab-count").textContent = sheet.vocabulary.length ? `(${sheet.vocabulary.length})` : "";
  $("vocab-total").textContent = sheet.glossaryCount
    ? `${sheet.glossaryCount} word${sheet.glossaryCount === 1 ? "" : "s"} learned so far`
    : "";

  const list = $("panel-vocab");
  list.replaceChildren();

  if (!sheet.vocabulary.length) {
    const none = el("dd", "muted", "No new words this turn.");
    list.append(none);
    return;
  }

  for (const word of sheet.vocabulary) {
    // The reading is dropped when it repeats the written form, which is what the
    // server stores for a word that has no kanji. Showing ランプ ランプ twice is
    // noise that looks like a bug.
    const term = el("dt", word.kind === "coined" ? "coined" : null, word.written);
    if (word.reading && word.reading !== word.written) {
      term.append(el("span", "reading", word.reading));
    }
    if (word.timesSeen > 1) term.append(el("span", "seen", `×${word.timesSeen}`));

    list.append(term, el("dd", null, word.meaning));
  }
}

function fillList(id, entries) {
  const list = $(id);
  list.replaceChildren();

  for (const entry of entries) {
    const item = el("li", entry.quest ? "quest-item" : null, entry.text);
    if (entry.detail) item.append(el("small", null, entry.detail));
    list.append(item);
  }
}

/// Sets text, pulsing once when it actually changed.
///
/// Only on change: a panel that flashes on every turn stops meaning anything,
/// and the point is to catch the eye when a number moved.
function setText(id, text, changed) {
  const node = $(id);
  if (node.textContent === text) return;

  node.textContent = text;
  if (!changed) return;

  node.classList.remove("pulse");
  void node.offsetWidth;  // restart the animation
  node.classList.add("pulse");
}

// ── Taking a turn ────────────────────────────────────────────────────

$("turn-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("turn-input");
  const text = input.value.trim();
  if (!text || state.busy) return;

  input.value = "";
  resize(input);
  const standing = state.suggestions;
  renderSuggestions([]);

  await withProgress("The game master is writing…", async () => {
    const result = await api(`/api/campaigns/${state.campaign}/turn`, {
      method: "POST",
      body: JSON.stringify({ input: text }),
    });

    // Both a scene and an aside arrive over SSE too, and neither renderer is
    // idempotent — so the broadcast is what paints them, and this only handles
    // what the stream does not carry. An aside carries nothing: the suggestions
    // standing under the composer still belong to the last real turn, and
    // clearing or replacing them would be the scene moving.
    if (result.kind === "turn") {
      renderSuggestions(result.scene.suggestedActions || []);
    } else if (result.kind === "refused") {
      // Not broadcast, because nothing happened for anyone else to see. The words
      // go back into the composer rather than being cleared: the player wrote a
      // sentence and is being asked to write it in another language, and making
      // them retype it first would be a second penalty for the same thing.
      renderRefusal(result.refusal);
      const box = $("turn-input");
      box.value = result.refusal.input;
      resize(box);
      box.focus();
      renderSuggestions(standing);
    } else {
      renderSuggestions(standing);
    }
  }, { restore: text, suggestions: standing });
});

const turnInput = $("turn-input");
turnInput.addEventListener("input", () => resize(turnInput));

// Enter sends, shift-enter breaks the line. A story is written in sentences, not
// paragraphs, and reaching for a button every turn is friction the game does not
// need.
turnInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("turn-form").requestSubmit();
  }
});

function resize(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`;
}

/// Runs an operation with the interface locked and a status line showing.
///
/// `restore` puts the player's words back in the box when the turn failed. Losing
/// a sentence somebody just composed because the model timed out is a small
/// cruelty that is entirely avoidable.
async function withProgress(message, work, { restore, suggestions } = {}) {
  setBusy(true);
  setStatus(message);

  try {
    await work();
    setStatus("");
  } catch (error) {
    setStatus(`⚠ ${error.message}`);
    if (restore) {
      $("turn-input").value = restore;
      resize($("turn-input"));
    }
    // The turn did not happen, so the offers that were on screen before it are
    // still the offers. Leaving the row empty would quietly cost the player
    // three suggestions for a failure that changed nothing.
    if (suggestions) renderSuggestions(suggestions);
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  state.busy = busy;
  for (const node of document.querySelectorAll("button.primary, .suggestion")) {
    node.disabled = busy;
  }
  $("turn-input").disabled = busy;
  if (!busy) $("turn-input").focus();
}

function setStatus(text) {
  $("status").textContent = text;
}

function scrollToEnd(smooth) {
  const scenes = $("scenes");
  scenes.scrollTo({ top: scenes.scrollHeight, behavior: smooth ? "smooth" : "auto" });
}

// ── The event stream ─────────────────────────────────────────────────

/// One stream for the tab, opened when a game opens and left open.
///
/// `EventSource` reconnects on its own, which is the reason the server signs a
/// cookie after the first Basic auth: a reconnect that re-prompted for
/// credentials would make the stream unusable on a phone.
function connectEvents() {
  if (state.events) return;

  const events = new EventSource("/api/events");
  state.events = events;

  events.addEventListener("scene", (message) => {
    const scene = JSON.parse(message.data);
    renderScene(scene);
    renderSuggestions(scene.suggestedActions || []);
  });

  // No sheet follows an aside, and none is expected: nothing on it changed.
  events.addEventListener("aside", (message) => {
    renderAside(JSON.parse(message.data));
    scrollToEnd(true);
  });

  events.addEventListener("sheet", (message) => renderSheet(JSON.parse(message.data)));

  events.addEventListener("monologue", (message) => {
    // Only while this tab is waiting. A second tab should see the scene when it
    // lands, not a running commentary on a turn it did not ask for.
    if (state.busy) setStatus(JSON.parse(message.data).text);
  });

  events.addEventListener("problem", (message) => {
    setStatus(`⚠ ${JSON.parse(message.data).message}`);
  });

  // Deliberate, so no warning mark. A second tab should learn that the world
  // moved under it — otherwise it sits showing turns the game has forgotten.
  events.addEventListener("notice", (message) => {
    setStatus(JSON.parse(message.data).message);
  });

  events.onerror = () => {
    // EventSource retries by itself; saying so beats a silent dead stream.
    if (!state.busy) setStatus("Reconnecting…");
  };
}

// ── The four things the panel is too small to hold ───────────────────
//
// All dialogs over the game rather than screens away from it: reading who you
// are, or what happened, or where you could go back to, must never cost you your
// place in the scene. One dialog element, filled by whichever button was
// pressed — four would be four places to keep the same close button working.

/// Opens the dialog with a title and lets `fill` build the body.
///
/// `fill` is awaited *before* the dialog is shown, so a slow fetch never puts an
/// empty panel on the screen and then populates it under the player's eyes.
async function openDialog(title, fill) {
  const body = $("dialog-body");

  const dialog = $("panel-dialog");
  delete dialog.dataset.mode;

  try {
    const content = await fill();
    $("dialog-title").textContent = title;
    body.replaceChildren();
    body.append(content);
  } catch (error) {
    $("dialog-title").textContent = title;
    body.replaceChildren(el("p", "muted", error.message));
  }

  dialog.showModal();
}

/// A labelled line, which is most of what these dialogs are.
function field(label, value) {
  if (!value) return null;
  const row = el("div", "field");
  row.append(el("dt", null, label), el("dd", null, value));
  return row;
}

// ── You ──────────────────────────────────────────────────────────────

$("show-character").addEventListener("click", () => openDialog("You", async () => {
  const you = await api(`/api/campaigns/${state.campaign}/character`);
  const body = el("div");

  body.append(el("h3", null, you.name || "Nameless"));
  body.append(el("p", "muted",
    [you.profession, you.origin].filter(Boolean).join(" · ")));

  const facts = el("dl", "fields");
  for (const row of [
    field("Level", `${you.level} · ${you.xp} / ${you.xpForNextLevel} XP`),
    field("Health", `${you.hp} / ${you.hpMax}`),
    field("Purse", `${you.currency} ${you.currencyName}`),
    field("Stats", you.stats.map((s) => `${s.label} ${s.value}`).join(" · ")),
    field("Conditions", you.conditions.join(", ")),
    // Only when it has happened. A cheerful "Deaths 0" on a character who has
    // never died is a promise the game did not make.
    you.deaths ? field("Deaths", String(you.deaths)) : null,
    field("Turns played", String(you.turnsPlayed)),
  ]) {
    if (row) facts.append(row);
  }
  body.append(facts);

  for (const [heading, text] of [
    ["What you want", you.motivation],
    ["Where you come from", you.background],
    ["What you look like", you.appearance],
    ["What happened before this", you.backstory],
  ]) {
    if (!text) continue;
    body.append(el("h3", null, heading));
    body.append(el("p", null, text));
  }

  return body;
}));

// ── The story so far ─────────────────────────────────────────────────

$("show-glossary").addEventListener("click", () => openDialog("語彙集 · Everything this world has taught", async () => {
  const glossary = await api(`/api/campaigns/${state.campaign}/glossary`);
  const body = el("div");

  if (!glossary.words.length) {
    body.append(el("p", "muted", "Nothing yet. Words appear here as the story uses them."));
    return body;
  }

  // Said in one line rather than made into three lists. The split that matters is
  // which words are worth committing to memory, and a reader can see that from the
  // marks below without the page being reorganised around it.
  const counts = [];
  if (glossary.realCount) counts.push(`${glossary.realCount} Japanese`);
  if (glossary.loanwordCount) counts.push(`${glossary.loanwordCount} loanwords`);
  if (glossary.coinedCount) counts.push(`${glossary.coinedCount} this world invented`);
  body.append(el("p", "muted", counts.join(" · ")));

  const list = el("dl", "vocab");
  for (const word of glossary.words) {
    const term = el("dt", word.kind === "coined" ? "coined" : null, word.written);
    if (word.reading && word.reading !== word.written) {
      term.append(el("span", "reading", word.reading));
    }
    if (word.timesSeen > 1) term.append(el("span", "seen", `×${word.timesSeen}`));
    // Where it was first met, which is what makes the list readable as a history
    // rather than as a pile — and what lets a doubtful gloss be checked against the
    // scene that produced it.
    term.append(el("span", "seen", `turn ${word.firstTurn}`));

    list.append(term, el("dd", null, word.meaning));
  }
  body.append(list);
  return body;
}));

$("show-story").addEventListener("click", () => openDialog("The story so far", async () => {
  const story = await api(`/api/campaigns/${state.campaign}/story`);
  const body = el("div");

  if (!story.turnsPlayed) {
    body.append(el("p", "muted", "Nothing has happened yet."));
    return body;
  }

  const passage = (entry) => {
    body.append(el("p", "passage-turns", `Turns ${entry.fromTurn}–${entry.toTurn}`));
    body.append(el("p", null, entry.text));
  };

  if (story.chapters.length) {
    body.append(el("h3", null, "Earlier"));
    story.chapters.forEach(passage);
  }

  if (story.recent.length) {
    body.append(el("h3", null, story.chapters.length ? "Since then" : "So far"));
    story.recent.forEach(passage);
  }

  if (story.sinceLastFold.length) {
    body.append(el("h3", null, "The last few turns"));
    const list = el("ul");
    for (const line of story.sinceLastFold) list.append(el("li", null, line));
    body.append(list);
  }

  // Said out loud rather than left as an empty page that reads as broken. The
  // record is folded a window at a time, so early on there is genuinely nothing
  // to show but the turns themselves.
  if (story.isEarly) {
    body.append(el("p", "hint",
      "The record has not been folded yet — it is written every twelve turns."));
  }

  return body;
}));

// ── Rewind ───────────────────────────────────────────────────────────
//
// Out of character on purpose: a control in the panel, not a spell. It is for
// when the game master misreads an instruction or a scene goes sideways.

$("show-rewind").addEventListener("click", () => openDialog("Rewind", async () => {
  const { points } = await api(`/api/campaigns/${state.campaign}/rewind`);
  const body = el("div");

  body.append(el("p", "hint",
    "Puts the world back to how it was before a turn. What came after is discarded."));

  if (!points.length) {
    body.append(el("p", "muted", "There is nothing to go back to yet."));
    return body;
  }

  const list = el("div", "rewind-list");
  for (const point of points) {
    const row = el("button", "rewind-point");
    row.append(el("strong", null,
      `Turn ${point.turn}${point.kind === "chapter" ? " · chapter" : ""}`));
    if (point.summary) row.append(el("span", null, point.summary));
    row.append(el("em", null,
      point.discards === 1 ? "takes back 1 turn" : `takes back ${point.discards} turns`));

    row.addEventListener("click", () => confirmRewind(point));
    list.append(row);
  }
  body.append(list);

  return body;
}));

/// Shows what will be lost and asks, because a rewind cannot itself be rewound.
function confirmRewind(point) {
  const body = $("dialog-body");
  body.replaceChildren();

  $("panel-dialog").dataset.mode = "confirm";
  $("dialog-title").textContent = "Take that back?";
  body.append(el("p", null,
    `This puts the world back to how it was before turn ${point.turn}.`));
  body.append(el("p", "muted",
    point.discards === 1
      ? "One turn will be discarded. It cannot be brought back."
      : `${point.discards} turns will be discarded. They cannot be brought back.`));

  const actions = el("div", "dialog-actions");
  const cancel = el("button", "ghost", "Keep playing");
  cancel.addEventListener("click", () => $("panel-dialog").close());

  const confirm = el("button", "primary", `Rewind to turn ${point.turn}`);
  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    cancel.disabled = true;

    try {
      const result = await api(`/api/campaigns/${state.campaign}/rewind`, {
        method: "POST",
        body: JSON.stringify({ turn: point.turn }),
      });

      // The whole column is rebuilt rather than trimmed. The turns after this
      // one are gone from the database, and a browser holding onto their prose
      // would be showing a story the game no longer has any record of.
      $("panel-dialog").close();
      await reloadScenes();
      renderSheet(result.sheet);
      setStatus(result.scene.turn
        ? `Back to before turn ${point.turn}. You are at the end of turn ${result.scene.turn}.`
        : `Back to before turn ${point.turn}. Nothing has happened yet.`);
    } catch (error) {
      confirm.disabled = false;
      cancel.disabled = false;
      body.append(el("p", "muted", error.message));
    }
  });

  actions.append(cancel, confirm);
  body.append(actions);
}

// ── The world, readable in full ──────────────────────────────────────

$("show-bible").addEventListener("click", () => openDialog("The world", async () => {
  const bible = await api(`/api/campaigns/${state.campaign}/bible`);
  const body = el("div");

  body.append(el("h3", null, bible.title));
  body.append(el("p", null, bible.premise));

  body.append(el("h3", null, "What is possible here"));
  body.append(el("p", null, bible.rulesOfTheWorld));

  body.append(el("h3", null, "Places"));
  const places = el("ul");
  for (const region of bible.regions) {
    places.append(el("li", null, `${region.name} — ${region.feel}. ${region.tension}`));
  }
  body.append(places);

  body.append(el("h3", null, "Powers"));
  const powers = el("ul");
  for (const faction of bible.factions) {
    powers.append(el("li", null, `${faction.name} — wants ${faction.wants}; hates ${faction.hates}`));
  }
  body.append(powers);

  if (bible.lore.length) {
    body.append(el("h3", null, "History"));
    const lore = el("ul");
    for (const fact of bible.lore) lore.append(el("li", null, fact));
    body.append(lore);
  }

  body.append(el("h3", null, "Tone"));
  body.append(el("p", "muted",
    Object.entries(bible.tone).map(([key, value]) => `${key} ${value}/10`).join(" · ")
    + ` · ${bible.difficulty}`));

  return body;
}));

// ── Settings ─────────────────────────────────────────────────────────
//
// Declared as a list rather than written out as markup, because these are
// fourteen instances of one thing — a bounded number with a label — and fourteen
// hand-written fieldsets is fourteen places for a name to be typed wrong. The
// `min` and `max` here mirror the server's bounds so the browser can say no
// first; the server says no *again*, and its answer is what gets displayed.

const SETTINGS = [
  ["The game master", [
    ["agyTimeout", "Hard ceiling (seconds)", 60, 3600],
    ["idleTimeout", "Silence before a hang", 20, 1800],
    ["shutdownTimeout", "Shutdown grace", 5, 120],
  ]],
  ["The briefing", [
    // Mirrors Configuration.Briefing.budgetBounds. The floor is 3,500 because a
    // MugenMonogatari campaign's never-droppable sections measure 2,703 tokens
    // against a standard campaign's 2,001, and a browser offering a number the
    // server will clamp is a browser telling the player something untrue.
    ["tokenBudget", "Token budget", 3500, 20000],
    ["verbatimTurns", "Turns quoted in full", 1, 10],
    ["recapWindow", "Turns folded per recap", 4, 50],
    ["chapterWindows", "Recaps folded per chapter", 2, 20],
    ["recallLimit", "Entities recalled", 0, 20],
  ]],
  ["Rewind points", [
    ["snapshotsRecent", "Keep every turn, for", 1, 200],
    ["snapshotStride", "Then keep every", 2, 100],
    ["snapshotsStrided", "…back as far as", 0, 5000],
  ]],
];

const BACKUP_FIELDS = [
  ["backupIntervalHours", "Every (hours)", 1, 168],
  ["backupsKept", "How many to keep", 1, 90],
];

function numberRow(key, label, min, max) {
  const row = el("div", "slider-row");
  const input = Object.assign(document.createElement("input"), {
    type: "number", id: `set-${key}`, min, max, step: 1,
  });

  const labelNode = el("label", null, label);
  labelNode.htmlFor = input.id;
  row.append(labelNode, input, el("output", null, ""));
  return row;
}

async function showSettings() {
  const fields = $("settings-fields");
  fields.replaceChildren();

  for (const [heading, rows] of SETTINGS) {
    const group = el("fieldset");
    group.append(el("legend", null, heading));

    const sliders = el("div", "sliders");
    for (const [key, label, min, max] of rows) sliders.append(numberRow(key, label, min, max));
    group.append(sliders);
    fields.append(group);
  }

  const backups = $("backup-fields");
  backups.replaceChildren();
  for (const [key, label, min, max] of BACKUP_FIELDS) backups.append(numberRow(key, label, min, max));

  fillSettings(await api("/api/settings"));
  await refreshBackups();
  await fillExports();
  show("settings");
}

/// Always from the server's answer, never from what was typed.
///
/// The service clamps, so the two differ whenever somebody asks for something
/// out of range — and a form that went on showing the number it sent would be
/// telling the player the game is running on a value it is not.
function fillSettings(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const input = $(`set-${key}`);
    if (input) input.value = value;
  }
  $("backups-enabled").checked = settings.backupsEnabled;
}

function readSettings() {
  const body = { backupsEnabled: $("backups-enabled").checked };
  for (const [key] of [...SETTINGS.flatMap(([, rows]) => rows), ...BACKUP_FIELDS]) {
    body[key] = Number($(`set-${key}`).value);
  }
  return body;
}

$("settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button[type="submit"]');
  button.disabled = true;

  try {
    fillSettings(await api("/api/settings", { method: "PUT", body: JSON.stringify(readSettings()) }));
    button.textContent = "Saved";
    setTimeout(() => { button.textContent = "Save"; }, 1500);
  } catch (error) {
    $("import-status").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

async function refreshBackups() {
  const { backups } = await api("/api/backups");
  const list = $("backup-list");
  list.replaceChildren();

  if (!backups.length) {
    list.append(el("li", null, "None yet."));
    return;
  }

  for (const backup of backups) {
    const when = new Date(backup.takenAt).toLocaleString();
    list.append(el("li", null, `${when} — ${backup.campaigns} campaign(s), ${backup.kilobytes} KB`));
  }
}

$("backup-now").addEventListener("click", async (event) => {
  event.target.disabled = true;
  try {
    await api("/api/backups", { method: "POST" });
    await refreshBackups();
  } finally {
    event.target.disabled = false;
  }
});

/// Plain links, not fetches.
///
/// The response carries `Content-Disposition`, so the browser saves the file by
/// itself — no blob, no object URL, and nothing for a script to get wrong about
/// a filename the server has already decided.
async function fillExports() {
  const { campaigns } = await api("/api/campaigns");
  const list = $("export-list");
  list.replaceChildren();

  for (const campaign of campaigns) {
    const row = el("div", "export-row");
    const name = el("strong", null, campaign.title || campaign.slug);
    // The slug as well as the title, because two campaigns from the same world
    // share a title and the slug is the only thing that tells them apart. Two
    // rows both reading "Ravensmoor" is a choice with no information in it.
    name.append(el("span", "muted", ` · ${campaign.slug}`));
    row.append(name);

    // Only the scopes this campaign actually has something for. A link that
    // downloads an empty file and then fails to import is a worse experience
    // than a link that is not there.
    const scopes = ["world"];
    if (campaign.stage === "playing" || campaign.stage === "opening") scopes.unshift("campaign");
    if (campaign.characterName) scopes.push("character");

    const links = el("span", "export-links");
    for (const scope of scopes) {
      const link = el("a", "export-link", scope);
      link.href = `/api/campaigns/${campaign.slug}/export?scope=${scope}`;
      link.setAttribute("download", "");
      links.append(link);
    }
    row.append(links);
    list.append(row);
  }

  if (!campaigns.length) list.append(el("p", "muted", "Nothing to export yet."));
}

$("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;

  const status = $("import-status");
  status.textContent = `Reading ${file.name}…`;

  try {
    const result = await api("/api/import", { method: "POST", body: await file.text() });
    status.textContent = result.turns
      ? `Imported as “${result.slug}” — ${result.turns} turns. ${result.warnings.join(" ")}`
      : `Imported the world as “${result.slug}”. ${result.warnings.join(" ")}`;
    await fillExports();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    // So choosing the same file twice fires `change` the second time.
    event.target.value = "";
  }
});

// ── Bringing a character to a new world ──────────────────────────────

$("character-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;

  const status = $("character-import-status");
  status.textContent = `Reading ${file.name}…`;

  try {
    const prefill = await api(`/api/campaigns/${state.campaign}/import-character`, {
      method: "POST",
      body: await file.text(),
    });

    $("char-name").value = prefill.name;
    $("char-motivation").value = prefill.motivation;
    $("char-appearance").value = prefill.appearance;

    for (const stat of prefill.stats) {
      const slider = $(`stat-${stat.key}`);
      if (slider) slider.value = stat.value;
    }
    // One synthetic `input` re-runs the pool arithmetic that the sliders own,
    // rather than this file growing a second copy of it. The server has already
    // fitted the spread to this world's pool, so it cannot overspend — but the
    // caps and the readout still have to catch up with the new values.
    $("stat-sliders").querySelector("input")?.dispatchEvent(new Event("input"));

    // Only ever a chip this world actually offers. An empty suggestion leaves
    // the question unanswered rather than answering it wrongly — a near-miss
    // the player takes for a considered equivalent is worse than no answer.
    for (const [container, value] of [
      ["origin-chips", prefill.origin],
      ["profession-chips", prefill.profession],
      ["background-chips", prefill.background],
    ]) {
      if (value) pickChip(container, value);
    }

    const was = [prefill.wasProfession, prefill.wasOrigin].filter(Boolean).join(", ");
    status.textContent = [
      `${prefill.name} was ${was}.`,
      prefill.profession ? "" : "This world has no equivalent, so pick something above.",
      ...prefill.warnings,
    ].filter(Boolean).join(" ");
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.target.value = "";
  }
});

// ── Navigation ───────────────────────────────────────────────────────

for (const button of document.querySelectorAll("[data-goto]")) {
  button.addEventListener("click", () => {
    const target = button.dataset.goto;
    // Leaving a game does not end it: the campaign is on disk and the picker
    // opens it exactly where it was. Nothing is torn down here for that reason.
    if (target === "campaigns") return showCampaigns();
    if (target === "world") return startWorldWizard();
    if (target === "settings") return showSettings();
  });
}

$("show-settings").addEventListener("click", () => {
  openSettings("campaigns");
});

// The same page, reached from inside a game. Which is why it remembers: Back
// from here returns to the scene, not to the campaign list.
$("panel-settings").addEventListener("click", () => openSettings("play"));

$("settings-back").addEventListener("click", () => {
  if (state.settingsFrom === "play") return show("play");
  showCampaigns().catch((error) => setStatus(error.message));
});

function openSettings(from) {
  state.settingsFrom = from;
  showSettings().catch((error) => setStatus(error.message));
}

$("new-campaign").addEventListener("click", () => {
  state.campaign = null;
  state.draft = null;
  startWorldWizard();
});

// ── Start ────────────────────────────────────────────────────────────

showCampaigns().catch((error) => fail(`Could not reach the service: ${error.message}`));
