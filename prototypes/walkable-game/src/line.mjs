// A line to wait in. Several people may play at once, and the machine can only run so many programs beside each other: whoever
// comes first is served first.
export class Line {
  constructor(most) { Object.assign(this, { most, busy: 0, waiting: [] }); }

  /** Does some work when its turn comes, and gives what the work gives. */
  async run(work) {
    if (this.busy >= this.most) await new Promise((go) => this.waiting.push(go)); else this.busy++;
    // Whoever is next takes over the place, so that nobody new can slip in between.
    try { return await work(); } finally { const next = this.waiting.shift(); if (next) next(); else this.busy--; }
  }
}
