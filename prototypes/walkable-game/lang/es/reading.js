// What Spanish words mean to the game. See `lang/en/reading.js` for what each of these is for. All accents are taken off
// first, so that somebody who types "cuanto" or "cuánto" is understood alike, and none may stand in the rules below.

export const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "");
export const needsNames = true;

// --- Sums of money ---

const ONES = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
const TEENS = { diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUNDREDS = { cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900, mil: 1000 };
const VALUES = { ...ONES, ...TEENS, ...TENS, ...HUNDREDS }, any = (o) => Object.keys(o).sort((a, b) => b.length - a.length).join("|");
const BELOW = `(?:${any(TENS)})(?: y (?:${any(ONES)}))?|${any(TEENS)}|${any(ONES)}`;
export const PLAIN_NUMBER = `\\d{1,5}|(?:${any(HUNDREDS)})(?: (?:${BELOW}))?|${BELOW}`, NUMBER = `(?:media|una) docena(?: de)?|${PLAIN_NUMBER}`;
/** What may not follow a number of things: more of the number itself. */
export const RUNS_ON = `(?!(?:${NUMBER})\\b)`;
export function numberOf(word) {
  const w = word.toLowerCase();
  if (/^\d/.test(w)) return Number(w);
  if (/docena/.test(w)) return /^media/.test(w) ? 6 : 12;
  return w.split(/ y | /).reduce((n, x) => n + VALUES[x], 0);
}
export const AND = "y", NOT_BEFORE = /\b(?:no|nunca|jamas|ni|tampoco)\s+(?:(?:te|le|les|se|lo|la|los|las|voy|a|por|pienso|quiero|puedo|vale[ns]?|doy|dar\w*|pag\w+|ofrezc\w+|ofrec\w+)\s+){0,5}$/i, AFTER_OFFER = "por|y|o|entonces|si|cada|es|son|ni uno mas|nada mas|no mas|ahora|maximo|a lo mucho";
export const isLoose = (word) => /^(uno|una|un)$/i.test(word);
export const MANY = /\b(tod[oa]s?|cada(?! (?:un[oa]|pieza))|amb[oa]s|algun[oa]s|vari[oa]s|unos|unas|poc[oa]s|par|mas|resto|demas|monton)\b/i, EACH = /\b(cada (?:un[oa]|pieza)|por (?:pieza|cabeza))\b/i, ALL_OF_IT = /\b(tod[oa]s?|bolsa)\b/i, THE_REST = /\b(tod[oa]s?|bolsa|resto|demas)\b/i, MONEY = "coins?|money|purse|monedas?|dinero|plata|lana";

// --- What the player means ---

/** What is left of the words once all that is refused in them is taken out: "no quiero sacar cinco" asks for nothing. "¿No me guarda diez?" is still a request. */
const affirmed = (words) => (words.match(/[^.;!?\n]*[.;!?\n]?/g) ?? []).map((x) => (/^\W*no\b.*\?$/i.test(x) ? x : x.replace(/\b(?:no|nunca|jamas|ni|tampoco)\b[^,.;!\n]*/gi, " "))).join("");
/** A rule that is asked only of what is not refused. */
const unlessRefused = (rule) => ({ test: (words) => rule.test(affirmed(words)) });

const MEANS_DEATH = /\b(mat(?:o|ar\w*|e|en|al[oae]s?|and\w+)\b|(?<!\b(?:la|una|las|unas|me|nos) )matas?\b|asesin|ejecut|l[oae]s? remat|remat\w*l[oae]s?\b|remat(?:o|ar|are) a |acab(?:o|ar|are|arl[oae]) con|degoll|degue|garganta|pescuezo|cuchillo en el|termin\w+ con (?:su|la) vida|liquid(?:o|ar|arl[oa])\b|(?:doy|dar|darl[oae]) muerte|dej\w+ (?:bien )?muert|que (?:se )?muera|muere\b|apunal|acuchill|estrangul|asfixi|ahog|ahorc|decapit|dispar\w*\b(?! (?:un tiro )?al (?:aire|cielo|suelo))|(?:quit|arranc)\w* la vida|atravies)/i, SPARES = /\b(no|nunca|jamas|ni|sin (?:matar|herir|apuntar)\w*|a nadie|perdon\w*|en vez de|en lugar de|dejo vivir|dejarl[oae] vivir)\b/i;
export const saysDeath = (words) => (words.match(/[^.!?;\n]+[.!?;\n]?/g) ?? []).some((x) => !x.endsWith("?") && MEANS_DEATH.test(x) && !SPARES.test(x));
export const UNARMED = /\b(a mano limpia|manos (?:desnudas|vacias)|punos?|punetazos?|patad|pate[oa]|bofetada|cachetada|cabezazo|codazo|rodillazo|trompada|trancazo)/i;
/** In Spanish a promise is mostly a verb in the future, or "voy a". In a question the future only wonders. */
const OFFERS = /\b(prometo|te lo juro|juro|deb[oe]|deberia|favor|a cambio|tienes mi palabra|palabra de honor|me encargo|dejame|yo te|cuenta conmigo|te (?:lo |la )?pago)\b/i, WILL = /\b(voy a|vengo a|(?!(?:re|ad)?quiere\b|(?:pre|re|in|su)?fiere\b|hiere\b|muere\b|(?:des)?(?:aire|pare|mire|tire|gire|retire|admire|respire|prepare|compare|dispare|separe|espere|opere|genere|supere|coopere|considere)\b)\w+(?:are|ere|ire)|(?!(?:com|co)?[mp]adre\b)\w+dre|querre|\w+(?:aremos|eremos|iremos))\b/i;
export const PROMISES = { test: (said) => { const words = affirmed(said); return OFFERS.test(words) || WILL.test(words.replace(/[^.;!?\n]*\?/g, " ")); } }, NOTHING = /^\W*(nada|ningun[oa]?|no|n\/?a|null|nothing|none)\b/i;
const PUTS = /\b(pon\w*|dej\w+(?! (?:sacar|retirar|cobrar))|guard\w+|deposit\w+|mete\w*|meto|cuid\w+|ahorr\w+|confi\w+|entreg\w+|encarg\w+|agreg\w+|ingres\w+)\b/i;
export const PUTS_IN = unlessRefused(PUTS), COMES_BACK = /\b(sac\w+|retir\w+|de vuelta|devuel\w+|regres\w+)\b/i;
const TAKES_OUT = /\b(sac\w+|retir\w+|recog\w+|recoj\w+|cobr\w+|devuel\w+|devolv\w+|dame|deme|regres\w+|llevarme|me llevo|me das(?=.*\b(?:mio|mis|guard\w+|cuenta)\b))\b/i;
export const isTakingOut = (said) => { const words = affirmed(said), a = words.search(TAKES_OUT), b = words.search(PUTS); return a >= 0 ? (b < 0 || a < b) && !/\b(a salvo|segur[oa]|cuid\w+)\b/i.test(words) : b < 0 && /\b(necesito|quiero|vuelta)\b/i.test(words); };
export const ASKS = /\?|\b(pregunt\w*|sabe[ns]?|saben|sabes|conoce[ns]?|ensen\w*|aprend\w*|muestr\w*|di|dime|digame|cuent\w*|quien(?:es)?|habil\w*|ayud\w*)\b/i;

// --- What the game master wrote ---

export const strongWords = (text) => fold(text).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 4);
export const THREAT = /dinero|bolsa|moneda|golpe|golpiz|golpear|\bpunos?\b|paliza|pelea|hueso|diente|leccion|ensenar|advert|avis|lastim|herir|basta|harto|pagar|\bpagas|cobrar|cuentas|romper|\brompo|partir|sangre|arrepent/;
/** "Este" is also "this", but "to this one" is "a este" and never "al este". */
export const COMPASS = /\b(norte|sur|oeste|noreste|nordeste|noroeste|sureste|sudeste|suroeste|sudoeste|oriente|poniente|occidente)\b|\b(?:al|del|(?:en|hacia|desde|por) el) este\b/i;
export const fitWhere = (telling) => telling.replace(/\b(al|del|(?:en|hacia|desde|por) el) (al|desde el) /g, "$2 ").replace(/\b(hacia|desde) al /gi, "$1 el ").replace(/\bhacia (arriba|abajo|desde)\b/g, "$1").replace(/\b(?:de|desde|en|por) desde\b/g, "desde").replace(/\bde al /g, "del ").replace(/\ben al /g, "al ").replace(/\bpor al /g, "por el ").replace(/ +([,.;])/g, "$1");
/** The verb alone says who is speaking, so "sirvo" is enough. */
const OWNS = /\b(sirvo|colabor(?:o|amos)|cooper(?:o|amos)|inform(?:o|amos) a|espi(?:o|amos) para|jueg(?:o|amos) para|cumplo ordenes|obedezco|les paso|les cuento|recibo dinero|cobro de|servimos|trabajo (?:para|con)|trabajamos (?:para|con)|respondo (?:ante|a)|(?:estoy|estamos) de parte|pertenezco|estoy con|soy (?:de|leal|fiel|uno|una)|somos (?:de|leales)|me pagan?|mi lealtad|(?:mi|mis|nuestr[oa]s?) (?:verdader[oa]s?|gente|bando))\b/, DENIES = /\b(no|nunca|jamas|ni|tampoco|como si|apenas)\b/;
/** "No lo niego: sirvo a los otros" is owned up to all the same, so each part is asked for itself. */
export const ownsUp = (x) => x.split(/[,:;]/).some((part) => OWNS.test(part) && !DENIES.test(part));
/** Hidden ways, which are never spoken of before they are found. */
export const HIDDEN_WAY = /\b(?:puerta|trampilla|entrada|paso|salida) (?:oculta|secreta|escondida|disimulada|oculto|secreto|escondido)\b|\bpasadizo|\btunel/;
/** In Spanish the thing itself comes first: "una llave de hierro" is a key. */
export const headOf = (bareName) => fold(bareName).split(" ")[0];

