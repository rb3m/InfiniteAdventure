"""Ask agy to dress every place in map.json, check the answers, write world.json.

agy only chooses from vocab.json. Anything outside it is dropped and reported,
and the map (not agy) owns archetypes, sizes and exits.

    python3 tools/dress.py worlds/<name>
"""
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OPPOSITE = {"N": "S", "S": "N", "E": "W", "W": "E"}


def exits_of(place_id, world_map):
    out = []
    for edge in world_map["edges"]:
        if edge["from"] == place_id:
            out.append({"side": edge["side"], "via": edge["via"], "to": edge["to"]})
        if edge["to"] == place_id:
            out.append({"side": OPPOSITE[edge["side"]], "via": edge["via"], "to": edge["from"]})
    return out


def prompt_for(place, names, world_map, vocab):
    words = vocab["settings"][world_map["setting"]]
    exits = "; ".join(f"{e['via']} on the {e['side']} side to {names[e['to']]}"
                      for e in exits_of(place["id"], world_map))
    return f"""You are a set dresser for a procedural 3D renderer. Do not use any tools.
Describe this place ONLY by choosing from the vocabulary. Never add people: the game tracks who is present.
Do not add props that merely repeat an exit. Anything you wanted but could not express goes in "missing".
Reply with ONLY a JSON object:
{{"ground":MATERIAL,"walls":MATERIAL,"wear":0.0-1.0,"wetness":0.0-1.0,
"light":{{"time":"{'|'.join(vocab['times'])}","fog":0.0-1.0,"colour":"#rrggbb"}},
"props":[{{"kind":KIND,"count":1,"zone":"{'|'.join(vocab['zones'])}","material":MATERIAL,"note":"what a visitor sees, under 15 words"}}],
"missing":[]}}
MATERIAL: {', '.join(words['materials'])}
KIND: {', '.join(words['kinds'])}
Use 7 to {vocab['limits']['props']} props, each count 1 to {vocab['limits']['count']}. It is {world_map['when']}.
WORLD: {world_map['world']}
PLACE: {place['name']} -- {place['summary']}
SHAPE: {place['archetype']} ({words['archetypes'][place['archetype']]}), {place['size'][0]} m east-west by {place['size'][1]} m north-south
EXITS (already built, do not change): {exits}"""


def unit(value, default):
    return min(1.0, max(0.0, float(value))) if isinstance(value, (int, float)) else default


def check(raw, words, vocab):
    """Proposed, never trusted: returns a clean spec and what was rejected."""
    rejected = []

    def pick(value, allowed, default):
        if value in allowed:
            return value
        rejected.append(f"{value!r} is not one of {allowed[0]}...")
        return default

    props = []
    for prop in raw.get("props", [])[:vocab["limits"]["props"]]:
        if prop.get("kind") not in words["kinds"]:
            rejected.append(f"prop {prop.get('kind')!r}")
            continue
        props.append({
            "kind": prop["kind"],
            "count": min(vocab["limits"]["count"], max(1, int(prop.get("count", 1)))),
            "zone": pick(prop.get("zone"), vocab["zones"], "scattered"),
            "material": pick(prop.get("material"), words["materials"], "timber"),
            "note": str(prop.get("note", ""))[:160],
        })
    light = raw.get("light", {})
    colour = str(light.get("colour", ""))
    is_hex = len(colour) == 7 and colour[0] == "#" and all(c in "0123456789abcdefABCDEF" for c in colour[1:])
    return {
        "ground": pick(raw.get("ground"), words["materials"], "mud"),
        "walls": pick(raw.get("walls"), words["materials"], "timber"),
        "wear": unit(raw.get("wear"), 0.5),
        "wetness": unit(raw.get("wetness"), 0.5),
        "light": {"time": pick(light.get("time"), vocab["times"], "dusk"),
                  "fog": unit(light.get("fog"), 0.5), "colour": colour if is_hex else "#8090a0"},
        "props": props,
        "missing": [str(m) for m in raw.get("missing", [])],
    }, rejected


def ask(prompt):
    with tempfile.TemporaryDirectory() as empty:
        result = subprocess.run(
            ["agy", "--sandbox", "--dangerously-skip-permissions", "--print-timeout", "120s",
             "--output-format", "json", "-p", prompt],
            cwd=empty, capture_output=True, text=True, timeout=150, stdin=subprocess.DEVNULL, check=True)
    response = json.loads(result.stdout)["response"]
    return json.loads(response[response.index("{"):response.rindex("}") + 1])


def main():
    folder = Path(sys.argv[1])
    world_map = json.loads((folder / "map.json").read_text())
    vocab = json.loads((ROOT / "vocab.json").read_text())
    words = vocab["settings"][world_map["setting"]]
    names = {place["id"]: place["name"] for place in world_map["places"]}

    def dress(place):
        spec, rejected = check(ask(prompt_for(place, names, world_map, vocab)), words, vocab)
        return {**place, **spec}, rejected

    with ThreadPoolExecutor() as pool:
        results = list(pool.map(dress, world_map["places"]))
    for place, rejected in results:
        print(place["name"], "| rejected:", rejected, "| missing:", place["missing"])
    world = {**world_map, "places": [place for place, _ in results]}
    (folder / "world.json").write_text(json.dumps(world, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
