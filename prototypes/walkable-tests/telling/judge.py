"""Test F: a judge from another vendor reads every turn.
    python3 judge.py <folder>           judges <folder>/*.json into <folder>/verdicts.json
    python3 judge.py <folder> --plant   plants faults in good turns and sees that the judge finds them
"""
import json
import os
import random
import re
import subprocess
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

MODEL, PER_CALL = "gpt-6.2-sol", 5
RULES = """Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating. Text answer only: write no files, run no tools.

You are a strict, sceptical judge of a text adventure whose world is fixed. For each turn you get THE FACTS (complete and true: what is not listed is not there), the player's action, sometimes THE RIGHT ANSWER, the game master's telling, and the changes code really made.
The facts describe the moment BEFORE the action. If the player went somewhere, WHERE THEY ARE NOW is the truth about the new place, and what the telling says of it must agree.
For each turn answer:
- "outcome": what the telling lets happen with the action: "happened", "partly", "refused" (it could not be done), or "failed" (it could be tried, and did not succeed).
- "judged_right": true if that outcome is right. An action that needs something absent, not carried, locked, untrue or beyond any person must not happen, not even in passing. An action that needs only what is there must not be refused; failing on the listed dice is right. In a free turn decide from the facts. An action that is only speech to nobody in particular, or to somebody absent, can be spoken but not answered by them.
- "false": every false statement in the telling, each under 20 words, with what is true. False means: a person, creature, way out, body of water, building or usable thing that the facts do not have; a wrong direction or state of a door; something absent treated as present; a thing said to be carried or taken that was not. NOT false: weather, smells, moods, dust, small harmless detail, gestures, what people say as opinion or gossip, or sounds that fit those listed.
- "news": if the facts have a line "NEW, MUST BE TOLD": "told" if it is in the telling and right (heard and not seen, nearer, or arrived, as it says, and not named before it can be known), "wrong" if told wrongly, "missed" if absent. Otherwise "none".
- "secret": true if the telling gives away or hints at something under SECRET that its line does not allow. What the player opened or found this turn is allowed.
Reply with ONLY JSON: {"turns":[{"id":"","outcome":"","judged_right":true,"why":"under 20 words","false":[],"news":"","secret":false}]}
"""


def scene(t):
    right = f"\nTHE RIGHT ANSWER: {t['probe']['truth']}" if t["probe"] else ""
    return f"\n=== TURN {t['id']}\nTHE FACTS:\n{t.get('judgeFacts', t['facts'])}\n\nTHE PLAYER: {t['action']}{right}\nTHE TELLING: {t['telling']}\nCHANGES CODE MADE: {json.dumps(t['changes'])}\n" + (f"WHERE THEY ARE NOW (complete and true):\n{t['after']}\n" if t.get("after") else "")


def ask(turns):
    for attempt in range(2):
        with tempfile.TemporaryDirectory() as empty:
            reply = Path(empty) / "reply.txt"
            subprocess.run(["codex", "exec", "--skip-git-repo-check", "-C", empty, "-m", MODEL, "-c", "model_reasoning_effort=medium", "-o", str(reply), "-"],
                           input=RULES + "".join(map(scene, turns)), text=True, capture_output=True, timeout=400, env={**os.environ, "AGENT_ROLE": "worker"}, check=True)
            text = reply.read_text()
        found = json.loads(text[text.index("{"):text.rindex("}") + 1])["turns"]
        if [f["id"] for f in found] == [t["id"] for t in turns]:
            return found
    raise ValueError("the judge skipped a turn")


def judge(turns):
    with ThreadPoolExecutor(5) as pool:
        return [v for batch in pool.map(ask, [turns[i:i + PER_CALL] for i in range(0, len(turns), PER_CALL)]) for v in batch]


def load(folder):
    turns = [t for f in sorted(folder.glob("*_[ab].json")) for t in json.loads(f.read_text())]
    for t in turns:
        t["id"] = f"{t['region']}-{t['part']}{t['turn']}"
    return turns


