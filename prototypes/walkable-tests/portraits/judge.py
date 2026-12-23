"""Has agy judge the painted pictures, from neutral file names only.

    python3 judge.py run1

Three kinds of question: does a master contradict its facts, which picture shows the same individual,
and is anything there that should not be. Some questions are planted with a known wrong answer.
"""
import json
import random
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

FALSE_FACTS = {"maren": "an eyepatch over the left eye", "swithin": "clean-shaven", "guy": "no tusks at all",
               "barnaby": "a jet-black muzzle", "martha": "a green headscarf", "enoch": "a full bushy beard",
               "hector": "a tall black top hat", "clara": "straight blond hair, cropped short"}
START = ("Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says "
         "about delegating. Open and look carefully at every picture named below; they are files in the current folder. "
         "Do not guess from file names. Reply with one JSON object and nothing else.\n\n")


def ask(folder, files, prompt):
    """`files` maps the neutral name the judge sees to the real picture."""
    for _ in range(2):
        with tempfile.TemporaryDirectory() as work:
            for name, real in files.items():
                shutil.copy(folder / f"{real}.jpg", Path(work) / f"{name}.jpg")
            out = subprocess.run(["agy", "--sandbox", "--dangerously-skip-permissions", "--model", "gemini-4-neon", "--effort", "medium",
                                  "--print-timeout", "200s", "--output-format", "json", "-p", START + prompt],
                                 cwd=work, capture_output=True, text=True, timeout=220, stdin=subprocess.DEVNULL).stdout
        try:
            reply = json.loads(out)
            text = reply["response"]
            return json.loads(text[text.index("{"):text.rindex("}") + 1]) | {"tokens": reply["usage"]["total_tokens"]}
        except (ValueError, KeyError):
            continue
    return {"failed": out[-400:]}


def facts_question(folder, person, planted, rng):
    facts = person["looks"] + person["wears"]
    lie = FALSE_FACTS[person["id"]] if planted else None
    if lie:
        facts = facts[:]
        facts[rng.randrange(len(facts))] = lie
    listed = "\n".join(f"{i + 1}. {f}" for i, f in enumerate(facts))
    answer = ask(folder, {"p1": person["id"]}, "Picture: p1.jpg. For each statement say whether the picture shows it, contradicts it, or "
                 "leaves it unseen (hidden or out of the picture).\n" + listed +
                 '\n\nJSON: {"facts": [{"n": 1, "verdict": "shown|contradicted|unseen", "why": "a few words"}]}')
    return {"kind": "planted fact" if lie else "facts", "id": person["id"], "facts": facts, "lie": facts.index(lie) + 1 if lie else None, "answer": answer}


def lineup_question(folder, job, masters, with_master, rng):
    """The look-alike was painted from the same words, so only the individual tells them apart."""
    choices = [f"{job['from']}-lookalike"] + ([job["from"]] if with_master else [])
    others = [m for m in masters if m != job["from"]]
    choices += rng.sample(others, 4 - len(choices))
    rng.shuffle(choices)
    files = {"q": job["id"]} | {f"c{i + 1}": c for i, c in enumerate(choices)}
    answer = ask(folder, files, "q.jpg shows a character whose clothes or condition may have changed. c1.jpg to c4.jpg are candidates. Which "
                 "candidate is the very same individual as q? Clothes, hats, dirt and bandages may differ; the head underneath may not.\n"
                 "Beware: one candidate may be a double, a different individual who fits the same description word for word. Sharing hair "
                 "colour, nose type, scar or species proves nothing. Take the closest candidate and compare it with q detail by detail: "
                 "which way the head turns, the outline of nose and jaw, the shape, side and position of each mark, tear or chip, the ears, "
                 "the eyes, single strands of hair. The same individual matches in nearly all of these; a double differs in several. "
                 "If the closest is a double, answer none.\n"
                 f"Also: does q show this: \"{job['change']}\"?\n\n"
                 'JSON: {"closest": "c1|c2|c3|c4", "matches": ["..."], "differences": ["..."], "same": "c1|c2|c3|c4|none", '
                 '"change_shown": true, "change_why": "a few words"}')
    right = f"c{choices.index(job['from']) + 1}" if with_master else "none"
    return {"kind": "lineup" if with_master else "planted lineup", "id": job["id"], "choices": choices, "right": right, "answer": answer}


def oddities_question(folder, picture):
    answer = ask(folder, {"p1": picture}, "Picture: p1.jpg. It should be a drawn, illustrated portrait of one character on plain empty paper. Report: "
                 "realistic (could it pass for a photograph or photorealistic painting?), lettering (any words, letters or signature?), frame (a drawn "
                 "border or frame?), place (any room, window, landscape, building or separate object behind the character?).\n\n"
                 'JSON: {"realistic": false, "lettering": false, "frame": false, "place": false, "why": "a few words"}')
    return {"kind": "oddities", "id": picture, "answer": answer}


def main():
    folder, rng, started = Path(sys.argv[1]), random.Random(7), time.time()
    plan = json.loads((folder / "jobs.json").read_text())
    masters = [p["id"] for p in plan["people"]]
    variants = [j for j in plan["jobs"] if j.get("from")]
    asks = [(facts_question, p, planted, random.Random(p["id"])) for p in plan["people"] for planted in (False, True)]
    asks += [(lineup_question, j, masters, True, random.Random(j["id"])) for j in variants]
    asks += [(lineup_question, j, masters, False, random.Random(j["id"] + "x")) for j in variants[::2]]
    asks += [(oddities_question, p) for p in masters + [j["id"] for j in variants]]
    rng.shuffle(asks)
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(lambda a: a[0](folder, *a[1:]), asks))
    (folder / "verdicts.json").write_text(json.dumps(results, indent=1))
    report(results, time.time() - started)


def report(results, seconds):
    of = lambda kind: [r for r in results if r["kind"] == kind]
    failed = [(r["kind"], r["id"]) for r in results if "failed" in r["answer"]]
    verdicts = [(r["id"], r["facts"][f["n"] - 1], f["verdict"], f["why"]) for r in of("facts") for f in r["answer"].get("facts", [])]
    wrong = [v for v in verdicts if v[2] == "contradicted"]
    print("no answer:", failed)
    print(f"facts contradicted: {len(wrong)} of {len(verdicts)}", *wrong, sep="\n   ")
    print("unseen:", [v[:2] for v in verdicts if v[2] == "unseen"])
    print("matched:", sum(r["answer"].get("same") == r["right"] for r in of("lineup")), "of", len(of("lineup")))
    print("change shown:", sum(r["answer"].get("change_shown") is True for r in of("lineup")), "of", len(of("lineup")))
    for r in of("lineup") + of("planted lineup"):
        if r["answer"].get("same") != r["right"] or not r["answer"].get("change_shown"):
            print("   ", r["kind"], r["id"], r["choices"], r["right"], r["answer"])
    odd = [r for r in of("oddities") if any(r["answer"].get(k) for k in ("realistic", "lettering", "frame", "place"))]
    print("odd pictures:", len(odd), [(r["id"], r["answer"]) for r in odd])
    caught = [r for r in of("planted fact") if any(f["n"] == r["lie"] and f["verdict"] == "contradicted" for f in r["answer"].get("facts", []))]
    none = [r for r in of("planted lineup") if r["answer"].get("same") == "none"]
    print(f"judge caught: {len(caught)} of {len(of('planted fact'))} false facts, {len(none)} of {len(of('planted lineup'))} missing masters")
    print("tokens:", sum(r["answer"].get("tokens", 0) for r in results), "seconds:", round(seconds))


main()
