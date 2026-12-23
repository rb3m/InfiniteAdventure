"""Paints every job in a folder with Codex's own picture tool: masters first, then what is made from them.

    python3 paint.py run1

API keys are taken out of the environment, so nothing can be billed to one.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

AT_ONCE = 5
SECRET = re.compile(r"KEY|TOKEN|SECRET", re.I)
BRIEF = """Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating.
Call your built-in image generation tool exactly once, with the text between the lines as the prompt, word for word{ref}. Do not look at the picture, judge it, copy it or make another. No scripts and no other tools.
---
{prompt}
---"""


def find_picture(log):
    """Codex keeps every picture by conversation, so nothing depends on the model copying it."""
    thread = re.search(r'"thread_id":"([\w-]+)"', log)
    made = sorted((Path.home() / ".codex/generated_images" / thread[1]).glob("*.png")) if thread else []
    return made[0] if made else None


def attempt(job, folder):
    env = {k: v for k, v in os.environ.items() if not SECRET.search(k)}
    with tempfile.TemporaryDirectory() as work:
        ref = ", and the attached picture as its reference image" if job.get("from") else ""
        command = ["codex", "exec", "--skip-git-repo-check", "-s", "workspace-write", "--json", "-m", "gpt-6-luna",
                   "-c", "model_reasoning_effort=low", "-C", work]
        if job.get("from"):
            command += ["-i", str((folder / f"{job['from']}.jpg").resolve())]
        command += ["--", BRIEF.format(ref=ref, prompt=job["prompt"])]
        log = subprocess.run(command, capture_output=True, text=True, timeout=300, env=env | {"AGENT_ROLE": "worker"}, stdin=subprocess.DEVNULL)
        picture = find_picture(log.stdout)
        if picture is None:
            return log.stdout[-600:] + log.stderr[-300:]
        subprocess.run(["sips", "-Z", "1100", "-s", "format", "jpeg", "-s", "formatOptions", "88", str(picture),
                        "--out", str(folder / f"{job['id']}.jpg")], check=True, capture_output=True)
    return None


def paint(job, folder):
    started, errors = time.time(), []
    for _ in range(2):
        try:
            error = attempt(job, folder)
        except subprocess.TimeoutExpired:
            error = "timed out"
        if error is None:
            break
        errors.append(error)
    done = {"id": job["id"], "painted": len(errors) < 2, "seconds": round(time.time() - started), "errors": errors}
    print(done, flush=True)
    return done


def main():
    folder = Path(sys.argv[1])
    jobs = json.loads((folder / "jobs.json").read_text())["jobs"]
    started, results = time.time(), []
    with ThreadPoolExecutor(AT_ONCE) as pool:
        for wave in ([j for j in jobs if not j.get("from")], [j for j in jobs if j.get("from")]):
            results += pool.map(lambda j: paint(j, folder), wave)
    (folder / "painting.json").write_text(json.dumps({"wall_seconds": round(time.time() - started), "results": results}, indent=1))


main()
