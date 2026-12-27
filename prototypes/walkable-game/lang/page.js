// The page's own language. It is kept in the browser, may be changed at any time, and has nothing to do with the language of the story.
import { speaker } from "./words.js";

const KEPT = "walkable.language", get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
const languages = await get("/lang/languages.json"), DEFAULT = "en", chosen = Object.hasOwn(languages, localStorage[KEPT] ?? "") ? localStorage[KEPT] : DEFAULT;

export const language = () => chosen;
/** Keeps a language for the pages loaded from now on. */
export const chooseLanguage = (code) => { if (Object.hasOwn(languages, code)) localStorage[KEPT] = code; };

/** One language's sentences. Anything it has not got yet is said in English. */
export async function load(code, part) {
  const [own, base, grammar] = await Promise.all([get(`/lang/${code}/${part}.json`), get(`/lang/${DEFAULT}/${part}.json`), import(`/lang/${code}/grammar.js`)]);
  return speaker(code, { ...base, ...own }, grammar);
}
export const t = await load(chosen, "interface");

/** What the server says: plain words out of the story, or the name of a sentence for the page to put in its own language. */
export const told = (x) => (x && typeof x === "object" ? (x.say ? t(...x.say) : x.text ?? "") : x ?? "");

/** Fills in the words of a page: `data-t` is an element's text, and `data-t-label`, `-placeholder` and `-title` are its attributes. */
export function dress(root = document) {
  document.documentElement.lang = chosen;
  const each = (name, put) => root.querySelectorAll(`[data-${name}]`).forEach((e) => put(e, t(e.getAttribute(`data-${name}`))));
  each("t", (e, words) => { e.textContent = words; });
  each("t-label", (e, words) => e.setAttribute("aria-label", words)); each("t-placeholder", (e, words) => { e.placeholder = words; }); each("t-title", (e, words) => { e.title = words; });
}

/** Fills every list of the page to choose the language from. The page is loaded again in the new one; the story is kept by the server. */
export const offerLanguages = () => document.querySelectorAll("select.languages").forEach((select) => {
  select.replaceChildren(...Object.entries(languages).map(([value, name]) => Object.assign(document.createElement("option"), { value, textContent: name, lang: value })));
  select.value = chosen;
  select.addEventListener("change", async () => {
    localStorage[KEPT] = select.value;
    // Remembered for whoever is signed in, on any other computer as well. At the door there is nobody yet.
    await fetch("/me/language", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ language: select.value }) }).catch(() => {});
    location.reload();
  });
});
