// The door: signing in, joining with an invitation, and choosing a new password. The token of a link stands behind its `#`, which
// a browser never sends to a server by itself, and is taken out of the address as soon as the page has read it.
import { chooseLanguage, dress, language, offerLanguages, t, told } from "/lang/page.js";

const $ = (s) => document.querySelector(s), LEAST = 10, KEPT = "walkable.token";
const link = /^#(join|reset)=([\w-]{20,100})$/.exec(location.hash);
// Kept for this tab alone, so that choosing another language, which loads the page again, does not lose it.
if (link) { sessionStorage[KEPT] = JSON.stringify(link.slice(1)); history.replaceState(null, "", "/door"); }
let kind = "in", token = null; try { [kind, token] = JSON.parse(sessionStorage[KEPT] ?? '["in",null]'); } catch { /* no token */ }

dress(); offerLanguages();
const isNew = kind !== "in";
$("#title").textContent = document.title = t(isNew ? `door.${kind}` : "door.title"); $("#how").textContent = t(`door.${kind}-how`); $("#go").textContent = t(isNew ? `door.${kind}` : "door.in");
$("#named").hidden = kind === "reset"; $("#name").required = kind !== "reset"; $("#twice").hidden = !isNew; $("#again").required = isNew; $("#know").hidden = kind !== "join"; $("#invited").hidden = isNew; $("#least").hidden = !isNew; $("#least").textContent = t("door.password-how", { least: LEAST });
$("#password").autocomplete = isNew ? "new-password" : "current-password";
$(kind === "reset" ? "#password" : "#name").focus();

const wrong = (words) => { $("#wrong").textContent = words; $("#wrong").hidden = false; };
$("#form").addEventListener("submit", async (e) => {
  e.preventDefault(); $("#wrong").hidden = true;
  const password = $("#password").value; if (isNew && password !== $("#again").value) return wrong(t("door.differ"));
  $("#go").disabled = true;
  try {
    const r = await fetch(`/door/${kind}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: $("#name").value, password, token, language: language() }) }), answer = await r.json().catch(() => ({}));
    if (!r.ok) return wrong(answer.say ? told({ say: answer.say }) : r.statusText);
    delete sessionStorage[KEPT]; if (answer.language) chooseLanguage(answer.language); location.replace("/stories");
  } catch (error) { wrong(error.message); } finally { $("#go").disabled = false; }
});
