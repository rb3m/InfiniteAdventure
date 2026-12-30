// Whether it is dark, by the clock and by what the sun does in this world. It leans on nothing else, so that anything may ask.
const hourOf = (min) => (min % 1440) / 60;

/** The hours of the night, when most people sleep, whatever the sky is like. */
export const isLate = (min) => { const h = hourOf(min); return h < 6.5 || h >= 19.5; };
/** Where the player is, "never" if the sun never rises, "always" if it never sets, or null. It makes no difference under a roof. */
export const sunOf = ({ recipe: { region }, ground }) => (region.sun && (!ground.closed || ground.closed.isAfloat) ? region.sun : null);
export const isDark = (g, min = g.S.min) => { const sun = sunOf(g); return sun ? sun === "never" : isLate(min); };

/** The same moon keeps time through roofs, crossings and skies without a sunrise. */
export function moonOf(min) { return { phase: ((Math.floor(min / 1440) % 28) + 28) % 28 }; }

export function moonWords(g) {
  if (g.S.node.room || (g.ground.closed && !g.ground.closed.isAfloat) || !isDark(g) || sunOf(g) === "always") return null;
  const { phase } = moonOf(g.S.min), night = moonOf(g.S.min - 390).phase;
  return night >= 13 && night <= 15 ? "full" : phase === 0 ? "new" : phase < 14 ? "waxing" : "waning";
}
