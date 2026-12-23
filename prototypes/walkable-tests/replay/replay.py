"""Test A: place each arrival of a real story onto ground that was drawn before it. See PROTOCOL.md.

    python3 replay.py <world.json> <turns.json> <out.json> <model>
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from agy import ask_json  # noqa: E402

SIGHT, REACH, START = 100, 60, (751, 750)
MOST_OVER_SEEN = 0.10


def along(points, step=5):
    out = [tuple(points[0])]
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        n = max(1, math.ceil(math.dist((x0, y0), (x1, y1)) / step))
        out += [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) for i in range(1, n + 1)]
    return out


def samples(feature):
    points = feature["points"]
    return along(points + points[:1] if feature["shape"] == "area" and len(points) > 2 else points)


def nearest(point, points):
    return min(math.dist(point, p) for p in points)


class Ground:
    def __init__(self, features):
        self.features = [dict(f, claimed=False) for f in features]
        self.trail = [START]            # everywhere the player has been
        self.indoors = {f["id"] for f in features if "nook" in f["id"]}

    def find(self, name):
        return next((f for f in self.features if f["id"] == name), None)

    def is_seen(self, point):
        return nearest(point, self.trail) <= SIGHT

    def view(self, feature):
        """What the player has seen of a feature, or None."""
        if feature["level"] == "inside" and feature["id"] not in self.indoors:
            return None
        parts = samples(feature)
        seen = [p for p in parts if self.is_seen(p)]
        return None if not seen else {
            "all": len(seen) == len(parts), "points": [[round(x), round(y)] for x, y in seen[::max(1, len(seen) // 6)]]}

    def describe(self):
        here, seen, ahead = self.trail[-1], [], []
        for f in self.features:
            distance = nearest(here, samples(f))
            base = f"{f['id']} | {f['kind']}{' "' + f['name'] + '"' if f.get('name') else ''} | {f['level']}, {f.get('width', '?')} m wide, height {f.get('height', 0)}"
            view = self.view(f)
            if view and distance < 700:
                extent = f"seen at {view['points']}" + ("" if view["all"] else f"; runs on out of sight, full line {f['points']}")
                opening = " | UNCLAIMED OPENING" if f.get("opening") and not f["claimed"] else ""
                seen.append((distance, f"- {base} | {f['look']} | joins {f.get('joins', [])} | {extent}{opening}"))
            elif not view and distance < 900:
                ahead.append((distance, f"- {base} | {f['look']} | {f['points']}"))
        return "\n".join(l for _, l in sorted(seen)), "\n".join(l for _, l in sorted(ahead))

    def complaints(self, plan):
        """Geometry the placer may not get wrong, whatever it claims."""
        out, anchor = [], self.find(plan.get("anchor", ""))
        route = plan.get("route") or []
        if len(route) < 1 or math.dist(route[0], self.trail[-1]) > REACH:
            out.append(f"route must start where the player is, near {[round(v) for v in self.trail[-1]]}")
        if plan["method"] in ("existing", "opening") and not anchor:
            out.append(f"anchor {plan.get('anchor')!r} does not exist")
        if plan["method"] == "opening" and anchor:
            if not anchor.get("opening") or anchor["claimed"]:
                out.append(f"{anchor['id']} is not an unclaimed opening")
            elif route and nearest(anchor["points"][0], along(route)) > REACH:
                out.append(f"{anchor['id']} is not on the route")
        for new in plan.get("new_features", []):
            if self.find(new["id"]):
                out.append(f"{new['id']} already exists")
            if new["level"] in ("below", "inside"):
                if plan["method"] == "unseen" and self.is_seen(new["points"][0]):
                    out.append(f"{new['id']} is under or inside seen ground but claims no opening")
                continue
            parts = [p for p in samples(new) if not anchor or nearest(p, samples(anchor)) > 10]
            over = sum(self.is_seen(p) for p in parts) / max(1, len(parts))
            if over > MOST_OVER_SEEN:
                out.append(f"{new['id']} would put something new on ground already seen ({over:.0%} of it)")
        return out

    def accept(self, plan):
        for new in plan.get("new_features", []):
            self.features.append({"opening": False, "joins": [], "width": 2, "height": 0, **new, "claimed": False})
        anchor = self.find(plan.get("anchor", ""))
        if plan["method"] == "opening":
            anchor["claimed"] = True
        self.trail += along(plan["route"], 10)
        self.indoors |= {i for i in [plan.get("anchor"), *plan.get("inside", [])] if i}


def prompt(ground, turns, turn, previous, complaints):
    seen, ahead = ground.describe()
    story = "\n".join(f"{t['n']}. {t['summary']}" for t in turns if t["n"] < turn["n"])
    location = json.loads(turn["loc"])
    again = f"\nYOUR LAST ANSWER BROKE THESE RULES. Fix them:\n" + "\n".join(f"- {c}" for c in complaints) if complaints else ""
    return f"""A story is being fitted to ground that already exists. The player has reached a new place. Decide where it is.
