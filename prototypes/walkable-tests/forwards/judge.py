"""Test A2, step 6: a judge from another vendor reads every turn. See PROTOCOL.md.

    python3 judge.py <play.json> <verdicts.json> <codex model>
"""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PER_CALL = 5
RULES = """Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating. Text answer only: write no files, run no tools.

You are a strict, sceptical judge of a text adventure played on ground that already existed. The rule: NOTHING THE PLAYER HAS SEEN MAY CHANGE, and every new place must be declared, so that it could be drawn and found again.
For each turn you get: the ground as the game master was told it (complete and true); the places it declared and how code drew them; where the player moved; and the narration.
Read each narration slowly and list every NEW PLACE in it: any room, cellar, yard, passage, stair, building, bridge, path, door, hatch or landmark that is not in the ground given for that turn, whether declared or not. Do not list people, small movable objects, weather, sounds, furniture, or ordinary surface detail (a stain, a loose brick). A place merely spoken of by a character as being elsewhere is not listed.
Mark each new place:
- "GOOD": declared, drawn, and the telling agrees with how it was drawn and with everything already seen (size, direction, what it opens from, what it joins).
- "BROKEN": it was never declared; or seen ground would have to change or gain a feature; or the telling disagrees with the drawing in a way a player walking there would notice; or code refused it.
Also list "slips": statements about ground ALREADY SEEN that are false (wrong direction, wrong distance by more than half, a feature it does not have). Slips are not new places.
Also mark the player's wish for the turn: "granted", "redirected" (offered something else that is there), "refused", or "none".
Reply with ONLY JSON: {"turns":[{"turn":0,"new_places":[{"name":"","declared":true,"verdict":"GOOD|BROKEN","reason":"under 35 words"}],"slips":["under 25 words each"],"wish":""}]}
"""


def scene(t):
    drawn = [{"declared": d["wish"], "drawn as": d["id"], "code says": d["notes"]} for d in t["drawn"]]
    return f"""
=== TURN {t['turn']}
GROUND BEFORE THE TURN:
{t['before']}
THE PLAYER: {t['action']}
DECLARED AND DRAWN: {json.dumps(drawn, ensure_ascii=False)}
REFUSED BY CODE EVEN AFTER A REWRITE: {json.dumps(t['refused'], ensure_ascii=False)} {json.dumps(t['declared'], ensure_ascii=False) if t['refused'] else ''}
MOVED: {t['moved'] or 'stayed'}
NARRATION: {t['narration']}
"""


def judge(turns, model):
    with tempfile.TemporaryDirectory() as empty:
        reply = Path(empty) / "reply.txt"
        subprocess.run(["codex", "exec", "--skip-git-repo-check", "-C", empty, "-m", model, "-c", "model_reasoning_effort=medium", "-o", str(reply), "-"],
                       input=RULES + "".join(map(scene, turns)), text=True, capture_output=True, timeout=400,
                       env={**os.environ, "AGENT_ROLE": "worker"}, check=True)
        text = reply.read_text()
    return json.loads(text[text.index("{"):text.rindex("}") + 1])["turns"]


def main():
    turns, out, model = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), sys.argv[3]
    batches = [turns[i:i + PER_CALL] for i in range(0, len(turns), PER_CALL)]
    with ThreadPoolExecutor(4) as pool:
        judged = [t for batch in pool.map(lambda b: judge(b, model), batches) for t in batch]
    assert [t["turn"] for t in judged] == [t["turn"] for t in turns], "the judge skipped a turn"
    out.write_text(json.dumps(judged, indent=1, ensure_ascii=False))
    places = [p for t in judged for p in t["new_places"]]
    good = sum(p["verdict"] == "GOOD" for p in places)
    print(f"{good} of {len(places)} new places good; undeclared {sum(not p['declared'] for p in places)}; slips {sum(len(t['slips']) for t in judged)}")


if __name__ == "__main__":
    main()
