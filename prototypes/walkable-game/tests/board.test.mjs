// The board that says where one can travel to, in every kind of house where journeys begin. No page and no game master.
import assert from "node:assert/strict";
import test from "node:test";
import { BOARD, boardSpot } from "../eye/board.js";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { kitNames } from "../src/kits.mjs";
import { look, view } from "../src/view.mjs";
import { docksOf } from "../src/zones.mjs";

test("every house where journeys begin has a wall for the board, clear of doors and in sight of the way in", () => {
  let seen = 0;
  for (const [i, kit] of kitNames().entries()) {
    const seed = 3 + i * 8;
    const kits = { kit, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" } }), g = new Game(finished(kits, d, bareWorld(kits, d, seed), null, null, seed), seed);
    for (const b of docksOf(g)) {
      g.arrive({ room: g.ground.hall(b).id }, 0); const room = look(g).room; if (!(view(g).passages.length || view(g).crossing)) continue;
      const front = room.ways.find((w) => w.link?.endsWith("/front")), spot = boardSpot(room), where = `${kit} ${seed} ${b.kind}`; assert.ok(front, where); assert.ok(spot, where); seen++;
      const { rect } = room; assert.ok(spot.t - BOARD.w / 2 >= (spot.upright ? rect.y : rect.x) && spot.t + BOARD.w / 2 <= (spot.upright ? rect.y + rect.d : rect.x + rect.w), where);
      for (const w of room.ways) if (w.at) assert.ok(Math.hypot(w.at[0] - spot.x, w.at[1] - spot.z) > 1, `${where}: on a door`);
      assert.ok((front.at[0] - spot.x) * Math.sin(spot.ry) + (front.at[1] - spot.z) * Math.cos(spot.ry) > 0.3, `${where}: not to be read from the door`);
    }
  }
  assert.ok(seen >= 5, String(seen));
});
