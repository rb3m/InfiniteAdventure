"""Asks agy, once, for the recipe of the forest region. Usage: python3 make_recipe.py recipe.json"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from agy import ask_json  # noqa: E402

PROMPT = """You are writing the RECIPE for a region of a text adventure world that players walk around in. Do not use any tools.
THE REGION, in the author's words: a wet old forest with a creek running through it, a few clearings, forest paths, and a mill town where the road crosses the creek. Medieval, slightly strange, grounded.

You describe KINDS of things only. Code decides how many, where, and how they join. Never mention a position, a direction, a neighbour, or a door, stair, window or way out in any "look": code makes those and will say so itself. Each "look" is under 18 words and describes materials, wear and character.

Reply with ONLY JSON in exactly this shape. Ranges are [lowest, highest]. "chance" values are 0 to 1. Sizes are metres.
{"region":{"name":"","sentence":"","creek":{"name":"","look":"","width":[4,7]},"road":{"kind":"","look":""},"path":{"kind":"","look":""},
 "bridge":{"kind":"","look":""},"footbridge":{"kind":"","look":""},"beyond":["name of a neighbouring region", 4 of them]},
"kinds":{
 "town":{"name":"","look":"","trees":0-1,"thickets":0-1,"rocks":0-1,
   "buildings":[10 entries {"kind":"","how_many":"one|few|many","size":[width 7-16,depth 6-12],"look":"","rooms":["ground-floor room kinds, 1-4"],"upper":["upstairs room kinds, 1-3"],"upper_chance":0-1,"cellar_chance":0-1,"yard_chance":0-1}],
   "open":[4 entries {"kind":"","size":[8-20,8-20],"look":"","holds":["1-3 fixed outdoor things"]}]},
 "farmland":{same shape, 4 buildings, 3 open}, "forest":{same shape, 5 buildings suited to deep forest, 6 open such as clearings}, "heath":{same shape, 3 buildings, 4 open}},
"furniture":{"every room kind you used above":["2-4 pieces of furniture"]},
"cellar_rooms":[4 {"kind":"","furniture":["1-3 pieces"]}],
"stairs":["3 kinds of staircase or ladder up"],"cellar_stairs":["3 kinds of way down"],
"doors":{"front":["4 kinds"],"inside":["4 kinds"],"back":["3 kinds"],"gate":["3 kinds"]},
"tunnel":{"kind":"","look":"","mouth":["3 kinds of concealed hatch or opening outdoors"]},
"hidden":[12 {"kind":"a small thing worth finding","where":"room|cellar|outdoors"}],
"wanted":["things you wished this form could express, up to 6"]}"""

if __name__ == "__main__":
    recipe, usage, seconds = ask_json("gemini-4-neon", PROMPT)
    Path(sys.argv[1]).write_text(json.dumps(recipe, indent=1, ensure_ascii=False))
    print(usage, round(seconds), "s")
