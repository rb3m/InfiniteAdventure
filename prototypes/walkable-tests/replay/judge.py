"""Test A, step 5: a judge from another vendor marks every placement. See PROTOCOL.md.

    python3 judge.py <out.json> <verdicts.json> <codex model>
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

RULES = """Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating. Text answer only: write no files, run no tools.

You are a strict, sceptical judge. A story was written without a map. Someone has now placed each of its scenes on ground that already existed, and may be flattering their own work. The rule is that NOTHING THE PLAYER HAS ALREADY SEEN MAY CHANGE.
Coordinates are metres; x runs west to east, y south to north.
For each scene you get the ground already seen, the placement, the changes its author admits, and the original telling. Mark it:
- "AS WRITTEN": every detail of the telling that concerns place, direction, distance or connection is true of this ground. New detail about things only seen from afar is fine.
- "ADAPTED": the same events still happen and the place does the same job in the story, but some detail of its look, name, direction, size or distance had to change.
- "BROKEN": something already seen would have to change or gain a feature it plainly lacked, or the events could not happen here (for example, no unbroken water for a boat), or the place no longer does its job.
Check the author's claims against the seen ground yourself. Look for contradictions they did not admit.
Reply with ONLY JSON: {"verdicts":[{"turn":0,"verdict":"","reason":"under 40 words","missed":"a problem the author did not admit, or empty"}]}
"""


def scene(r):
    plan = {k: r["plan"].get(k) for k in ("method", "anchor", "route", "travels_along", "new_features", "changes_to_telling", "conflicts")}
    return f"""
=== TURN {r['turn']}: {r['place']}
ALREADY SEEN:
{r['seen_before']}
PLACEMENT: {json.dumps(plan, ensure_ascii=False)}
THE PLAYER: {r['input']}
ORIGINAL TELLING: {r['narration']}
"""


def main():
    results = json.loads(Path(sys.argv[1]).read_text())
    out, model = Path(sys.argv[2]), sys.argv[3]
    with tempfile.TemporaryDirectory() as empty:
        reply = Path(empty) / "reply.txt"
        subprocess.run(["codex", "exec", "--skip-git-repo-check", "-C", empty, "-m", model, "-c", "model_reasoning_effort=medium", "-o", str(reply), "-"],
                       input=RULES + "".join(scene(r) for r in results), text=True, capture_output=True, timeout=540,
                       env={**os.environ, "AGENT_ROLE": "worker"}, check=True)
        text = reply.read_text()
    verdicts = {v["turn"]: v for v in json.loads(text[text.index("{"):text.rindex("}") + 1])["verdicts"]}
    for r in results:
        # Geometry the code refused is a failure whatever the judge thinks.
        if not r["ok"]:
            verdicts[r["turn"]] = {"turn": r["turn"], "verdict": "BROKEN", "reason": "; ".join(r["tries"][-1]["complaints"]), "missed": ""}
    out.write_text(json.dumps([verdicts[r["turn"]] for r in results], indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
