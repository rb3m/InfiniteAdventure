import json
import math
import unittest
from pathlib import Path

from ground import BUILT, FREE, MIDDLE, OPENING_EVERY, SIZE, WATER, Ground

HERE = Path(__file__).parent
RECIPES = {p.stem: json.loads(p.read_text()) for p in (HERE / "recipes").glob("*.json")}
SEEDS = (1, 2, 1984)
WORLDS = {(name, seed): Ground(recipe, seed) for name, recipe in RECIPES.items() for seed in SEEDS}


class GroundTest(unittest.TestCase):
    def each(self):
        for (name, seed), ground in WORLDS.items():
            yield name, seed, ground

    def test_same_recipe_and_seed_build_the_same_ground(self):
        for name, seed, ground in self.each():
            again = Ground(RECIPES[name], seed)
            self.assertEqual([(f["id"], f["points"]) for f in again.features], [(f["id"], f["points"]) for f in ground.features])
            self.assertEqual(again.cells, ground.cells)

    def test_every_branch_flows_into_the_main_water(self):
        for _, _, ground in self.each():
            self.assertTrue(ground.branches)
            for branch in ground.branches:
                gap = min(math.dist(branch["points"][-1], s) for s in ground.main_water["samples"])
                self.assertLess(gap, 6)

    def test_nothing_is_built_on_a_road_or_in_the_water(self):
        for _, _, ground in self.each():
            for road in ground.roads:
                self.assertFalse([p for p in road["samples"] if ground.at(p) in (BUILT, WATER) and 0 < p[0] < SIZE and 0 < p[1] < SIZE])

    def test_there_is_always_an_opening_near_the_start_roads(self):
        for _, _, ground in self.each():
            openings = [f["points"][0] for f in ground.features if f["opening"]]
            for road in ground.roads:
                for p in road["samples"]:
                    if math.dist(p, (MIDDLE, MIDDLE)) < 400:
                        self.assertLess(min(math.dist(p, o) for o in openings), OPENING_EVERY * 1.6)

    def test_walls_stop_sight(self):
        for _, _, ground in self.each():
            x0, y0, x1, y1 = ground.start["rect"]
            middle = (y0 + y1) / 2
            self.assertFalse(ground.can_see((x0 - 9, middle), (x1 + 9, middle)))

    def test_the_main_road_can_be_walked_across_the_water(self):
        for _, _, ground in self.each():
            west, east = (ground.shore - 60, 0), (ground.shore + 60, 0)
            on = [min(ground.main_road["samples"], key=lambda s: abs(s[0] - p[0])) for p in (west, east)]
            self.assertIsNotNone(ground.walk(*on))

    def test_a_place_cannot_be_put_on_ground_already_seen(self):
        for name, seed, _ in self.each():
            ground = Ground(RECIPES[name], seed)
            eye = ground.main_road["samples"][len(ground.main_road["samples"]) // 2]
            ground.looks_from(eye)
            before = bytes(ground.seen)
            for opening in [f for f in ground.features if f["opening"] and f["cls"] == "opening"][:400]:
                made, _ = ground.draw({"name": "yard", "from": opening["id"], "level": "surface", "size": [12, 12], "look": ""}, eye)
                if made:
                    # Its near edge may touch what is seen: that is the way in.
                    x, y = made["points"][0]
                    over = [p for p in ground.block(x - 5, y - 5, x + 5, y + 5) if ground.is_seen(p) and math.dist(p, opening["points"][0]) > 4.5]
                    self.assertLess(len(over), 3)
            self.assertEqual(bytes(ground.seen), before)

    def test_an_opening_is_claimed_once(self):
        ground = Ground(RECIPES["fen"], 5)
        door = next(f for f in ground.features if f["cls"] == "door" and f["opening"])
        wish = {"name": "back room", "from": door["id"], "level": "inside", "size": [3, 3], "look": ""}
        self.assertIsNotNone(ground.draw(wish, (MIDDLE, MIDDLE))[0])
        made, reason = ground.draw(wish, (MIDDLE, MIDDLE))
        self.assertIsNone(made)
        self.assertIn("already leads", reason)

    def test_a_building_holds_only_so_much(self):
        ground = Ground(RECIPES["fen"], 5)
        source = next(f for f in ground.features if f.get("inside") == ground.start["id"] and f["opening"])
        kept = 0
        for _ in range(12):
            made, reason = ground.draw({"name": "room", "from": source["id"], "level": "inside", "size": [6, 5], "look": ""}, (MIDDLE, MIDDLE))
            if not made:
                self.assertIn("square metres are left", reason)
                break
            kept, source = kept + 1, ground.by_id[made["exits"][-1]]
        self.assertLess(kept, 4)

    def test_cellars_do_not_overlap(self):
        ground = Ground(RECIPES["city"], 5)
        source = next(f for f in ground.features if f.get("inside") == ground.start["id"] and f["opening"])
        for _ in range(6):
            made, reason = ground.draw({"name": "cellar", "from": source["id"], "level": "below", "size": [12, 5], "look": ""}, (MIDDLE, MIDDLE))
            self.assertIsNotNone(made, reason)
            source = ground.by_id[made["exits"][-1]]
        rects = [f["rect"] for f in ground.features if f.get("level") == "below"]
        for i, a in enumerate(rects):
            for b in rects[i + 1:]:
                self.assertFalse(a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1])

    def test_a_passage_comes_out_exactly_where_the_story_says(self):
        ground = Ground(RECIPES["city"], 5)
        near = sorted((f for f in ground.features if f["cls"] == "opening" and f["opening"] and "inside" not in f), key=lambda f: math.dist(f["points"][0], (MIDDLE, MIDDLE)))
        a = near[0]
        b = min(near[1:], key=lambda f: math.dist(f["points"][0], a["points"][0]))
        made, reason = ground.draw({"name": "tunnel", "from": a["id"], "level": "below", "size": [40, 3], "look": "", "leads_to": b["id"]}, (MIDDLE, MIDDLE))
        self.assertIsNotNone(made, reason)
        self.assertIn(b["id"], made["exits"])
        self.assertEqual(b["claimed"], made["id"])

    def test_everyday_things_change_by_the_day_and_only_by_the_day(self):
        ground = WORLDS[("city", 1)]
        self.assertEqual(ground.everyday("a", 1), ground.everyday("a", 1))
        self.assertTrue(any(ground.everyday("a", 1) != ground.everyday("a", d) for d in range(2, 6)))


if __name__ == "__main__":
    unittest.main()
