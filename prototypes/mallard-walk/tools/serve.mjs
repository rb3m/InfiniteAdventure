// Serves the prototype and plays its turns, on this machine only.
//
//     node prototypes/mallard-walk/tools/serve.mjs      then http://localhost:6870
//
// Same rules as the real game: agy narrates and proposes; what is kept is decided here, against
// a layout this process builds for itself. The browser says where the player stands and nothing else.

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildLayout } from "../src/layout.js";
import { judge, prompt, replay } from "../src/story.js";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");
const PORT = 6870, HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const WORLDS = ["mallard", "city"];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
const DEADLINE = 90_000, MOST_BODY = 4096, REMEMBERED = 8;

class Refusal extends Error { constructor(status, message) { super(message); this.status = status; } }

// --- The story on disk ---

const readJSON = async (path) => JSON.parse(await readFile(path, "utf8"));
const storyPath = (name, folder) => join(folder, `${name}.story.json`);

async function readStory(name, folder) {
  try { return await readJSON(storyPath(name, folder)); } catch (error) {
    if (error.code === "ENOENT") return { log: [] };
    throw error;
  }
}
async function writeStory(name, folder, story) {
  const path = storyPath(name, folder);
  await writeFile(`${path}.new`, `${JSON.stringify(story, null, 1)}\n`);
  await rename(`${path}.new`, path);
}
const changesIn = (story) => story.log.flatMap((turn) => turn.changes);
const publicView = (story) => ({ changes: changesIn(story), log: story.log.map(({ action, narration }) => ({ action, narration })) });

// --- The game master ---

/** Runs agy in an empty folder, with the prompt last, and returns the JSON object it wrote. */
export async function askAgy(text) {
  const folder = await mkdtemp(join(tmpdir(), "mallard-"));
  try {
    const out = await new Promise((done, fail) => {
      const child = spawn("agy", ["--sandbox", "--dangerously-skip-permissions", "--print-timeout", "80s", "--output-format", "json", "-p", text],
        { cwd: folder, stdio: ["ignore", "pipe", "ignore"], timeout: DEADLINE });
      let all = "";
      child.stdout.setEncoding("utf8").on("data", (part) => { all += part; });
      child.on("error", fail);
      child.on("close", () => done(all));
    });
    const { response } = JSON.parse(out);
    return JSON.parse(response.slice(response.indexOf("{"), response.lastIndexOf("}") + 1));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** One turn: brief, ask, check. If a claim fails, one rewrite, so the prose matches what happened. */
export async function playTurn({ name, action, viewer, folder, ask }) {
  const world = await readJSON(join(ROOT, "worlds", name, "world.json"));
  const words = (await readJSON(join(ROOT, "vocab.json"))).settings[world.setting];
  const campaign = await readJSON(join(ROOT, "worlds", name, "campaign.json")).catch(() => ({ turns: [] }));
  const story = await readStory(name, folder), turn = world.as_of_turn + story.log.length + 1;
  const now = () => Object.assign(replay(buildLayout(world), changesIn(story)), { words });

  const start = now();
  if (![viewer?.x, viewer?.z, viewer?.yaw].every(Number.isFinite)) throw new Refusal(400, "The browser did not say where you are.");
  if (!start.groundAt || !start.isClear(viewer.x, viewer.z)) throw new Refusal(400, "You are standing somewhere the world says you cannot.");
  const recent = [...campaign.turns.map((t) => t.summary), ...story.log.map((t) => t.summary)].slice(-REMEMBERED);

  let answer, verdict, complaints = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    answer = await ask(prompt({ world, layout: now(), viewer, action, recent, complaints }));
    if (typeof answer?.narration !== "string" || !answer.narration.trim()) throw new Refusal(502, "The game master lost the thread. Nothing has changed; try again.");
    verdict = judge(now(), viewer, answer.changes, turn);
    if (!verdict.rejected.length) break;
    complaints = verdict.rejected;
  }
  story.log.push({
    turn, action, narration: answer.narration.trim(), summary: String(answer.summary ?? answer.narration).slice(0, 400),
    changes: verdict.kept, rejected: verdict.rejected, corrected: complaints, viewer,
  });
  await writeStory(name, folder, story);
  return publicView(story);
}

// --- HTTP ---

async function bodyOf(request) {
  let text = "";
  for await (const part of request) {
    text += part;
    if (text.length > MOST_BODY) throw new Refusal(413, "That is too long.");
  }
  try { return JSON.parse(text); } catch { throw new Refusal(400, "That was not JSON."); }
}

export function makeServer({ folder = join(ROOT, "stories"), ask = askAgy, hosts = HOSTS } = {}) {
  let isBusy = false;

  const routes = {
    "/story": async (name) => publicView(await readStory(name, folder)),
    "/undo": async (name) => {
      const story = await readStory(name, folder);
      story.log.pop();
      await writeStory(name, folder, story);
      return publicView(story);
    },
    "/turn": async (name, { action, viewer }) => {
      if (typeof action !== "string" || !action.trim()) throw new Refusal(400, "Say what you do.");
      return playTurn({ name, action: action.trim().slice(0, 400), viewer, folder, ask });
    },
  };

  async function post(request, path) {
    // Any web page can send a request to localhost, and this one starts an agent. Only our own page may.
    const { origin } = request.headers;
    if (!hosts.some((host) => origin === `http://${host}`)) throw new Refusal(403, "Not from here.");
    if (!request.headers["content-type"]?.startsWith("application/json")) throw new Refusal(415, "JSON only.");
    if (!Object.hasOwn(routes, path)) throw new Refusal(404, "No such thing.");
    const body = await bodyOf(request);
    if (!WORLDS.includes(body?.world)) throw new Refusal(400, "No such world.");
    if (path === "/story") return routes[path](body.world);
    if (isBusy) throw new Refusal(409, "The game master is still busy with the last turn.");
    isBusy = true;
    try { return await routes[path](body.world, body); } finally { isBusy = false; }
  }

  async function get(path) {
    const file = resolve(ROOT, `.${path === "/" ? "/index.html" : decodeURIComponent(path)}`), type = TYPES[extname(file)];
    if (!file.startsWith(ROOT + sep) || !type) throw new Refusal(404, "No such file.");
    try { return { type, body: await readFile(file) }; } catch { throw new Refusal(404, "No such file."); }
  }

  return createServer(async (request, response) => {
    const send = (status, type, body) => response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-cache" }).end(body);
    try {
      if (!hosts.includes(request.headers.host)) throw new Refusal(403, "Not from here.");
      const { pathname } = new URL(request.url, "http://localhost");
      if (request.method === "POST") return send(200, "application/json", JSON.stringify(await post(request, pathname)));
      const { type, body } = await get(pathname);
      send(200, type, body);
    } catch (error) {
      if (!(error instanceof Refusal)) console.error(error);
      const message = error instanceof Refusal ? error.message : "The turn went wrong. Nothing has changed; try again.";
      send(error.status ?? 500, "application/json", JSON.stringify({ error: message }));
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  makeServer().listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}`));
}