export const COMMON = new Set("que los las una unos unas del por para con sin sus mis tus nos les como cuando donde quien cual pero mas muy esta este esto estos estas ese esa eso esos esas aqui ahi alla hay ser era eres soy son fue han has hay habia tiene tengo tienes algo nada todo toda todos todas bien ahora luego entonces solo tambien porque dijo dice decir digo dime hablar habla sabe saber sabes recuerda recuerdas creo ver voy vas hacer hace quiero quiere puede puedo desde hasta entre sobre otro otra cada tan ella ellos ellas usted ustedes".split(" "));
/** Words by which somebody owns to loving another, those that make it a no, and any that speak of the heart at all. */
export const LOVES = /\bam(?:o|a|an) a\b|\benamor|\b(?:lo|la|le) (?:amo|ama)\b|\bquier[oe] a\b/;
export const LOVES_NOT = /\b(?:no|nunca|jamas)\s+(?:\w+\s+){0,2}(?:am[oa]\b|enamor|quier)/;
export const HEART = /\bam(?:o|a|ar)\b|enamor|quier|corazon|\bsient|carino|casar/;
/** The player speaks to the game master, and to nobody in the story. */
export const TO_MASTER = /^\s*¿?(?:(?:oye|ok|a ver|hola)\b[, ]*)?¿?(?:(?:game ?master|gm|master)\b(?! d(?:e|el)\b)|(?:dm|narradora?|director(?:a)? de juego)\b(?:\s*(?:[,:;.!?-]|$)|.*\?\s*$))/i;
/** The player means to go up or down a cliff by hand. */
export const CLIMBING = /\bescal|\btrep|\b(?:sub|baj)\w* (?:(?:por|a|al|el|la|ese|esa|este|esta|del?) ){1,2}(?:risco|roca|pared|acantilado|pena|penasco|barranco)|\bme descuelgo|\bdescolgarme|\brapel/;
/** They say that they will not. */
export const NOT_CLIMBING = /\b(?:no|nunca|jamas|sin|tampoco|en vez de|en lugar de)\s+(?:\w+\s+){0,3}(?:escal|trep|sub|baj|descuelg|descolg|rapel|hag|hac|voy|ir\b|intent)/;

