// How Spanish changes a word to fit its sentence. A thing's name is written with its article, "un arcón" or "una llave",
// which is how its gender is known. A name without one is judged by its ending, which is right more often than not.
const ARTICLE = /^(un|una|unos|unas|el|la|los|las) /i, THE = { un: "el", una: "la", unos: "los", unas: "las", el: "el", la: "la", los: "los", las: "las" };
const bare = (name) => name.replace(ARTICLE, "");
function the(name) {
  const own = ARTICLE.exec(name)?.[1].toLowerCase();
  if (own) return `${THE[own]} ${bare(name)}`;
  const [first] = name.split(" "), isMany = /s$/i.test(first), isHers = /(a|ción|sión|dad|tud|umbre)s?$/i.test(first);
  return `${isHers ? "la" : "el"}${isMany ? "s" : ""} ${name}`.replace(/^els /, "los ");
}
const ENDING = { el: "o", la: "a", los: "os", las: "as" };
const ending = (name) => ENDING[the(name).split(" ", 1)[0]];
export const forms = { bare, the, ending };
/** "de el" is "del", "a el" is "al", and "y" turns to "e" before the same sound. */
export const tidy = (t) => t.replace(/\b([Dd])e el (?=\S)/g, "$1el ").replace(/(^|[\s¿¡(])([Aa]) el (?=\S)/g, "$1$2l ").replace(/ y (?=h?[ií](?!e))/gi, " e ");
