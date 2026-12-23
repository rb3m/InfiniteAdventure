"""Flat ground built by code from a recipe: roads, water, buildings, openings. No model gives a coordinate.

Metres; x runs west to east, y runs south to north. The player starts at the middle of the map.
"""
import math
import random
from collections import deque

SIZE, CELL = 1500, 3
CELLS = SIZE // CELL
MIDDLE = SIZE / 2
FREE, ROAD, WATER, BUILT, TALL, BRIDGE, YARD = range(7)
STANDABLE = {FREE, ROAD, TALL, BRIDGE, YARD}
COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"]
HEADINGS = {n: (math.sin(i * math.pi / 4), math.cos(i * math.pi / 4)) for i, n in enumerate(COMPASS)}
OPENING_EVERY = 40          # somewhere to go within this far of any road or water
MOST_OVER_SEEN = 0.10
# streets: gap between roads. built: chance of a building by distance from the middle. gap: between buildings.
DENSITY = {
    "scattered": {"streets": 420, "wander": 22, "built": [(120, 0.5), (9999, 0.05)], "gap": (15, 50), "setback": 6},
    "village": {"streets": 210, "wander": 16, "built": [(200, 0.8), (420, 0.3), (9999, 0.06)], "gap": (4, 13), "setback": 4},
    "town": {"streets": 130, "wander": 9, "built": [(400, 0.9), (650, 0.5), (9999, 0.15)], "gap": (0, 6), "setback": 1},
    "city": {"streets": 95, "wander": 4, "built": [(9999, 0.95)], "gap": (0, 3), "setback": 0},
}


def bearing(a, b):
    return COMPASS[round(math.atan2(b[0] - a[0], b[1] - a[1]) / (math.pi / 4)) % 8]