/** A refusal to account for one's whereabouts. */
export const ALIBI_REFUSAL = /\b(?:no te importa|no es asunto tuyo|sin comentarios|no (?:se|recuerdo|voy a (?:decir|contestar|responder))|me niego a (?:contestar|decir|responder)|guardo silencio|no digo nada)\b/i;
/** A short answer to "where were you?", with nothing else in it. */
export const SAYS_WHERE = /^["“«\s]*(?:(?:digo|contesto|respondo)\b(?: que)?[\s,:"“«]*)?(?!con (?:permiso|(?:mucho )?gusto|cuidado|calma|todo)|por (?:favor|supuesto|fin|cierto|que|dios|nada|eso|ahi)|en (?:serio|fin|guardia|verdad|efecto|seguida|un (?:momento|rato))|sol[oa] (?:un|una|quiero|vengo|digo))(?:en|por|cerca|con|junto|detras|bajo|fuera|afuera|sol[oa]|toda la noche|todo el dia|pescando|trabajando|caminando|durmiendo)\b[^.!?»"”]{0,40}[.\s»"”]*$/i;
export const TALKS = /["«“¿?]|\b(?:hola|saludo|pregunto|digo|hablo|platico|buen(?:os|as) (?:dias|tardes|noches))\b/i;
/** Words that say where one was, for somebody who has been asked. */
export const ACCOUNTS = /\b(?:estaba|estuve|dormia|dormi|me quede|pase la noche|andaba|no sali|me vio|me vieron)\b/i;
/** Owning up to a killing, and what turns such words into something else. Read a clause at a time. */
export const NO_VICTIM = /^\s*(?:a )?(?:nadie|ningun[oa]?|nada)\b/i;
/** After "I killed", what still means whoever is being spoken of; what was somebody else's deed; where whom it was ends; and words given to another. */
export const PLAIN_REST = /^\s*(?:$|(?:yo|anoche|ayer|esa noche|en)\b|(?:quien|el que|la que) (?:lo |la |le )?(?:mato|asesino|hizo)\s*$)/i, OTHER_DEED = /^\s*(?:quien|el que|la que) (?!(?:lo |la |le )?(?:mato|asesino|hizo))/i;
export const VICTIM_ENDS = /\b(?:con|por|para|y|e|porque|antes|despues|cuando|mientras|pero|del?|(?<!^\s*(?:el |la ))que)\b/i, SAID_BY = /\b(?:dijo|dice|dicen|dijeron|susurra|susurro|grita|grito|confiesa|confeso|pregunta|cuenta|conto|asegura|aseguro)\b/i;
export const CONFESSES = /\b(?:(?:yo )?(?:lo|la|le) (?:mate|asesine)|yo (?:mate|asesine)|(?:mate|asesine) a|fui yo|yo fui(?=\s*(?:$|[,.;:!»"”]|quien\b|el que\b|la que\b))|fue mi mano)\b/i;
export const NOT_CONFESSING = /\b(?:no|nunca|jamas|nadie|como si|casi|dicen?|dijo|dijeron|crees?|creen|quien|piensan?|quier\w+ que|para que|antes de que|sone)\b/i;
/** What would outright name the player as a killer. */
export const NAMES_KILLER = /\b(?:mataste|asesinaste|has (?:matado|asesinado)|tu (?:mataste|asesinaste)|eres (?:el|la) (?:asesino|asesina))\b/i;

// La lectura ya quitó los acentos.
export const NATURE_CHANGE = /\b(?:cambia|cambio|se vuelve|se volvio|se transforma|se convirtio|mism[oa]|es|era|soy)\b/iu;
export const NATURE_PROOF = /\b(?:cama fria|marcas de garras|ropa rota|cojea\w*|casa vacia|palid[oa]|pruebas?|te vi)\b/iu;
export const NATURE_PROMISE = /\b(?:prometo|guardo (?:el|tu) secreto|no (?:lo dire|le dire a nadie))\b/iu;
export const NATURE_THREAT = /\b(?:lo dire|voy a contar|a menos que|si no)\b/iu;
export const NATURE_REPORT = /\b(?:digo|cuento|aviso|es|era)\b/iu;
/** Lo que le quita el filo a la palabra si va antes, y lo que la deja en cuento. */
/** Saying no to what somebody asks, plainly; a "no" that stands alone, which other words may still turn into a yes; and those words. */
export const REFUSES = /\b(?:me niego|ni hablar|ni loc[oa]|olvidalo|no hay trato|no (?:te )?prometo nada|no (?:lo |te |la |le )?(?:hare|ayudare|voy a (?:hacer|ayudar|prometer)\w*|puedo (?:hacer|ayudar|prometer)\w*|quiero hacer\w*|acepto|pienso hacer\w*))\b/i;
/** With what was asked in the same clause, a no to it; and silence promised, which has a "not" in it. */
export const NEGATES = /\b(?:no(?! te preocup| hay (?:problema|cuidado))|nunca|jamas|me niego a)\b/i, KEEPS_QUIET = /\b(?:no|nunca|jamas) (?:se lo |te lo |lo |le |voy a )*(?:dire|dig[oa]|contare|cuento|hablare|decir\w*|contar\w*|hablar\w*)\b/i;
export const BARE_NO = /^\s*(?:digo que )?(?:no|nunca|jamas|no gracias|(?:claro|por supuesto) que no)\s*$/i;
export const AGREES = /(?:^|[^\p{L}])(?:claro|de acuerdo|acepto|trato hecho|tienes mi palabra|cuenta conmigo|te lo prometo|prometo|por supuesto|lo hare|si)(?=\s*(?:[,.!;:»"”]|$|que\b))|(?<!\b(?:no|nunca|jamas) )\b(?:te|le|lo|la) (?:voy a|encierro|\p{L}+re)\b/iu;
/** What a promise is about, by what was asked: to tell it from any other made in the same breath. */
export const ASKED = { lock: /\b(?:encerr|encierr|cerrojo|atranc)/i, cure: /\b(?:cura|remedio|sanar)/i, know: /\b(?:averigu|que paso|luna llena|esa noche|esas noches)/i, teach: /\b(?:aprend|leccion|ensen)/i, kin: /\b(?:otr[oa]s?|especie|alguien mas)\b/i, quiet: /\b(?:secreto|callad|callar|silencio|no (?:decir|contar|hablar)\w*|nadie)\b/i };
/** More than one thing in one promise. */
export const ALSO = /[,;]|\b(?:y|e|tambien|ademas|luego)\b/i;
export const NATURE_NOT = /\b(?:no|ni|nunca|jamas|ningun|ninguna|si|como si|cree|creen|crees|piensas|dicen que)\s+(?:\p{L}+\s+){0,3}$/iu;
export const NATURE_TALK = /\b(?:rumor(?:es)?|chismes?|cuentos?|leyendas?|historias?|hablan? de|habla sobre|cancion|libro|broma|bromea)\b/iu;
/** Alguien que lo dice de si, o de otra persona sin nombrarla. */
export const NATURE_OF = /\b(?:soy|es|eres|era|son|fue|se volvio|se convirtio en)\s+(?:\p{L}+\s+){0,3}$/iu;
/** One of many is one, "son" says it of several, and what makes mere talk into more than talk. */
export const NATURE_ONE_OF = /\bun[oa] de (?:los |las |esos |esas |ellos )?$/iu, NATURE_ARE = /\b(?:son|eran)\s+$/iu, NATURE_TRUE = /\b(?:(?:es|son|era|eran) (?:\p{L}+ )?(?:ciert[oa]s?|verdad)|la verdad es|de veras|en efecto)\b/iu;
/** "Chupasangres" is one or many, by what stands before it. */
export const NATURE_MANY = /(?:(?<!chupasangre)s|(?:^|\b(?:son|eran|los|las|unos|unas|esos|esas|hay|de|sobre|contra|dos|tres)\s+)chupasangres|(?:hombres|mujeres) lobo)$/iu;

// Lo que alguien dice en privado sobre su propia naturaleza.
export const OWN_NATURE = {
  player: /\b(?:eres|eras|te conviertes|te transformas|tu secreto)\b/i,
  owns: /\b(?:soy|me convierto en|mi secreto es)\b/i,
  keep: /\b(?:guarda (?:el|mi|este) secreto|queda entre (?:nos|nosotros)|no (?:se )?lo digas|no le digas a nadie)\b/i,
  ask: /\b(?:pido|pregunto|por favor|puedo|podrias|puedes|dejame)\b/i,
  feed: /\b(?:alimentarme de|beber (?:tu|su) sangre|darme (?:un poco de )?sangre)\b/i,
  bolt: /\b(?:encerrarme|encierrame|cerrar (?:por fuera|con llave)|echar el cerrojo)\b/i,
  remember: /\b(?:recuerdas|te acuerdas de|te acuerdas) (?:mi|el|nuestro|ese) secreto\b/i,
  denies: /\b(?:no|nunca) (?:soy|como|bebo|voy a (?:comer|beber)|quiero (?:comer|beber))\b/i,
  eat: /\b(?:como|bebo|comer|beber|trago|pruebo)\b/i,
  hands: /\b(?:digo|hablo|pregunto|grito|como|bebo|compro|vendo|leo|escribo|recojo|agarro|cargo|fabrico|cabalgo|abro (?:el|un) (?:cofre|baul)|fuerzo la cerradura)\b/i,
};
