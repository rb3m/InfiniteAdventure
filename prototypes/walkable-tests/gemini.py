"""The smallest possible Gemini API client. The key comes from the environment and is never printed."""
import json
import os
import time
import urllib.error
import urllib.request

BASE = "https://generativelanguage.googleapis.com/v1beta"


def call(path, body=None, timeout=180):
    request = urllib.request.Request(f"{BASE}/{path}", data=json.dumps(body).encode() if body else None,
                                     headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"], "content-type": "application/json"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as reply:
                return json.load(reply)
        except urllib.error.HTTPError as error:
            detail = error.read().decode()[:400]
            if error.code not in (429, 500, 503) or attempt == 3:
                raise RuntimeError(f"{error.code}: {detail}") from None
            time.sleep(8 * (attempt + 1))


def ask_json(model, prompt):
    """Returns the parsed reply, the usage and the seconds taken."""
    started = time.time()
    reply = call(f"models/{model}:generateContent", {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"}})
    text = "".join(p.get("text", "") for p in reply["candidates"][0]["content"]["parts"] if not p.get("thought"))
    return json.loads(text), reply["usageMetadata"], time.time() - started


if __name__ == "__main__":
    for model in call("models?pageSize=200")["models"]:
        if "generateContent" in model.get("supportedGenerationMethods", []):
            print(model["name"].removeprefix("models/"))
