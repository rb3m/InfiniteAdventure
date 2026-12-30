// What English words mean to the game: sums, offers, promises, threats, and slips of the tongue. The server reads what the
// player types and what the game master writes with these; nothing here is ever shown.

/** The text as every rule below gets it, and as names are looked for in it. */
export const fold = (text) => text;
/** Whether whoever writes in this language must also say what they call a thing, besides its fixed English name. */
export const needsNames = false;

// --- Sums of money ---

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
/** A number on its own, and one before the word for a coin, where "a" is one as well. */
export const PLAIN_NUMBER = `\\d{1,5}|(?:${TENS.join("|")})(?:[- ](?:${ONES.slice(1, 10).join("|")}))?|${[...ONES].reverse().join("|")}`, NUMBER = `${PLAIN_NUMBER}|a dozen|an?`;
/** What may not follow a number of things. */
export const RUNS_ON = "";
export function numberOf(word) {
  const w = word.toLowerCase();
  if (/^\d/.test(w)) return Number(w);
  if (/^an?$/.test(w)) return 1; if (w === "a dozen") return 12;
  const [a, b] = w.split(/[- ]/), ten = TENS.indexOf(a);
  return ten < 0 ? ONES.indexOf(a) : (ten + 2) * 10 + (b ? ONES.indexOf(b) : 0);
}
/** What joins two coins into one sum, what takes a sum back, and what may follow a bare number that is an offer. */
export const AND = "and", NOT_BEFORE = /\b(?:not|never)\s+$/i, AFTER_OFFER = "for|and|or|then|if|each|apiece|is|no more|now";
/** A number too common to be an offer by itself. */
export const isLoose = (word) => word.toLowerCase() === "one";
export const MANY = /\b(all|every|both|some|several|few|couple|pair|more|rest|lot)\b/i, EACH = /\b(each|apiece)\b/i, ALL_OF_IT = /\b(all|everything|every|purse)\b/i, THE_REST = /\b(all|everything|every|purse|rest)\b/i, MONEY = "coins?|money|purse";

// --- What the player means ---

