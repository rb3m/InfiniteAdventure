"""Ask agy for JSON, from an empty folder, on the subscription rather than the API."""
import json
import subprocess
import tempfile
import time
from pathlib import Path

# Denies every tool: agy only has to answer here, and a denied tool never stops to ask.
SETTINGS = Path(__file__).resolve().parent.parent / "agy-settings.json"


def ask_json(model, prompt, effort="medium"):
    """Returns the parsed reply, the usage and the seconds taken."""
    started = time.time()
    for attempt in range(2):
        with tempfile.TemporaryDirectory() as empty:
            out = subprocess.run(
                ["agy", "--mode", "auto", "--sandbox", "--settings", str(SETTINGS), "--model", model, "--effort", effort,
                 "--print-timeout", "170s", "--output-format", "json", "-p", prompt],
                cwd=empty, capture_output=True, text=True, timeout=190, stdin=subprocess.DEVNULL).stdout
        try:
            reply = json.loads(out)
            text = reply["response"]
            usage = {"totalTokenCount": reply["usage"]["total_tokens"]}
            return json.loads(text[text.index("{"):text.rindex("}") + 1]), usage, time.time() - started
        except (ValueError, KeyError):
            if attempt:
                raise
