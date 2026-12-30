// Both pages show the same private sheet and use the same button descriptions.
import { capital } from "/lang/words.js";

export function natureStatus(nature, t) {
  const animal = nature.isAnimal && (nature.animal[t.code] ?? nature.animal.en);
  return [`${capital(animal || t(`own-nature.${nature.state}`))}.`, ...[
    [nature.seesDark, "dark"], [nature.isSunWeak, "weak"], [nature.isTired, "tired"], [nature.isTorn, "torn"],
  ].filter(([isOn]) => isOn).map(([, key]) => t(`own-nature.${key}`))].join(" ");
}

export function natureSheet(nature, t, line) {
  if (!nature) return [];
  const { name, gift, limit } = nature.words[t.code] ?? nature.words.en;
  return [name, gift, limit, natureStatus(nature, t)].map(line);
}

export function natureButtons(box, nature, t, run, isBusy) {
  if (!nature) { box.hidden = true; return; }
  box.hidden = false;
  const status = document.createElement("small");
  status.textContent = natureStatus(nature, t);
  box.replaceChildren(status);
  for (const { how, who, name, label, no } of nature.buttons) {
    const entry = document.createElement("span"), button = document.createElement("button");
    button.type = "button";
    button.textContent = t(label, { name });
    button.disabled = Boolean(no || isBusy);
    button.onclick = () => run({ how, who });
    entry.append(button);
    if (no) {
      const reason = document.createElement("small");
      reason.textContent = t(no);
      entry.append(reason);
    }
    box.append(entry);
  }
}
