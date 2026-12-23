"""Ask agy to draw the map: what kind of place each one is, how big, and what leads where.

    python3 tools/survey.py worlds/<name>     # reads campaign.json, writes map.json

agy proposes; `check` clamps sizes and refuses a map that does not hang together.
"""
import json
import sys
from pathlib import Path

from dress import ROOT, ask

SIDES, VIAS = "NESW", ("door", "gap", "water", "steps", "hatch")
# Narrowest and widest a kind of place may be across its short side, and its longest run.
SIZES = {"street": (5, 18, 45), "quay": (4, 7, 30), "alcove": (4, 8, 8), "flue": (1.6, 3, 30)}


def prompt_for(campaign, vocab):
    kinds = "\n".join(f"{name}: {what}" for name, what in vocab["settings"][campaign["setting"]]["archetypes"].items())
    places = "\n".join(f"{p['id']} | {p['name']} | {p['summary']}" for p in campaign["places"])
    people = "\n".join(f"{p['id']} | {p['name']} | {p['note']}" for p in campaign["people"])
    turns = "\n".join(f"{t['n']}. {t['summary']}" for t in campaign["turns"])
    return f"""You are a surveyor for a 3D game. Do not use any tools. Draw a walkable map of these places, visited in this order.
Reply with ONLY JSON: {{"places":[{{"id":"","archetype":"","size":[east_west_m,north_south_m],"level":"upper|lower"}}],
"edges":[{{"from":"","to":"","side":"N|E|S|W","via":"{'|'.join(VIAS)}","why":""}}],
"looks":[{{"id":"person id","build":0.8-1.3,"height":1.5-1.95,"coat":"#rrggbb","hat":"{'|'.join(vocab['hats'])}"}}]}}
ARCHETYPES:
{kinds}
RULES: exactly one edge into every place except the first; "from" comes earlier in the list; long thin places run along their long side;
"side" is the side of "from" that "to" lies beyond; use steps whenever the level changes.
PLACES
{places}
PEOPLE
{people}
TURNS
{turns}"""


def check(raw, campaign, vocab):
    archetypes = vocab["settings"][campaign["setting"]]["archetypes"]
    drawn = {p["id"]: p for p in raw["places"]}
    looks = {look["id"]: look for look in raw.get("looks", [])}
    places, edges = [], []
    for place in campaign["places"]:
        sketch = drawn[place["id"]]
        if sketch["archetype"] not in archetypes:
            raise ValueError(f"{place['id']}: unknown archetype {sketch['archetype']!r}")
        low, high, longest = SIZES[sketch["archetype"]]
        w, d = (float(v) for v in sketch["size"])
        fit = lambda v, is_short: min(high, max(low, v)) if is_short else min(longest, max(low, v))
        places.append({**place, "archetype": sketch["archetype"], "size": [fit(w, w <= d), fit(d, d < w)],
                       "level": "upper" if sketch.get("level") == "upper" else "lower",
                       "people": [{"name": p["name"], "note": p["note"], "look": dress_person(looks.get(p["id"], {}), vocab)}
                                  for p in campaign["people"] if p["place"] == place["id"]]})
    level = {p["id"]: p["level"] for p in places}
    for i, place in enumerate(places[1:], start=1):
        into = [e for e in raw["edges"] if e["to"] == place["id"]]
        earlier = {p["id"] for p in places[:i]}
        if len(into) != 1 or into[0]["from"] not in earlier or into[0]["side"] not in SIDES:
            raise ValueError(f"{place['id']}: needs one way in, from an earlier place")
        edge = into[0]
        changes = level[edge["from"]] != level[edge["to"]]
        via = "steps" if changes else edge["via"] if edge["via"] in VIAS else "gap"
        edges.append({"from": edge["from"], "to": edge["to"], "side": edge["side"], "via": via, "why": edge.get("why", "")})
    return places, edges


def dress_person(look, vocab):
    coat = str(look.get("coat", ""))
    return {"build": min(1.3, max(0.8, float(look.get("build", 1)))), "height": min(1.95, max(1.5, float(look.get("height", 1.7)))),
            "coat": coat if len(coat) == 7 and coat[0] == "#" else "#444444",
            "hat": look.get("hat") if look.get("hat") in vocab["hats"] else "brim"}


def main():
    folder = Path(sys.argv[1])
    campaign = json.loads((folder / "campaign.json").read_text())
    vocab = json.loads((ROOT / "vocab.json").read_text())
    places, edges = check(ask(prompt_for(campaign, vocab)), campaign, vocab)
    kept = {k: v for k, v in campaign.items() if k not in ("turns", "people", "places")}
    (folder / "map.json").write_text(json.dumps({**kept, "places": places, "edges": edges}, indent=1, ensure_ascii=False) + "\n")
    for place in places:
        print(place["name"], place["archetype"], place["size"], place["level"])
    for edge in edges:
        print(" ", edge["from"], edge["side"], edge["via"], edge["to"])


if __name__ == "__main__":
    main()