/** Nobody dies by the game master's own notion: the player's words have to be about killing. */
const MEANS_DEATH = /\b(kill|murder|slay|execut|finish|throat|dead|death|die|stab|strangl|throttl|smother|drown|behead|hang|shoot|end (him|her|them|it)|run (him|her|them) through)/i, SPARES = /\b(not|never|no|without|cannot|spare|instead of|rather than)\b|n['’]t\b/i;
/** A sentence that is about killing, and not about leaving it be. */
export const saysDeath = (words) => words.split(/[.!?;\n]+/).some((x) => MEANS_DEATH.test(x) && !SPARES.test(x));
/** Said to be done with no weapon at all. */
export const UNARMED = /\b(bare[- ]?(hand|fist|knuckle)|(my|a) fists?|punch|kick|slap|headbutt|elbow|knee)/i;
/** The player's own words for a promise, and the game master's for there being none. */
export const PROMISES = /\b(i['’]ll|i will|i shall|i promise|let me|owe|favou?r|in return|in exchange|you have my word)\b/i, NOTHING = /^\W*(nothing|none|no|n\/?a|null)\b/i;
export const PUTS_IN = /\b(put|leave|keep|deposit|store|stow|look after|hold|save|bank|entrust|hand|add|lodge)\b/i, COMES_BACK = /\b(out|back|withdraw)\b/i;
const TAKES_OUT = /\b(take|withdraw|draw|fetch|get|have|give me|collect|return)\b/i;
/** Whether money is to come out: that is what is spoken of first, or all that is spoken of. "Take this and keep it safe" is neither. */
export const isTakingOut = (words) => { const a = words.search(TAKES_OUT), b = words.search(PUTS_IN); return a >= 0 ? (b < 0 || a < b) && !/\b(safe|look after)\b/i.test(words) : b < 0 && /\b(need|want|back|out)\b/i.test(words); };
/** Whether the player is asking somebody, rather than speaking of the thing in passing. */
export const ASKS = /\?|\b(ask|asks|know|knows|teach|learn|show|tell|who|skill|skilled|help)\b/i;

// --- What the game master wrote ---

/** Words worth looking for, to see whether something made it into the telling. */
export const strongWords = (text) => text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 4);
/** Somebody who comes for a fight has to be heard to say so. */
export const THREAT = /money|purse|coin|pence|fight|fist|beat|blow|bruis|bone|teeth|lesson|teach|warn|hurt|enough|pay for|settle|answer for|hiding|thrash/;
export const COMPASS = /\b(north|south|east|west)(ern|ward|wards|erly)?\b/i;
/** The directions as code puts them in, made to fit whatever stood before them. */
export const fitWhere = (telling) => telling.replace(/\b(to the|from the) (to the|from the) /g, "$2 ").replace(/\bfrom to the /g, "from the ").replace(/\b(towards?|to) to the /g, "$1 the ").replace(/ +([,.;])/g, "$1");
/** Whether a sentence that names a side has somebody own to serving it. */
export const ownsUp = (x) => /\b(i|i'm|i am|my|we|our)\b/.test(x) && /\b(serve|work(ing)? for|answer to|belong to|stand with|loyal to|one of|paid by|true)\b/.test(x) && !/\b(not|never|no|nor|hardly|as if)\b|n't/.test(x);
/** Hidden ways, which are never spoken of before they are found. English stories have never been held to this. */
export const HIDDEN_WAY = null;
/** The word of a thing's name that people would use for it. */
export const headOf = (bareName) => bareName.split(" ").at(-1);

/** Words too common to bring anything back to anybody. */
export const COMMON = new Set("the and for you your are was were what who how why when where that this with have has had not but can could would should from about into out did does all any one she her his him they them their our there here then than just like will know think see say said tell told talk talking remember some more very well been being get got let yes good now".split(" "));
/** Words by which somebody owns to loving another, those that make it a no, and any that speak of the heart at all. */
export const LOVES = /\bloves?\b|\bloved\b|\bin love\b|\bsweet on\b|\blost (?:my|his|her|their) heart\b/;
export const LOVES_NOT = /\b(?:not|never|no longer|cannot|(?:do|does|did|could|would|is|are)n[’']t|i[’']m not)\s+(?:\w+\s+){0,1}(?:loved?|in love|sweet on)\b/;
export const HEART = /\blov|heart|feel|\bdear|\bfond|marry|sweet on|think of (?:him|her)/;
/** The player speaks to the game master, and to nobody in the story. */
export const TO_MASTER = /^\s*(?:(?:hey|dear|ok|okay|hi|hello)\b[, ]*)?(?:(?:game ?master|gm)\b(?! of\b)|(?:dm|dungeon master|narrator|storyteller)\b(?:\s*(?:[,:;.!?-]|$)|.*\?\s*$))/i;
/** The player means to go up or down a cliff by hand. */
export const CLIMBING = /\bclimb|\bscal(?:e|ing)\b|\bscrambl|\bclamber|\bhaul (?:myself|me)\b|\b(?:up|down) (?:the|this|that) (?:cliff|rock|face|wall|crag)|\blet myself down|\babseil|\brappel/;
/** They say that they will not. */
export const NOT_CLIMBING = /\b(?:not|never|no longer|without|(?:do|will|ca|wo)n[’']t|refuse to|instead of|rather than)\s+(?:\w+\s+){0,3}(?:climb|scal|scrambl|clamber|haul|let|abseil|rappel|go|get|head|try)/;

/** A refusal to account for one's whereabouts. */
export const ALIBI_REFUSAL = /\b(?:none of your business|no comment|(?:won[’']t|will not|refuse to) (?:say|answer|tell)|(?:don[’']t|do not) (?:know|remember)|(?:keep|stay) silent|say nothing)\b/i;
/** A short answer to "where were you?", with nothing else in it. */
export const SAYS_WHERE = /^["“\s]*(?:i (?:say|answer|tell (?:him|her|them))\b[\s,:"“]*)?(?!out of (?:my|the) way|by the way|in (?:an? |one )?(?:moment|minute|second|hurry|short|fact|truth)|on (?:guard|second)|with (?:pleasure|respect|all)|at (?:once|ease|last)|behind you|working on)(?:at|in|on|by|near|with|out|around|behind|under|home|nowhere|alone|all night|all day|fishing|working|walking|sleeping)\b(?!.*\bi\b)[^.!?"”]{0,40}[.\s"”]*$/i;
export const TALKS = /["“]|\?|\b(?:hello|hi|greet|ask|tell|say|speak|talk|good (?:morning|evening|afternoon))\b/i;
/** Words that say where one was, for somebody who has been asked. */
export const ACCOUNTS = /\bi(?:[’']d been| was| had been| stayed| slept| went| spent| never left)\b|\b(?:asleep|in bed|saw me|vouch)\b/i;
/** Owning up to a killing, and what turns such words into something else. Read a clause at a time. */
export const NO_VICTIM = /^\s*(?:nobody|no one|none|nothing)\b/i;
/** After "I killed", what still means whoever is being spoken of; what was somebody else's deed; where whom it was ends; and words given to another. */
export const PLAIN_REST = /^\s*(?:$|(?:him|her|them)(?=\s*(?:$|too\b|myself\b|in\b|at\b|on\b|by\b|last\b|yesterday\b))|(?:who|that) (?:did (?:it|this)|(?:killed|murdered) (?:him|her|them))\b)/i, OTHER_DEED = /^\s*(?:who|that) (?!did (?:it|this)|killed|murdered|slew)/i;
export const VICTIM_ENDS = /\b(?:with|for|and|because|before|after|when|while|but|so|of|which|(?<=\S\s)(?:who|that))\b/i, SAID_BY = /^(?!.*\bi\b).*\b(?:say|says|said|claims?|claimed|whispers?|whispered|tells?|told|shouts?|shouted|cries|cried|asks?|asked|admits?|admitted)\b/i;
export const CONFESSES = /\b(?:i(?:[’']ve| have)? (?:killed|murdered|slew)|it was (?:me|i)|i did it|i[’']m the one who (?:killed|did))\b/i;
export const NOT_CONFESSING = /\b(?:not|never|nobody|if|as if|you (?:say|think)|they (?:say|think)|who (?:says|said)|did|would|could|wish|dream(?:ed|t)?|pretend|imagine|(?<!\bi )(?:says|said|claims?|thinks?|told))\b|n[’']t\b/i;
/** What would outright name the player as a killer. */
export const NAMES_KILLER = /\b(?:you|the player) (?:have )?(?:killed|murdered|slew|slain)\b|\byou (?:are|were) (?:the|a) (?:killer|murderer)\b/i;

// A question or a denial can speak of the same things as a confession.
export const NATURE_CHANGE = /\b(?:changes?|changed|turns?|turned|becomes?|became|same|is|was|am)\b/iu;
export const NATURE_PROOF = /\b(?:cold bed|claw marks|torn clothes|limp(?:ing)?|empty house|pale|evidence|proof|saw you|were you)\b/iu;
export const NATURE_PROMISE = /\b(?:promise|keep (?:it|your secret)|won't tell|will not tell)\b/iu;
export const NATURE_THREAT = /\b(?:i'll tell|i will tell|unless you|or else)\b/iu;
export const NATURE_REPORT = /\b(?:tell|say|warn|report|is|was)\b/iu;
/** What takes the sting out of such a word when it comes before it, and what makes it only a tale. */
/** Saying no to what somebody asks, plainly; a "no" that stands alone, which other words may still turn into a yes; and those words. */
export const REFUSES = /\b(?:i refuse|no deal|no way|not a chance|forget it|promise (?:you )?nothing|i(?:[’']ll| will)? (?:won[’']t|not|never|can[’']t|cannot|will not|will never) (?:do|help|agree|promise|take part|be part)|i(?:[’']m| am) not going to (?:do|help|agree|promise)|i (?:won[’']t|will not|can[’']t|cannot|refuse)\s*(?:[.!,;"”]|$))/i;
/** With what was asked in the same clause, a no to it; and silence promised, which has a "not" in it. */
export const NEGATES = /\b(?:won[’']t|will not|will never|never|can[’']t|cannot|not going to|refuse to|(?:don[’']t|do not) want to)\b/i, KEEPS_QUIET = /\b(?:won[’']t|will not|never|not going to) (?:tell|say|speak|breathe|talk)\b|\btell (?:nobody|no one)\b/i;
export const BARE_NO = /^\s*(?:i say )?(?:no|never|no thanks|no thank you|of course not|certainly not|absolutely not)\s*$/i;
export const AGREES = /\b(?:yes|agreed|of course(?! not)|you have my word|count on me|i promise|i(?:[’']ll| will)(?! not| never))\b/i;
/** What a promise is about, by what was asked: to tell it from any other made in the same breath. */
export const ASKED = { lock: /\b(?:bolt|lock|shut|bar)\w*\b.*\b(?:in|up|shed|moon|night|nights)\b|\bshed\b.*\b(?:bolt|lock|shut)/i, cure: /\b(?:cure|remed(?:y|ies)|heal)/i, know: /\b(?:find out|what happened|full moon|that night|those nights)\b/i, teach: /\b(?:learn|lessons?|teach|taught)\b/i, kin: /\b(?:another|others?|kind|kin)\b/i, quiet: /\b(?:secret|quiet|silen\w+|tell (?:no|any)\w*|not (?:to )?(?:tell|speak|say)|nobody|no one)\b/i };
/** More than one thing in one promise. */
export const ALSO = /[,;]|\b(?:and|also|then|plus|too)\b/i;
export const NATURE_NOT = /\b(?:no|not|never|nor|isn[’']t|aren[’']t|if|whether|as if|think|thinks|believe|believes|call me|say i|says i)\s+(?:[\p{L}’']+\s+){0,3}$/iu;
export const NATURE_TALK = /\b(?:rumou?rs?|gossip|stor(?:y|ies)|tales?|legends?|talk of|talk about|speaks? of|song|book|joke|jokes)\b/iu;
/** Somebody saying it of themselves, or of another without the name. */
export const NATURE_OF = /\b(?:(?:i|he|she|they|it|you|that one|this one) (?:am|is|are|was|were)|(?:i|he|she|they|it|you)[’'](?:m|s|re)|turned into|became)\s+(?:[\p{L}’']+\s+){0,3}$/iu;
/** One of many is one, "are" says it of several, and what makes mere talk into more than talk. */
export const NATURE_ONE_OF = /\bone of (?:the |those |them |your )?$/iu, NATURE_ARE = /\b(?:are|were)\s+$/iu, NATURE_TRUE = /\b(?:(?:is|are|was|were) (?:\p{L}+ )?true|truth is|really|indeed|after all)\b/iu;
export const NATURE_MANY = /(?:s|wolves|men)$/iu;

// What somebody says privately about their own nature.
export const OWN_NATURE = {
  player: /\b(?:you(?: (?:are|were|turn|change)|['’]re)|your (?:secret|true form))\b/i,
  owns: /\b(?:i am|i'm|i turn into|my secret is)\b/i,
  keep: /\b(?:keep (?:it|this|my secret) (?:quiet|secret|between us)|don't tell (?:anyone|anybody)|tell no one)\b/i,
  ask: /\b(?:ask|please|may i|can i|will you|could you|let me)\b/i,
  feed: /\b(?:feed (?:on|from)|drink (?:your|their) blood|give (?:me|some) blood)\b/i,
  bolt: /\b(?:bolt|lock|shut) me in\b/i,
  remember: /\b(?:remember|what about) (?:my|the|our|that) secret\b/i,
  denies: /\b(?:not|never|don't)\s+(?:a |an |want to |going to )?(?:eat|drink|a |an )|\bi(?: am|'m) not\b/i,
  eat: /\b(?:i |to |let me )(?:eat|drink|sip|swallow|taste)\b/i,
  hands: /\b(?:i (?:say|speak|tell|ask|talk|shout|eat|drink|buy|sell|read|write|take|pick up|carry|make|ride|unlock)|(?:open|pick) (?:the|a) (?:chest|box|lock))\b/i,
};