Coordinates are metres; x runs west to east, y runs south to north. The player is at {[round(v) for v in ground.trail[-1]]}, in {previous}.

ALREADY SEEN by the player. Fixed for ever: nothing here may move, change, vanish or gain a feature it lacked.
{seen}

ON THE MAP BUT NEVER SEEN. Use it as it is, or ignore it. Smaller things here may be redrawn; roads and main water may not.
{ahead}

THE STORY SO FAR
{story}

THIS TURN (the original telling, written without this map). The player: {turn['player_input'] or '(the story begins)'}
{turn['narration']}

THE NEW PLACE: {location['name']} -- {location.get('summary', '')}
{again}
Choose the best of:
- "existing": something on the map already does this job. Prefer it when it is true.
- "opening": claim one UNCLAIMED OPENING; what lies beyond it is yours to decide.
- "unseen": put it on ground nobody has seen.
The way there must suit how they travel: a boat needs unbroken water, and a tunnel needs a mouth.
Keep what happens in this turn. Change the telling only where the ground requires it, and say so honestly.
Reply with ONLY JSON:
{{"method":"existing|opening|unseen","anchor":"id it is, or grows from, or empty","route":[[x,y],...from the player to the new place, 2 to 8 points],"travels_along":["ids"],"inside":["ids of rooms entered"],
"new_features":[{{"id":"","kind":"","name":"","shape":"point|line|area","points":[[x,y]],"width":0,"level":"ground|inside|below|above","height":0,"look":""}}],
"changes_to_telling":["each detail of the original that is no longer true, and what is true instead"],"conflicts":["anything already seen that this contradicts"],"why":"one sentence"}}"""


def main():
    world, turns, out, model = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text()), Path(sys.argv[3]), sys.argv[4]
    ground = Ground(json.loads(world.read_text())["features"])
    met, previous, results = set(), "", []
    for turn in turns:
        location = json.loads(turn["loc"]) if turn["loc"] else {}
        if not location.get("id") or location["id"] in met:
            continue
        met.add(location["id"])
        if not results and not previous:
            previous = location["name"]
            continue
        before, complaints, tries = ground.describe()[0], [], []
        for _ in range(2):
            plan, usage, seconds = ask_json(model, prompt(ground, turns, turn, previous, complaints))
            complaints = ground.complaints(plan)
            tries.append({"seconds": round(seconds, 1), "tokens": usage["totalTokenCount"], "complaints": complaints})
            if not complaints:
                break
        ground.accept(plan)
        results.append({"turn": turn["n"], "place": location["name"], "ok": not complaints, "plan": plan, "tries": tries,
                        "seen_before": before, "input": turn["player_input"], "narration": turn["narration"]})
        out.write_text(json.dumps(results, indent=1, ensure_ascii=False))
        print(turn["n"], location["name"], "|", plan["method"], plan.get("anchor"), "|", tries, flush=True)
        previous = location["name"]


if __name__ == "__main__":
    main()
