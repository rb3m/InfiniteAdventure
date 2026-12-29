// Copies the saves of a server, every day and before each new release:
//
//     node ops/backup.mjs [saves] [--here-only]            one copy more, beside the saves and on the second disk
//     node ops/backup.mjs [saves] --list                   the copies there are
//     node ops/backup.mjs [saves] --restore <name>         puts one back. What is there now is kept beside it, and never deleted
//
// Every file of a save is written whole and moved into place, so a copy can be made while people play. The second disk may be
// missing, or may never answer, as when macOS waits for somebody to allow it: so it is seen to last, by a program of its own that
// is given up on after a while. The copy here is safe by then, and what went wrong is said in the log and in `backup.json`.
import { execFile, spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile), KEEP = 14, LIMIT = 10 * 60_000, NAME = /^\d{8}-\d{4}Z(-\d+)?$/, LABEL = "com.example.walkablegame", PORT = 6873, HERE = fileURLToPath(import.meta.url);
/** Ways in, which nobody needs from a copy: a link that is still good, and who is signed in. They stay off a disk that anybody can carry away. */
const NOT_ABROAD = ["first-door.txt", "sessions.json", "telemetry.token"];
const stamp = (now) => `${now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}Z`, orNone = (error) => { if (error.code === "ENOENT") return []; throw error; };
const named = async (folder, end = "") => (await readdir(folder).catch(orNone)).filter((n) => n.endsWith(end) && NAME.test(n.slice(0, n.length - end.length))).sort();
/** The oldest go, but only copies this made, and only by their names. */
async function thin(folder, end, keep) { for (const old of (await named(folder, end)).slice(0, -keep)) await rm(join(folder, old), { recursive: true, force: true }); }
/** Every file under a folder, by its way from there, but for what is only half written. */
async function filesIn(folder) { return (await readdir(folder, { recursive: true, withFileTypes: true })).filter((d) => d.isFile() && !d.name.endsWith(".new")).map((d) => relative(folder, join(d.parentPath, d.name))); }

/** What is wrong with a copy, or null: whatever was in the saves when it was begun has to be in it, and every record in it can be read. */
export async function wrongWith(folder, had = null) {
  try {
    const files = new Set(await filesIn(folder)); if (!files.size) return "there is nothing in it";
    const lost = (had ?? []).find((f) => !files.has(f)); if (lost) return `${lost} is not in it`;
    for (const f of files) if (/(^|\/)(accounts|usage|current|link|about|basis|world|towns|tales|game|making)\.json$/.test(f)) try { JSON.parse(await readFile(join(folder, f), "utf8")); } catch { return `${f} cannot be read`; }
    for (const f of files) {
      const s = /^(stories\/s\d+)\/world\.json$/.exec(f)?.[1]; if (!s) continue;
      if (!files.has(`${s}/game.json`)) return `${s} has a world and no save`;
      const { world = null } = files.has(`${s}/link.json`) ? JSON.parse(await readFile(join(folder, s, "link.json"), "utf8")) : {}; if (world && !files.has(`worlds/${world}/basis.json`)) return `the world of ${s} is not in it`;
    }
    return null;
  } catch (error) { return error.message; }
}

/** One copy more, beside the saves. Gives its name. */
export async function backUp(saves, { keep = KEEP, now = new Date() } = {}) {
  const shelf = join(dirname(saves), "backups"), had = await filesIn(saves); if (!had.length) throw new Error("there is nothing to copy yet");
  await mkdir(shelf, { recursive: true, mode: 0o700 });
  let name = stamp(now); for (let n = 2; existsSync(join(shelf, name)); n++) name = `${stamp(now)}-${n}`;
  const to = join(shelf, name), half = `${to}.new`; await rm(half, { recursive: true, force: true });
  // A clone where the disk can do that: it takes no room until something changes.
  await run("cp", ["-Rpc", saves, half], { timeout: LIMIT }).catch(async () => { await rm(half, { recursive: true, force: true }); await run("cp", ["-Rp", saves, half], { timeout: LIMIT }); });
  // What was only half written when it was copied is nothing yet, and may hold what does not belong on another disk.
  for (const d of await readdir(half, { recursive: true, withFileTypes: true })) if (d.isFile() && d.name.endsWith(".new")) await rm(join(d.parentPath, d.name));
  // A draft of a world, or a story that could not be opened, may have been taken away meanwhile, and that is no fault.
  const wrong = await wrongWith(half, had.filter((f) => existsSync(join(saves, f)))); if (wrong) { await rm(half, { recursive: true, force: true }); throw new Error(`the copy is not whole, so the older ones stay as they are: ${wrong}`); }
  await rename(half, to); await thin(shelf, "", keep); return name;
}

