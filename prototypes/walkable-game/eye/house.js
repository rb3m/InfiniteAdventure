// What the administrator sees: who may play here, what they use, and the titles of their stories. Nothing of what is told in them
// ever comes to this page.
import { dress, language, t } from "/lang/page.js";
import { ask, el, noticed } from "/eye/desk.js";

const $ = (s) => document.querySelector(s);
dress();
const said = async (work) => { $("#wrong").hidden = true; try { await work(); } catch (error) { $("#wrong").textContent = error.message; $("#wrong").hidden = false; } };
const button = (words, work) => { const b = el("button", { textContent: t(words) }); b.addEventListener("click", () => said(work)); return b; };
function give(link, how) { $("#link-how").textContent = how; $("#link-words").value = link; $("#link").hidden = false; $("#copy").textContent = t("house.copy"); $("#link-words").focus(); $("#link-words").select(); }
const when = (ms) => new Intl.DateTimeFormat(language(), { dateStyle: "medium" }).format(ms), used = (u) => el("td", { textContent: t("house.used", { calls: u.calls, pictures: u.pictures }) });

async function show() {
  const { people, most, backup } = await ask("/house.json"), notice = noticed((await ask("/me.json")).notice);
  $("#notice").hidden = !notice; $("#notice-words").textContent = notice ?? ""; $("#most").value = most;
  $("#backup").hidden = !backup; if (backup) { $("#backup").textContent = t(backup.isLate ? "house.backup-late" : backup.second ? "house.backup-both" : "house.backup-one", { when: when(backup.at) }); $("#backup").className = backup.isLate || !backup.second ? "note" : "how"; }
  $("#people").replaceChildren(...people.map((p) => el("tr", {}, el("th", { textContent: p.isShut ? `${p.name} ${t("house.is-shut")}` : p.name }), used(p.used.today), used(p.used.week), used(p.used.all),
    el("td", {}, p.stories.length ? el("ul", {}, ...p.stories.map((s) => el("li", { textContent: s.last ? t("house.played", { title: s.title ?? t("tales.first"), when: when(s.last) }) : s.title ?? t("tales.first") }))) : t("house.none")),
    el("td", {}, button("house.reset", async () => { const { link } = await ask("/house/reset", { id: p.id }); give(link, t("house.reset-how", { name: p.name })); }), !p.isFirst && button(p.isShut ? "house.unshut" : "house.shut", async () => { await ask("/house/shut", { id: p.id, isShut: !p.isShut }); await show(); })))));
}
$("#invite").addEventListener("click", () => said(async () => { const { link } = await ask("/house/invite", {}); give(link, t("house.invite-how")); }));
$("#copy").addEventListener("click", () => said(async () => { await navigator.clipboard.writeText($("#link-words").value); $("#copy").textContent = t("house.copied"); }));
$("#seen").addEventListener("click", () => said(async () => { await ask("/house/seen", {}); await show(); }));
$("#limit").addEventListener("submit", (e) => { e.preventDefault(); said(async () => { await ask("/house/most", { most: Number($("#most").value) }); await show(); }); });
await said(show);
