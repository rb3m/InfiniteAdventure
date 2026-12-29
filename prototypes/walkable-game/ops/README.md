# The walkable game on a server

A release is one commit, put on a Mac that has `node`, `agy` and `codex`, both signed in. It runs as an agent of the user, listens on that Mac alone (port 6873; only the telemetry can be read on the home network, on 6876), and is
reached from outside through Tailscale, which has the certificate. **Never forward its port, and never open it to the internet:** it runs `agy` on the owner's account.

## Putting a release there

```sh
sh prototypes/walkable-game/ops/deploy.sh              # to `home-server`; another ssh name may follow
```

It sends only what is committed, and never a save. It copies the saves there before anything changes. If the new release does not answer, the last one is put back.

**The first time,** switch Tailscale on for it. This lasts until it is switched off, and only devices of the tailnet can reach it:

```sh
ssh home-server '/usr/local/bin/tailscale serve --bg --https=8445 http://127.0.0.1:6873'
```

Then open the link in `saves/first-door.txt` there, which makes the administrator. It works once, for seven days.

## What is where, on the server

| | |
| --- | --- |
| Releases | `~/Applications/WalkableGame/releases/<commit>`; `current` points at the one that runs, and the last five are kept |
| Saves | `~/Library/Application Support/WalkableGame/saves` |
| Copies | `backups/` beside the saves, and `/Volumes/Backup/Backups/WalkableGame`: 14 of each. What became of the last one is in `backup.json` |
| Telemetry for a companion program | `http://<the server>:6876/telemetry` on the home network, read-only, with the token in `telemetry.token` beside the saves. See `../TELEMETRY.md` |
| Logs | `~/Library/Logs/WalkableGame/{game,backup}.log` |
| Agents | `com.example.walkablegame` and `com.example.walkablegame.backup`, which runs at 04:30 by the server's clock |

## The second disk needs a yes, once

macOS asks on the Mac's own screen before a program may use another disk, and until somebody answers, copies stay on the server's disk alone. **The Players page says so.** While looking at
its screen (Screen Sharing will do), run the second command below and choose **Allow**. A new version of `node` is a new program to macOS, so it may ask again after one.

## Copies, and putting one back

On the server, with `G=~/Applications/WalkableGame/current/prototypes/walkable-game/ops` and `L=com.example.walkablegame`:

```sh
node $G/backup.mjs --list
launchctl kickstart gui/$(id -u)/$L.backup            # one more, now, on both disks

launchctl bootout gui/$(id -u)/$L                     # nobody may be playing
node $G/backup.mjs --restore 20270101-0430Z
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/$L.plist
```

What was there before is kept beside the saves, as `saves.before-…`, and never deleted by itself. For one that is only on the second disk, put
`WALKABLE_SECOND=/Volumes/Backup/Backups/WalkableGame` before the command.
The files on the second disk leave out sign-in links, sessions and the telemetry token, but hold the salted password hashes: anybody who has that disk can read them.

## Going back to an earlier release

```sh
sh ~/Applications/WalkableGame/releases/<commit>/prototypes/walkable-game/ops/install.sh <commit>
```

An administrator who has forgotten their password: stop the game, run `WALKABLE_SAVES=… node …/serve.mjs --forgotten` once, end it, start the game again, and open the link in `first-door.txt`.
