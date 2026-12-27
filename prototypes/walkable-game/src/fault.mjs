import { message } from "./words.mjs";

/** Something wrong with what was asked, by the name of the sentence that says so. */
export class Fault extends Error { constructor(status, name, values) { const m = message(name, values); super(String(m)); Object.assign(this, { status, say: m.say }); } }
