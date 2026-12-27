// What the pages round the game have in common: making an element, asking the server, and the notice of heavy use.
import { t, told } from "/lang/page.js";

export const el = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside.filter((x) => x !== null && x !== undefined && x !== false)); return e; };
export async function ask(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined), answer = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = "/door"; throw new Error(t("no.door")); }
  if (!r.ok) throw new Error(answer.say ? told({ say: answer.say }) : answer.error ?? r.statusText);
  return answer;
}
/** The notice in words, or null if there is none. */
export const noticed = (n) => n && t("house.notice", { day: n.day, who: n.who.map((w) => t("house.who-used", w)).join("; ") });