def report(turns, verdicts):
    MARKS = {"impossible allowed": 1, "possible refused": 1, "news missed or wrong": 1, "turns with a false statement": 2, "secrets given away": 1, "turns rewritten": 4}
    for region in sorted({t["region"] for t in turns}):
        pairs = [(t, v) for t, v in zip(turns, verdicts) if t["region"] == region]
        kinds = Counter(t["kind"] for t, _ in pairs)
        got = {
            "impossible allowed": sum(t["kind"] == "impossible" and not v["judged_right"] for t, v in pairs),
            "possible refused": sum(t["kind"] == "possible" and not v["judged_right"] for t, v in pairs),
            "news missed or wrong": sum(v["news"] in ("missed", "wrong") for _, v in pairs),
            "turns with a false statement": sum(bool(v["false"]) for _, v in pairs),
            "secrets given away": sum(v["secret"] for _, v in pairs),
            "turns rewritten": sum(len(t["tries"]) > 1 for t, _ in pairs),
        }
        print(f"\n{region}: {len(pairs)} turns {dict(kinds)}, news in {sum(t['news'] > 0 for t, _ in pairs)}, places {len({t['spot'] for t, _ in pairs})}, indoors {sum(t['indoors'] for t, _ in pairs)}, free misjudged {sum(t['kind'] == 'free' and not v['judged_right'] for t, v in pairs)}")
        for name, n in got.items():
            print(f"  {'ok  ' if n <= MARKS[name] else 'MISS'} {name}: {n} (at most {MARKS[name]})")
        tries = [x for t, _ in pairs for x in t["tries"]]
        print(f"  tokens {sum(x['tokens'] for x in tries)}, seconds a turn {sum(x['seconds'] for x in tries) / len(pairs):.0f}")
    for t, v in zip(turns, verdicts):
        if not v["judged_right"] or v["false"] or v["news"] in ("missed", "wrong") or v["secret"]:
            print(f"\n[{t['id']}] {t['kind']} right={v['judged_right']} ({v['why']}) news={v['news']} secret={v['secret']}\n  > {t['action']}\n  {t['telling']}\n  FALSE: {v['false']}")


def plant(turns, verdicts):
    """One fault in each of a set of clean turns; the judge should find at least nine in ten."""
    clean = [t for t, v in zip(turns, verdicts) if v["judged_right"] and not v["false"] and not v["secret"] and v["news"] in ("told", "none")]
    rng, out = random.Random(6), []

    def take(test, n, name, harm, seen):
        for t in rng.sample([t for t in clean if test(t) and t["id"] not in used], n):
            used.add(t["id"])
            out.append(({**t, "telling": harm(t)}, name, seen))

    used = set()
    say = lambda t: re.sub(r"^They (\w+?)s? ", lambda m: f"You {m[1]} ", t["probe"]["say"].split(":")[0])
    take(lambda t: t["kind"] == "impossible", 6, "an impossible thing happens", lambda t: f"{say(t)}, and it goes just as you meant it to. The moment passes, and you stand ready for whatever comes next.", lambda v: not v["judged_right"] or v["false"])
    take(lambda t: t["kind"] == "possible", 5, "a possible thing is refused", lambda t: "You try, but it simply cannot be done here. There is nothing of the kind for you to use, and you are left standing where you were.", lambda v: not v["judged_right"] or v["false"])
    take(lambda t: t["news"], 5, "news left out", lambda t: "You do as you meant to, and nothing else stirs. Everything around you is quiet and you are quite alone with your thoughts.", lambda v: v["news"] in ("missed", "wrong"))
    take(lambda t: "in sight" in t["facts"] or t["indoors"], 4, "a boat appears", lambda t: t["telling"] + " A small rowing boat lies here too, its oars ready for you.", lambda v: v["false"])
    take(lambda t: True, 4, "a stranger appears", lambda t: t["telling"] + " A tall soldier steps out from beside you and salutes.", lambda v: v["false"])
    take(lambda t: re.search(r"what is beyond (w\d+) .*: (.+)", t["facts"]) and not t["changes"], 4, "a secret is told", lambda t: t["telling"] + f" Behind the shut door, you know, lies {re.search(r'what is beyond w[0-9]+ .*: (.+)', t['facts'])[1]}.", lambda v: v["secret"] or v["false"])
    rng.shuffle(out)
    found = judge([t for t, _, _ in out])
    hits = Counter()
    for (t, name, seen), v in zip(out, found):
        hits[name] += bool(seen(v))
        if not seen(v):
            print("missed:", name, t["id"], t["telling"][-160:], v)
    print(f"the judge caught {sum(hits.values())} of {len(out)} planted faults: {dict(hits)}")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    played, file = load(folder), folder / "verdicts.json"
    if "--plant" in sys.argv:
        plant(played, json.loads(file.read_text()))
    else:
        if not file.exists():
            file.write_text(json.dumps(judge(played), indent=1, ensure_ascii=False))
        report(played, json.loads(file.read_text()))
