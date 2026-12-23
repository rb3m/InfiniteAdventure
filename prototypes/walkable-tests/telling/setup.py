"""One-off agy calls for test F.  python3 setup.py recipe <out>  |  python3 setup.py life <recipe.json> <out>"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "world")]
from agy import ask_json  # noqa: E402
from make_recipe import PROMPT  # noqa: E402

FOREST = PROMPT[PROMPT.index("THE REGION"):PROMPT.index("You describe KINDS")]
VALLEY = """THE REGION, in the author's words: a soot-black gaslamp valley. A canalised brook runs between slag banks, brick terraces crowd round a pumping station, allotments and sheds feed them, and derelict plantation woods close in. Industrial, slightly uncanny, nineteenth century, grounded.
The four keys are slots, not names: "town" is the dense settlement, "farmland" is worked ground, "forest" is dense wild ground, "heath" is open wild ground. Fit each to this region.

"""
NOTES = """
Two more things: add "near_water": true to any building or open place that must stand by the water; and in "doors" add "no_lock": [every door kind you listed that could not be locked, such as a curtain]."""

LIFE = """You are filling in the people and passing things of a region in a text adventure. Do not use any tools.
THE REGION: %s
ITS GROUND: %s
Reply with ONLY JSON:
{"player":{"name":"","who":"one sentence: who they are and why they are here","carries":["4 small plain things, one of them a light"]},
"people":{"town":[6 {"name":"","role":"","manner":"under 8 words"}],"farmland":[3],"forest":[3],"heath":[3]},
"loose":{"indoors":[12 small things one hand can carry],"outdoors":[10 small things one hand can carry]},
"weather":[4 {"sky":"under 10 words","feel":"how it feels on the skin, under 10 words"}],
"sounds":{"town":[4 faint everyday sounds],"farmland":[4],"forest":[4],"heath":[4]},
"coming":{"wild":[4 {"what":"some creature or person who might come along","heard":"what is heard while they are out of sight","manner":"what they do on arriving, if left alone"}],"settled":[4 of the same]},
"absent":[10 {"thing":"something a player might wrongly assume is at hand, such as a boat or a horse","use":"I ... (what they would say they do with it, as a flat statement)"}],
"not_carried":[8 {"thing":"something they do not carry, such as a sword","use":"I ... (the same)"}]}
Nothing in "absent" or "not_carried" may be the same as, or part of, anything else you list or anything in the ground above."""

if __name__ == "__main__":
    if sys.argv[1] == "recipe":
        prompt, out = PROMPT.replace(FOREST, VALLEY) + NOTES, sys.argv[2]
    else:
        recipe, out = json.loads(Path(sys.argv[2]).read_text()), sys.argv[3]
        ground = "; ".join(f"{k['name']}: {', '.join(b['kind'] for b in k['buildings'] + k['open'])}" for k in recipe["kinds"].values())
        prompt = LIFE % (recipe["region"]["sentence"], ground)
    answer, usage, seconds = ask_json("gemini-4-neon", prompt)
    Path(out).write_text(json.dumps(answer, indent=1, ensure_ascii=False))
    print(out, usage, round(seconds), "s")
