# Infinite Adventure

A text role-playing game with an AI game master. You answer a few questions to build a world, make a character who
fits it, and play in your own words: go anywhere, try anything. It runs as a small Swift service on a Mac, and you
play in a browser on your home network or in the terminal.

One idea shapes all of it:

> **The model is the narrator, not the database and not the referee.**

- **The world is kept in SQLite.** The model gets a fresh, short briefing every turn, so turn 200 costs about what turn 3
  did, and a story can be picked up weeks later.
- **The dice are rolled by code, before the model sees what you typed.** It chooses from outcomes already settled, so it
  cannot decide you failed and invent a roll to match.
- **What the model says has changed is checked, not trusted.** Damage, health, experience and money are worked out again
  by the server.
- **You can go back.** Every turn is a snapshot.

## Two modes

- **Infinite Adventure**, in English.
- **MugenMonogatari** (無限物語, "infinite tale"), the same game in Japanese at a JLPT level you set and can raise as you
  go. It has furigana, the important words of each turn, a glossary that grows, and corrections to what you write.

## What you need

- A Mac with Apple silicon, macOS 26 and Swift 6. It has not been run on anything else.
- **`agy`**, the Antigravity command-line tool, installed and signed in. It is the only game master supported so far,
  and every turn uses some of your allowance.
- Node, only to run the web interface's tests.

## Read this before you run it

**The game runs an AI agent on your Mac, and what players type reaches that agent.** It is run in agy's sandbox and
refused commands, files, web pages and MCP servers, because it only has to write. It can still search the web, and
every turn spends your allowance.

- Run it only on a machine and network you trust, with players you trust.
- It has one password and plain HTTP. **Never forward its port to the internet.**

## Play

```sh
git clone https://github.com/rb3m/InfiniteAdventure.git
cd InfiniteAdventure
swift build
./.build/debug/infinite doctor              # is agy there, and where will stories be kept?
./.build/debug/infinite create my-story     # build a world and a character
./.build/debug/infinite play my-story       # play in the terminal
```

Or in a browser:

```sh
./.build/debug/infinite set-password        # needed once
./.build/debug/infinite serve               # then http://localhost:6868
```

Stories are kept in `~/Library/Application Support/InfiniteAdventure`. Add `--data-root <folder>` to any command to use
another place, such as a throwaway one. `infinite backup` copies every story safely, even in the middle of a game.

`scripts/deploy.sh` installs the game on another Mac as a service. It is written for the author's own machines, so read it first.

## The walkable version

![A village street in the 3D prototype, with a compass above and a text box below](docs/walkable.jpg)

The [`walkable-prototypes`](https://github.com/rb3m/InfiniteAdventure/tree/walkable-prototypes) branch tries something
bigger: a region you walk through in 3D. Code builds the land, the houses and the rooms from a seed. Four factions pursue
their own goals whether you help or not, and nobody has written the plot. The model only says what comes of what you do.

It is a prototype: one region, flat land, rough edges, and a server for your own machine only. It needs Node 22 or later and
no packages:

```sh
git switch walkable-prototypes
node prototypes/walkable-game/serve.mjs     # then http://localhost:6873/walk
```

Walking about costs nothing. Speaking or acting in words calls `agy`. Portraits are painted by the Codex command-line
tool, if you have it.

## Finding your way around

| | |
| --- | --- |
| `AGENTS.md` | A short orientation for whoever works on the code, human or not: how it is laid out, and what will bite you |
| `PRD.md` | The full design, and the reasons behind it |
| `PRD-MugenMonogatari.md` | The same for the Japanese mode |
| `Sources/AdventureCore` | The game |
| `Sources/AdventureServer`, `Web` | The HTTP service, and the page it serves, which has no build step |
| `Sources/infinite` | The command line |

Run the tests with `./scripts/test.sh` rather than `swift test`; the script says why.

This is a personal project, built with several AI coding agents. The "Commander" in the documents is the author.

## Licence

[MIT](LICENSE). Use it, change it, sell it, build on it; just keep the copyright notice. The prototypes include
[Three.js](https://threejs.org), also MIT, with its own licence beside it.
