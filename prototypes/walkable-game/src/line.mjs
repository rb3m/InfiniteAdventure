// A line to wait in. Several people may play at once, and the machine can only run so many programs beside each other. Everybody has
// a line of their own, and they are served in turn, so that somebody who asks for a great deal only keeps themselves waiting.
export class Line {
  /** `most` at once for all together, and `longest` waiting for each. */
  constructor(most, longest = Infinity) { Object.assign(this, { most, longest, busy: 0, waiting: new Map() }); }

  /** Does some work when its turn comes, and gives what the work gives. `whose` line it stands in; if that is full, `full` says so. */
  async run(work, whose = null, full = () => new Error("the line is full")) {
    if (this.busy >= this.most) {
      const mine = this.waiting.get(whose) ?? []; if (mine.length >= this.longest) throw full();
      await new Promise((go) => { mine.push(go); this.waiting.set(whose, mine); });
    } else this.busy++;
    // Whoever is next takes over the place, so that nobody new can slip in between.
    try { return await work(); } finally { this.#next(); }
  }
  #next() {
    const [first] = this.waiting; if (!first) { this.busy--; return; }
    const [whose, list] = first, go = list.shift();
    // To the end of the round, if there is more to come.
    this.waiting.delete(whose); if (list.length) this.waiting.set(whose, list);
    go();
  }
}
