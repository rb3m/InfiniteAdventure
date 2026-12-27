// How English changes a word to fit its sentence. A thing's name comes as "an iron key", "the ledger" or plain "chest".
const bare = (name) => name.replace(/^(an?|the|some) /i, "");
export const forms = { bare, the: (name) => `the ${bare(name)}` };
