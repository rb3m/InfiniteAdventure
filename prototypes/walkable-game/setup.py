"""Asks agy, once, for the factions and the villagers' looks, and refuses what the world cannot hold.

    python3 setup.py        writes data/alderweir.json
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).parent
TESTS = HERE.parent / "walkable-tests"
sys.path.insert(0, str(TESTS))
from agy import ask_json  # noqa: E402

RECIPE, LIFE = (json.loads((TESTS / "telling" / f"forest.{n}.json").read_text()) for n in ("recipe", "life"))
PEOPLE = [p | {"ground": ground} for ground, group in LIFE["people"].items() for p in group]
KINDS = {b["kind"]: ground for ground, k in RECIPE["kinds"].items() for b in k["buildings"]}
ONE_OF = {b["kind"] for k in RECIPE["kinds"].values() for b in k["buildings"] if b["how_many"] == "one"}
GOALS = {"hold": "take control of one building", "find": "find one small hidden thing", "oust": "drive one person out",
         "grow": "grow rich from one building"}

PROMPT = f"""You are filling in data for a village adventure. Do not use tools. Invent no places.
REGION: {RECIPE['region']['sentence']} The town is {RECIPE['kinds']['town']['name']}.
THE PLAYER: {LIFE['player']['who']} So everybody cares which side of the new line they end up on.
BUILDINGS, one of each: {', '.join(sorted(ONE_OF))}. Others: {', '.join(sorted(set(KINDS) - ONE_OF))}.
PEOPLE: {'; '.join(f"{p['name']}, {p['role']}, {p['ground']}" for p in PEOPLE)}

1. FOUR FACTIONS, one for each goal: {'; '.join(f'{k} = {v}' for k, v in GOALS.items())}. Small-village scale: guilds, kin, a vestry,
poachers. Petty, human, a little funny, with reasons one could sympathise with. No magic, no villains. Each has 2 or 3 members from the
people above; nobody is in two; at least 4 people are in none. The person to be ousted is in another faction or in none.
Targets are buildings from the one-of-each list, all different.
2. THE LOOKS OF ALL {len(PEOPLE)} PEOPLE. All are adults. Two garments each, visible from the chest up, with colours, fitting their work.
JSON only:
{{"factions":[{{"goal":"hold|find|oust|grow","name":"with 'the'","members":["names"],"target":"a building kind, or for find the thing (a small object, with its article), or for oust a person's name",
"why":"why they want it, under 20 words","enemy":"another faction's name","grudge":"under 15 words","survey":"what they want the surveyor to draw or leave out, under 20 words","sign":"a mark they leave behind, a small physical thing, under 8 words"}}],
"people":[{{"name":"","sex":"man|woman","age":"young|middle|old","wears":["",""],"coat":"#rrggbb","hat":null,"home":"a building kind where they live","work":"a building kind where they spend the day","evenings_at_inn":true,"wants":"a private everyday wish, under 12 words"}}]}}
"hat" is null, "scarf", "brim" or "cap", and must match a garment."""


def faults(data):
    names, found = {p["name"] for p in PEOPLE}, []
    factions, people = data["factions"], data["people"]
    if sorted(f["goal"] for f in factions) != sorted(GOALS):
        found.append("one faction per goal")
    members = [m for f in factions for m in f["members"]]
    if len(members) != len(set(members)) or not set(members) <= names or len(names) - len(members) < 4:
        found.append("members")
    titles = {f["name"] for f in factions}
    targets = []
    for f in factions:
        if f["enemy"] not in titles - {f["name"]}:
            found.append(f"enemy of {f['name']}")
        if f["goal"] in ("hold", "grow"):
            targets.append(f["target"])
            if f["target"] not in ONE_OF:
                found.append(f"target of {f['name']}")
        if f["goal"] == "oust" and (f["target"] not in names or f["target"] in f["members"]):
            found.append(f"target of {f['name']}")
        if not 2 <= len(f["members"]) <= 3:
            found.append(f"size of {f['name']}")
    if len(targets) != len(set(targets)):
        found.append("shared target")
    if {p["name"] for p in people} != names:
        found.append("people")
    for p in people:
        if p["home"] not in KINDS or p["work"] not in KINDS or p["sex"] not in ("man", "woman") or p["age"] not in ("young", "middle", "old"):
            found.append(f"looks of {p['name']}")
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", p["coat"]) or p["hat"] not in (None, "scarf", "brim", "cap") or len(p["wears"]) != 2:
            found.append(f"clothes of {p['name']}")
    return found


def main():
    for _ in range(3):
        data, usage, seconds = ask_json("gemini-4-neon", PROMPT)
        found = faults(data)
        print(f"{seconds:.0f} s, {usage['totalTokenCount']} tokens, faults: {found}")
        if not found:
            break
    else:
        sys.exit("no usable answer")
    looks = {p["name"]: p for p in data["people"]}
    data["people"] = [p | looks[p["name"]] for p in PEOPLE]
    (HERE / "data" / "alderweir.json").write_text(json.dumps(data, indent=1))
    for f in data["factions"]:
        print(json.dumps(f))


main()