/** The same copy as one file on another disk. It is a program of its own that does this, since it may never end. */
export async function sendAbroad(saves, name, second, { keep = KEEP } = {}) {
  // A disk that is not there must not become a folder of that name on this one.
  if (second.startsWith("/Volumes/")) { const disk = second.split("/").slice(0, 3).join("/"), out = await run("stat", ["-f", "%d", disk, "/Volumes"]).catch(() => null), [a, b] = out ? out.stdout.trim().split("\n") : []; if (!out) throw new Error(`${disk} is not there`); if (a === b) throw new Error(`${disk} is not a disk`); }
  const from = join(dirname(saves), "backups", name), had = (await filesIn(from)).filter((f) => !NOT_ABROAD.includes(f)), file = join(second, `${name}.tar.gz`);
  await mkdir(second, { recursive: true }); await run("tar", ["-czf", `${file}.new`, ...NOT_ABROAD.map((f) => `--exclude=${name}/${f}`), "-C", dirname(from), name]);
  const there = new Set((await run("tar", ["-tzf", `${file}.new`], { maxBuffer: 1 << 28 })).stdout.split("\n")), lost = had.find((f) => !there.has(`${name}/${f}`) && /^[\x20-\x7e]+$/.test(f)); if (lost) throw new Error(`${lost} did not get there`);
  await rename(`${file}.new`, file); await thin(second, ".tar.gz", keep);
}
/** Has that done, and gives up on it after so long. Gives null, or what went wrong. */
const abroad = (saves, name, second, limit = LIMIT) => new Promise((done) => {
  const child = spawn(process.execPath, [HERE, saves, "--send", name], { env: { ...process.env, WALKABLE_SECOND: second }, stdio: ["ignore", "ignore", "pipe"] }); let said = "";
  const timer = setTimeout(() => { child.kill("SIGKILL"); child.stderr.destroy(); child.unref(); done("the second disk did not answer in time"); }, limit);
  child.stderr.on("data", (d) => { said += d; }); child.on("error", (error) => { clearTimeout(timer); done(error.message); }); child.on("close", (code) => { clearTimeout(timer); done(code === 0 ? null : said.trim().split("\n").at(-1) || `it ended with ${code}`); });
});

/** Puts a copy back. What was there is moved aside under a name of its own. The copy may be on the second disk. `isFree` is asked at the last moment whether nobody is using the saves. */
export async function restore(saves, name, { second = null, now = new Date(), isFree = async () => true } = {}) {
  if (!NAME.test(name)) throw new Error("that is no copy's name");
  const shelf = join(dirname(saves), "backups"), half = `${saves}.restoring`; await rm(half, { recursive: true, force: true });
  if (existsSync(join(shelf, name))) await run("cp", ["-Rp", join(shelf, name), half], { timeout: LIMIT });
  else if (second && existsSync(join(second, `${name}.tar.gz`))) { await mkdir(half, { recursive: true, mode: 0o700 }); await run("tar", ["-xzf", join(second, `${name}.tar.gz`), "-C", half, "--strip-components", "1"], { timeout: LIMIT }); await run("chmod", ["-R", "go-rwx", half]); } else throw new Error(`there is no copy ${name}`);
  const wrong = await wrongWith(half); if (wrong) throw new Error(`the copy ${name} is not whole, so nothing was changed: ${wrong}`);
  if (!(await isFree())) throw new Error("the game is running, so nothing was changed");
  let aside = null; if (existsSync(saves)) { aside = `${saves}.before-${stamp(now)}`; for (let n = 2; existsSync(aside); n++) aside = `${saves}.before-${stamp(now)}-${n}`; await rename(saves, aside); }
  try { await rename(half, saves); } catch (error) { if (aside) await rename(aside, saves); throw error; }
  return { aside };
}
export const copies = async (saves, second = null) => ({ here: await named(join(dirname(saves), "backups")), second: second ? (await named(second, ".tar.gz").catch(() => [])).map((n) => n.slice(0, -7)) : [] });

/** Whether nothing listens where the game does. No answer is not the same as nobody there. */
const isStopped = () => fetch(`http://127.0.0.1:${PORT}/health`, { signal: AbortSignal.timeout(5000) }).then(() => false, (error) => error.cause?.code === "ECONNREFUSED");

async function main(words) {
  const given = words.find((w, i) => !w.startsWith("--") && !["--restore", "--send"].includes(words[i - 1])), saves = resolve(given ?? process.env.WALKABLE_SAVES ?? join(homedir(), "Library/Application Support/WalkableGame/saves")), second = words.includes("--here-only") ? null : process.env.WALKABLE_SECOND || null, after = (word) => (words.includes(word) ? words[words.indexOf(word) + 1] ?? "" : null);
  if (basename(saves) !== "saves") throw new Error(`${saves} is no folder of saves`);
  if (words.includes("--list")) { const all = await copies(saves, second); return console.log([...new Set([...all.here, ...all.second])].sort().map((n) => `${n}  ${[all.here.includes(n) && "here", all.second.includes(n) && "second disk"].filter(Boolean).join(", ")}`).join("\n") || "there are none"); }
  if (after("--restore") !== null) {
    if (!(await isStopped())) throw new Error(`the game is running, or does not say. Stop it first:  launchctl bootout gui/$(id -u)/${LABEL}`);
    const { aside } = await restore(saves, after("--restore"), { second, isFree: isStopped });
    return console.log(`put back. ${aside ? `What was there before is in ${aside}\n` : ""}Start the game again:  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/${LABEL}.plist`);
  }
  if (after("--send") !== null) return sendAbroad(saves, after("--send"), second);
  const name = await backUp(saves), note = (isThere, why = null) => writeFile(join(dirname(saves), "backup.json"), JSON.stringify({ name, at: new Date().toISOString(), second: isThere, why }));
  await note(null); if (!second) return console.log(`${new Date().toISOString()} ${name}`);
  const why = await abroad(saves, name, second); await note(!why, why); console.log(`${new Date().toISOString()} ${name}${why ? `, but NOT on the second disk: ${why}` : ", and on the second disk"}`); process.exitCode = why ? 1 : 0;
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(HERE)) await main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