def along(points, step=6):
    out = [tuple(points[0])]
    for a, b in zip(points, points[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(1, n + 1)]
    return out


def crossing(a, b, c, d):
    """Where segment ab meets cd, or None."""
    r, s = (b[0] - a[0], b[1] - a[1]), (d[0] - c[0], d[1] - c[1])
    det = r[0] * s[1] - r[1] * s[0]
    if abs(det) < 1e-9:
        return None
    t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / det
    u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / det
    return (a[0] + t * r[0], a[1] + t * r[1]) if 0 <= t <= 1 and 0 <= u <= 1 else None


class Ground:
    def __init__(self, recipe, seed):
        self.recipe, self.seed, self.rng = recipe, seed, random.Random(f"{seed}/ground")
        self.style = DENSITY[recipe["density"]]
        self.cells = bytearray(CELLS * CELLS)
        self.seen = bytearray(CELLS * CELLS)
        self.features, self.by_id, self.count = [], {}, {}
        self._water()
        self._roads()
        self._crossings()
        self._start()
        self._buildings()
        self._fixed()
        self._openings()
        self._landscape()

    # --- Cells ---

    def cell(self, p):
        x, y = int(p[0] // CELL), int(p[1] // CELL)
        return y * CELLS + x if 0 <= x < CELLS and 0 <= y < CELLS else None

    def at(self, p):
        c = self.cell(p)
        return BUILT if c is None else self.cells[c]

    def paint(self, points, value, over=(FREE,)):
        for p in points:
            c = self.cell(p)
            if c is not None and self.cells[c] in over:
                self.cells[c] = value

    @staticmethod
    def block(x0, y0, x1, y1):
        """Every cell centre in a rectangle."""
        x = x0 + CELL / 2
        while x < x1 + CELL / 2:
            y = y0 + CELL / 2
            while y < y1 + CELL / 2:
                yield min(x, x1), min(y, y1)
                y += CELL
            x += CELL

    def stroke(self, points, width):
        reach = max(width, CELL) / 2
        for x, y in along(points, CELL):
            yield from self.block(x - reach, y - reach, x + reach, y + reach)

    # --- Features ---

    def add(self, cls, kind, look, points, **extra):
        stem = "_".join(kind.lower().replace("-", " ").replace("'", "").split()[-2:])
        self.count[stem] = self.count.get(stem, 0) + 1
        feature = {"id": f"{stem}_{self.count[stem]}", "cls": cls, "kind": kind, "look": look, "points": points,
                   "samples": along(points) if len(points) > 1 else [tuple(points[0])], "opening": False, "claimed": False, **extra}
        feature["seen_at"] = set()
        self.features.append(feature)
        self.by_id[feature["id"]] = feature
        return feature

    def _line(self, upright, at, start=0.0, end=SIZE):
        """A wandering line across the map: upright runs south to north, otherwise west to east."""
        wander, points, t = self.style["wander"], [], start
        while t < end:
            points.append((at + self.rng.uniform(-wander, wander), t) if upright else (t, at + self.rng.uniform(-wander, wander)))
            t += 75
        last = at + self.rng.uniform(-wander, wander)
        return points + [(last, end) if upright else (end, last)]

    def _water(self):
        water, start = self.recipe["water"], self.recipe["start"]
        self.main_water, self.branches = None, []
        if not water.get("main"):
            return
        width = water["main"]["width"]
        self.shore = MIDDLE + self.rng.choice([-1, 1]) * (width / 2 + max(start["size"]) + self.rng.uniform(30, 60))
        points = self._line(True, self.shore)
        self.main_water = self.add("water", water["main"]["kind"], water["main"]["look"], points[::-1], width=width, main=True)
        self.paint(self.stroke(points, width), WATER)
        if not water.get("branch"):
            return
        # Every branch flows into the main water: it is drawn from its far end to a point on the bank.
        gap, side_of_start = self.style["streets"], 1 if self.shore < MIDDLE else -1
        y = MIDDLE - gap * (MIDDLE // gap) + gap * 0.5
        rows = []
        while y < SIZE - 40:
            rows.append(y)
            y += gap * (2 if self.recipe["density"] == "city" else 1)
        near = min(rows, key=lambda r: abs(r - MIDDLE))
        rows[rows.index(near)] = MIDDLE + max(start["size"]) / 2 + water["branch"]["width"] / 2 + 8
        for i, y in enumerate(rows):
            for side in (1, -1) if y == rows[rows.index(min(rows, key=lambda r: abs(r - MIDDLE)))] else (self.rng.choice([1, -1]),):
                reach = SIZE if self.rng.random() < 0.6 else self.rng.uniform(300, 600)
                mouth_x = min(points, key=lambda p: abs(p[1] - y))[0]
                far = max(0, min(SIZE, mouth_x + side * reach))
                line = self._line(False, y, min(mouth_x, far), max(mouth_x, far))
                line = line[::-1] if side > 0 else line
                line[-1] = self._on_main(line[-1])
                self.branches.append(self.add("water", water["branch"]["kind"], water["branch"]["look"], line, width=water["branch"]["width"],
                                              main=False, joins=self.main_water["id"], side=side * side_of_start))
                self.paint(self.stroke(line, water["branch"]["width"]), WATER)

    def _on_main(self, p):
        return min(along(self.main_water["points"], 3), key=lambda q: abs(q[1] - p[1]))

    def _roads(self):
        roads, gap = self.recipe["roads"], self.style["streets"]
        self.roads = []

        def lay(cls, points):
            spec = roads[cls]
            road = self.add("road", spec["kind"], spec["look"], points, width=spec["width"])
            self.roads.append(road)
            self.paint(self.stroke(points, spec["width"]), ROAD)

        depth = self.recipe["start"]["size"][1]
        front = MIDDLE - depth / 2 - roads["main"]["width"] / 2 - 2
        lay("main", self._keep_off_water(self._line(False, front), False))
        y = front
        rows = [front + gap * k for k in range(-20, 21) if k and 30 < front + gap * k < SIZE - 30]
        for i, y in enumerate(rows):
            lay("main" if i % 3 == 0 else "lane", self._keep_off_water(self._line(False, y), False))
        x = MIDDLE - gap * 0.5 - gap * 20
        clear = max(self.recipe["start"]["size"]) / 2 + self.style["wander"] + roads["main"]["width"] / 2 + 4
        while x < SIZE - 30:
            if x > 30 and abs(x - MIDDLE) > clear and (not self.main_water or abs(x - self.shore) > self.main_water["width"] / 2 + self.style["wander"] * 2 + 8):
                full = self.recipe["density"] == "city" or self.rng.random() < 0.5
                a, b = (0, SIZE) if full else sorted([front, front + self.rng.choice([-1, 1]) * self.rng.uniform(150, 600)])
                lay("lane" if self.rng.random() < 0.7 else "main", self._line(True, x, max(0, a), min(SIZE, b)))
            x += gap * self.rng.uniform(0.85, 1.15)
        self.main_road = self.roads[0]

    def _keep_off_water(self, points, _upright):
        """Shift a road sideways where it would run down the middle of a branch."""
        out = []
        for x, y in points:
            for branch in self.branches:
                near = min(branch["samples"], key=lambda s: abs(s[0] - x))
                clear = branch["width"] / 2 + self.recipe["roads"]["main"]["width"] / 2 + 4
                if abs(near[0] - x) < 10 and abs(near[1] - y) < clear:
                    y = near[1] + math.copysign(clear, y - near[1])
            out.append((x, y))
        return out

    def _crossings(self):
        waters = [f for f in self.features if f["cls"] == "water"]
        for road in self.roads:
            for water in waters:
                for a, b in zip(road["points"], road["points"][1:]):
                    for c, d in zip(water["points"], water["points"][1:]):
                        p = crossing(a, b, c, d)
                        if not p:
                            continue
                        spec = self.recipe["crossings"]["wide" if water["main"] else "narrow"]
                        self.add("crossing", spec["kind"], spec["look"], [p], joins=[road["id"], water["id"]])
                        run = math.dist(a, b)
                        u, half = ((b[0] - a[0]) / run, (b[1] - a[1]) / run), water["width"] / 2 + 9
                        ends = [(p[0] + u[0] * half * s, p[1] + u[1] * half * s) for s in (-1, 1)]
                        self.paint(self.stroke(ends, road["width"]), BRIDGE, (WATER,))
        # Bends can still brush a bank between bridges; the road wins there.
        for road in self.roads:
            for p in along(road["points"], CELL):
                if self.at(p) == WATER:
                    self.paint([p], BRIDGE, (WATER,))

    def _start(self):
        start = self.recipe["start"]
        w, d = start["size"]
        x0, y0 = MIDDLE - w / 2, MIDDLE - d / 2
        self.start = self._raise(start["kind"], start["look"], "The way in, standing open.", (x0, y0, x0 + w, y0 + d), (0, -1), known=True)
        self.start["rooms"] = [r["kind"] for r in start["rooms"]]
        self.rooms = [self.add("room", r["kind"], r["look"], [(MIDDLE, MIDDLE)], inside=self.start["id"]) for r in start["rooms"]]
        # Indoors needs somewhere to go as well.
        for spec in self.rng.sample(self.recipe["openings"]["building"], 2):
            self.add("opening", spec["kind"], spec["look"], [(MIDDLE, MIDDLE)], opening=True, inside=self.start["id"], facing=(0, -1), on="place")

    def _raise(self, kind, look, door_look, rect, facing, known=False):
        x0, y0, x1, y1 = rect
        building = self.add("building", kind, look, [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)], rect=rect)
        for p in self.block(*rect):
            c = self.cell(p)
            if c is not None:
                self.cells[c] = BUILT
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        out = ((x1 - x0) / 2 + 1.6 if facing[0] else 0, (y1 - y0) / 2 + 1.6 if facing[1] else 0)
        at = (cx + facing[0] * out[0], cy + facing[1] * out[1])
        self.add("door", "open doorway" if known else "shut front door", door_look, [at], of=building["id"], opening=not known, facing=(-facing[0], -facing[1]))
        return building

    def _buildings(self):
        kinds, once = self.recipe["buildings"], []
        # The start already is one of its own kind.
        singles = [b for b in kinds if b["how_many"] == "one" and b["kind"] != self.recipe["start"]["kind"]]
        weighted = [b for b in kinds for _ in range({"one": 0, "few": 1, "many": 4}[b["how_many"]])]
        for road in sorted(self.roads, key=lambda r: min(math.dist(p, (MIDDLE, MIDDLE)) for p in r["samples"])):
            for side in (1, -1):
                walk, i = along(road["points"], CELL), 4
                while i < len(walk) - 4:
                    here, ahead = walk[i], walk[i + 1]
                    chance = next(c for limit, c in self.style["built"] if math.dist(here, (MIDDLE, MIDDLE)) < limit)
                    if self.rng.random() > chance:
                        i += 6
                        continue
                    near = math.dist(here, (MIDDLE, MIDDLE)) < 260
                    spec = singles[0] if singles and near and self.rng.random() < 0.35 else self.rng.choice(weighted)
                    if self._try_building(road, here, ahead, side, spec):
                        if spec in singles:
                            singles.remove(spec)
                            once.append(spec["kind"])
                        i += math.ceil((spec["size"][0] + self.rng.uniform(*self.style["gap"])) / CELL)
                    else:
                        i += 2

    def _try_building(self, road, here, ahead, side, spec):
        w, d = spec["size"]
        off = road["width"] / 2 + self.style["setback"] + d / 2 + CELL
        if abs(ahead[0] - here[0]) > abs(ahead[1] - here[1]):
            cx, cy, facing = here[0] + w / 2, here[1] + side * off, (0, -side)
        else:
            cx, cy, facing, w, d = here[0] + side * off, here[1] + w / 2, (-side, 0), d, w
        rect = (cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2)
        if min(rect) < 5 or max(rect) > SIZE - 5 or any(self.at(p) != FREE for p in self.block(*rect)):
            return False
        building = self._raise(spec["kind"], spec["look"], spec["door"], rect, facing)
        if self.rng.random() < 0.45:
            extra, away = self.rng.choice(self.recipe["openings"]["building"]), self.rng.choice([(facing[1], facing[0]), (-facing[1], -facing[0])])
            at = (cx + away[0] * (w / 2 + 1.6), cy + away[1] * (d / 2 + 1.6))
            if self.at(at) != BUILT:
                self.add("hatch", extra["kind"], extra["look"], [at], of=building["id"], opening=True, facing=(-away[0], -away[1]))
        return True

    def _fixed(self):
        for spec in self.recipe["fixed"]:
            for line in [f for f in self.features if f["cls"] == ("water" if spec["where"] == "water" else "road")]:
                for p, q in zip(line["samples"][5::1], line["samples"][6::1]):
                    if self.rng.random() < 0.02:
                        side = self.rng.choice([1, -1])
                        at = self._beside(p, q, side, line["width"] / 2 + 2)
                        if self.at(at) in (FREE, ROAD):
                            self.add("fixed", spec["kind"], spec["look"], [at])

    @staticmethod
    def _beside(p, q, side, off):
        run = math.dist(p, q) or 1
        return p[0] - (q[1] - p[1]) / run * off * side, p[1] + (q[0] - p[0]) / run * off * side

    def _openings(self):
        """The guarantee: wherever there is a road or a bank, somewhere to go is close by."""
        for line in [f for f in self.features if f["cls"] in ("road", "water")]:
            specs, step = self.recipe["openings"]["water" if line["cls"] == "water" else "road"], OPENING_EVERY // 6
            for i in range(2, len(line["samples"]) - 1, step):
                for attempt in range(8):
                    k = min(len(line["samples"]) - 2, i + attempt // 2)
                    side = 1 if (i // step + attempt) % 2 else -1
                    p, q = line["samples"][k], line["samples"][k + 1]
                    at, beyond = self._beside(p, q, side, line["width"] / 2 + 2.5), self._beside(p, q, side, line["width"] / 2 + 10)
                    if self.at(at) == FREE and self.at(beyond) in (FREE,):
                        spec = self.rng.choice(specs)
                        run = math.dist(at, beyond)
                        self.add("opening", spec["kind"], spec["look"], [at], opening=True, joins=line["id"], on=line["cls"],
                                 facing=((beyond[0] - at[0]) / run, (beyond[1] - at[1]) / run))
                        self.paint([at], YARD)
                        break

    def _landscape(self):
        for i in range(34):
            spec = self.rng.choice(self.recipe["landscape"])
            x, y, r = self.rng.uniform(0, SIZE), self.rng.uniform(0, SIZE), self.rng.uniform(35, 95)
            ground = [p for p in self.block(x - r, y - r, x + r, y + r) if math.dist(p, (x, y)) < r and self.at(p) == FREE]
            if len(ground) < 60:
                continue
            open_ground = [p for p in ground if all(self.at((p[0] + a * 9, p[1] + b * 9)) in (FREE, TALL) for a in (-1, 0, 1) for b in (-1, 0, 1))]
            if spec["blocks_sight"]:
                self.paint(open_ground, TALL)
            patch = self.add("landscape", spec["kind"], spec["look"], [(x, y)])
            patch["samples"] = (open_ground or ground)[::9]

    # --- Sight ---

    def looks_from(self, eye):
        """Marks what can be seen from a point: every cell with nothing solid in the way."""
        reach = self.recipe["sight"]
        for p in self.block(eye[0] - reach, eye[1] - reach, eye[0] + reach, eye[1] + reach):
            c = self.cell(p)
            if c is not None and not self.seen[c] and self.can_see(eye, p, reach):
                self.seen[c] = 1
        for f in self.features:
            if f["cls"] == "room" or "inside" in f:
                continue
            for i, s in enumerate(f["samples"]):
                if i not in f["seen_at"] and abs(s[0] - eye[0]) <= reach and abs(s[1] - eye[1]) <= reach and self.can_see(eye, s, reach):
                    f["seen_at"].add(i)

    def can_see(self, eye, p, reach=None):
        distance = math.dist(eye, p)
        if reach and distance > reach:
            return False
        steps, thick = int(distance / CELL), 0
        for i in range(1, steps - 1):
            v = self.at((eye[0] + (p[0] - eye[0]) * i / steps, eye[1] + (p[1] - eye[1]) * i / steps))
            thick += v == TALL
            if v == BUILT or thick > 4:
                return False
        return True

    def is_seen(self, p):
        c = self.cell(p)
        return c is not None and bool(self.seen[c])

    # --- Walking ---

    def walk(self, a, b, by_water=False, limit=420):
        """The way from a to within a few metres of b, keeping to the ground or to the water. None if there is none."""
        allowed = {WATER, BRIDGE} if by_water else STANDABLE
        start, goal = self._nearest(a, allowed), self._nearest(b, allowed)
        if start is None or goal is None:
            return None
        came, queue = {start: None}, deque([start])
        while queue and goal not in came:
            c = queue.popleft()
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                x, y = c[0] + dx, c[1] + dy
                if (x, y) in came or not (0 <= x < CELLS and 0 <= y < CELLS) or self.cells[y * CELLS + x] not in allowed:
                    continue
                if math.dist((x, y), start) * CELL > limit:
                    continue
                came[(x, y)] = c
                queue.append((x, y))
        if goal not in came:
            return None
        path, c = [], goal
        while c:
            path.append(((c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL))
            c = came[c]
        return path[::-1]

    def _nearest(self, p, allowed, reach=6):
        x, y = int(p[0] // CELL), int(p[1] // CELL)
        near = [(math.dist((x, y), (i, j)), (i, j)) for i in range(x - reach, x + reach + 1) for j in range(y - reach, y + reach + 1)
                if 0 <= i < CELLS and 0 <= j < CELLS and self.cells[j * CELLS + i] in allowed]
        return min(near)[1] if near else None

    # --- New places ---

    def room_beyond(self, opening):
        """The largest square of free, unseen surface behind an opening, in metres; 0 if there is none."""
        best = 0
        for size in range(6, 61, 6):
            if self._surface(opening["points"][0], opening["facing"], size, size) is None:
                break
            best = size
        return best

    def _surface(self, at, facing, length, width):
        """Cells for a place reaching out from an opening, or None if they are taken or already seen."""
        side, cells = (-facing[1], facing[0]), {}
        for i in range(1, int(length / CELL) + 1):
            for j in range(-int(width / CELL / 2), int(width / CELL / 2) + 1):
                p = (at[0] + facing[0] * i * CELL + side[0] * j * CELL, at[1] + facing[1] * i * CELL + side[1] * j * CELL)
                if self.at(p) not in (FREE, TALL):
                    return None
                cells[self.cell(p)] = p
        far = [p for p in cells.values() if math.dist(p, at) > 4]   # the threshold itself may be in view
        if not far or sum(map(self.is_seen, far)) / len(far) > MOST_OVER_SEEN:
            return None
        return list(cells.values())

    def out_of_sight(self, eye, heading):
        """Where a road or water that has been seen runs out of sight in a direction, with the way it runs. Or None."""
        want, best = HEADINGS[heading], None
        for f in self.features:
            if f["cls"] not in ("road", "water") or not f["seen_at"]:
                continue
            for i in range(1, len(f["samples"]) - 3):
                for step in (1, -1):
                    if i in f["seen_at"] and i + step not in f["seen_at"]:
                        p, q = f["samples"][i + step], f["samples"][min(len(f["samples"]) - 1, max(0, i + 3 * step))]
                        run, there = math.dist(p, q) or 1, math.dist(eye, p) or 1
                        turn = ((p[0] - eye[0]) * want[0] + (p[1] - eye[1]) * want[1]) / there
                        if turn > 0.7 and there < 400 and (best is None or there < best[0]):
                            best = (there, p, ((q[0] - p[0]) / run, (q[1] - p[1]) / run), f)
        return best and best[1:]

    def draw(self, wish, eye):
        """Draws a declared place. Returns (feature, notes) or (None, reason)."""
        source, level = str(wish.get("from", "")), wish.get("level")
        try:
            length, width = (max(2.0, min(80.0, float(v))) for v in wish["size"])
        except (KeyError, TypeError, ValueError):
            return None, "size must be [length, width] in metres"
        name, look = str(wish.get("name") or wish.get("kind") or "place")[:60], str(wish.get("look", ""))[:400]
        exit_to = self.by_id.get(wish.get("leads_to") or "")
        if wish.get("leads_to") and not exit_to:
            return None, f"{wish['leads_to']} is not on the map"

        if source.startswith("unseen:"):
            made, notes = self._draw_unseen(source.removeprefix("unseen:"), eye, length, width, name, look)
        else:
            made, notes = self._draw_from(self.by_id.get(source), source, level, length, width, name, look)
        if not made:
            return None, notes
        if exit_to:
            way_out, reason = self._way_out(exit_to, made)
            if not way_out:
                self._undo(made)
                return None, reason
            made["exits"].append(way_out)
            notes += f"; comes out at {way_out}"
        self._open_further(made)
        return made, notes

    def _open_further(self, made):
        """Every new place gets one more way on, whose far side is undecided."""
        rng, specs = random.Random(f"{self.seed}/{made['id']}"), self.recipe["openings"]
        if made["level"] == "surface":
            f, half = made["facing"], made["size"][0] / 2 - 2
            at = (made["points"][0][0] + f[0] * half, made["points"][0][1] + f[1] * half)
            spec = rng.choice(specs["road"])
            more = self.add("opening", spec["kind"], spec["look"], [at], opening=True, facing=f, on="road")
        else:
            spec = rng.choice(specs["building"])
            more = self.add("opening", spec["kind"], spec["look"], [made["points"][0]], opening=True, inside=made["id"], facing=made["facing"], on="place")
        made["exits"].append(more["id"])

    # Buildings hold only so much, and two cellars cannot share the same earth.
    FLOORS = 2

    def room_left(self, building):
        x0, y0, x1, y1 = building["rect"]
        area = (x1 - x0) * (y1 - y0)
        rooms = area if building.get("rooms") else 0
        return self.FLOORS * area - rooms - sum(f["size"][0] * f["size"][1] for f in self.features if f["cls"] == "place" and f.get("building") == building["id"])

    def root_building(self, opening):
        owner = self.by_id.get(opening.get("of") or opening.get("inside") or "")
        if owner and owner["cls"] == "place":
            return self.by_id.get(owner.get("building") or "")
        return owner

    def is_below(self, opening):
        owner = self.by_id.get(opening.get("inside") or "")
        return bool(owner and owner.get("level") == "below")

    def underground(self, opening, length, width):
        """A free rectangle of earth beside or beneath an opening, trying each direction, or None."""
        owner, (x, y), f = self.by_id.get(opening.get("inside") or ""), opening["points"][0], opening["facing"]
        taken = [p["rect"] for p in self.features if p["cls"] == "place" and p.get("level") == "below"]
        for d in (f, (-f[1], f[0]), (f[1], -f[0]), (-f[0], -f[1])):
            start = 0.0
            if owner and owner.get("rect"):            # begin at the wall of the passage it leaves
                x0, y0, x1, y1 = owner["rect"]
                start = abs(d[0]) * (x1 - x0) / 2 + abs(d[1]) * (y1 - y0) / 2 + 0.1
            cx, cy = x + d[0] * (start + length / 2), y + d[1] * (start + length / 2)
            hx, hy = (abs(d[0]) * length + abs(d[1]) * width) / 2, (abs(d[1]) * length + abs(d[0]) * width) / 2
            rect = (cx - hx, cy - hy, cx + hx, cy + hy)
            if min(rect) > 0 and max(rect) < SIZE and not any(rect[0] < t[2] and rect[2] > t[0] and rect[1] < t[3] and rect[3] > t[1] for t in taken):
                return rect, d
        return None

    def deepest(self, opening):
        """The largest square that fits underground from here."""
        return max((s for s in (6, 12, 20, 40, 80) if self.underground(opening, s, min(s, 20))), default=0)

    def back_yard(self, building, length, width):
        """Unseen free ground against one of a building's walls, with the way it faces, or None."""
        x0, y0, x1, y1 = building["rect"]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        for f, at in (((0, 1), (cx, y1)), ((0, -1), (cx, y0)), ((1, 0), (x1, cy)), ((-1, 0), (x0, cy))):
            cells = self._surface(at, f, length, width)
            if cells and not any(self.is_seen(p) for p in cells):
                return at, f, cells
        return None

    def _draw_from(self, opening, source, level, length, width, name, look):
        if not opening or not opening["opening"]:
            return None, f"{source!r} is not an unclaimed opening"
        if opening["claimed"]:
            return None, f"{source} already leads to {opening['claimed']}"
        building, extra, facing = self.root_building(opening), {}, opening["facing"]
        if level == "surface":
            if self.is_below(opening):
                return None, f"{source} is underground; use leads_to to come up at an opening"
            if building:
                found = self.back_yard(building, length, width)
                if not found:
                    return None, f"no unseen free ground of {length:.0f} by {width:.0f} m against {building['id']}"
                at, facing, cells = found
            else:
                at, cells = opening["points"][0], self._surface(opening["points"][0], facing, length, width)
                if cells is None:
                    return None, f"there is only {self.room_beyond(opening)} m of free, unseen ground beyond {source}"
            self.paint(cells, YARD, (FREE, TALL))
            middle = (at[0] + facing[0] * length / 2, at[1] + facing[1] * length / 2)
        elif level == "inside":
            if not building or self.is_below(opening):
                return None, f"{source} does not open into a building"
            left = self.room_left(building)
            if length * width > left + 1:
                return None, f"only {left:.0f} square metres are left inside {building['id']}"
            x0, y0, x1, y1 = building["rect"]
            middle, extra = ((x0 + x1) / 2, (y0 + y1) / 2), {"inside": building["id"], "building": building["id"]}
        elif level == "below":
            found = self.underground(opening, length, width)
            if not found:
                return None, f"no free earth of {length:.0f} by {width:.0f} m below {source}"
            rect, facing = found
            middle, extra = ((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2), {"inside": "below ground", "rect": rect}
        else:
            return None, "level must be surface, inside or below"
        made = self.add("place", name, look, [middle], level=level, size=[length, width], entrance=opening["id"], exits=[], facing=facing,
                        on=opening.get("on"), **extra)
        opening["claimed"] = made["id"]
        return made, f"drawn {level} behind {opening['id']}, {length:.0f} by {width:.0f} m"

    def _draw_unseen(self, heading, eye, length, width, name, look):
        if heading not in HEADINGS:
            return None, f"unseen: needs one of {', '.join(COMPASS)}"
        edge = self.out_of_sight(eye, heading)
        if not edge:
            return None, f"no road or water runs out of sight to the {heading}"
        at, run, line = edge
        for step in range(1, 25):
            p = (at[0] + run[0] * step * 9, at[1] + run[1] * step * 9)
            near = min(line["samples"], key=lambda s: math.dist(s, p))
            for side in (1, -1):
                facing = (-run[1] * side, run[0] * side)
                gate = (near[0] + facing[0] * (line["width"] / 2 + 3), near[1] + facing[1] * (line["width"] / 2 + 3))
                cells = None if self.is_seen(gate) else self._surface(gate, facing, length, width)
                if cells is not None:
                    self.paint(cells, YARD, (FREE, TALL))
                    middle = (gate[0] + facing[0] * length / 2, gate[1] + facing[1] * length / 2)
                    made = self.add("place", name, look, [middle], level="surface", size=[length, width], entrance=line["id"], exits=[line["id"]],
                                    facing=facing, on=line["cls"])
                    return made, f"drawn beside {line['id']}, {math.dist(eye, middle):.0f} m to the {bearing(eye, middle)}, out of sight"
        return None, f"no free ground of {length:.0f} by {width:.0f} m out of sight to the {heading}"

    def _way_out(self, target, made):
        """The opening named, or an unseen stretch of the road or water named. Returns (id, reason)."""
        far = min(math.dist(s, made["points"][0]) for s in target["samples"])
        reach = max(made["size"]) + 25
        if target["opening"]:
            if target["claimed"]:
                return None, f"{target['id']} already leads to {target['claimed']}"
            if far > reach:
                return None, f"{target['id']} is {far:.0f} m from {made['kind']}, too far for it to come out there"
            target["claimed"] = made["id"]
            return target["id"], ""
        if target["cls"] not in ("road", "water"):
            return None, f"leads_to must be an unclaimed opening, a road or a water, not {target['id']}"
        hidden = [s for i, s in enumerate(target["samples"]) if i not in target["seen_at"] and math.dist(s, made["points"][0]) < reach]
        if not hidden:
            return None, f"no part of {target['id']} near {made['kind']} is out of sight; name an unclaimed opening instead"
        spot = min(hidden, key=lambda s: math.dist(s, made["points"][0]))
        return self.add("opening", f"way out of {made['kind']}", "", [spot], facing=made["facing"], joins=target["id"])["id"], ""

    def _undo(self, made):
        self.features.remove(made)
        del self.by_id[made["id"]]
        opening = self.by_id.get(made["entrance"])
        if opening and opening["claimed"] == made["id"]:
            opening["claimed"] = False

    # --- What comes and goes ---

    def everyday(self, spot, day):
        """Small things about a spot today: worked out from the spot and the day, never stored."""
        rng = random.Random(f"{self.seed}/{spot}/{day}")
        return [rng.choice(self.recipe["everyday"])["kind"] for _ in range(3)], [rng.choice(self.recipe["people"])["kind"] for _ in range(rng.randint(0, 2))]
