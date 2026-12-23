---
title: "Walkable Worlds — Product Requirements Document"
author: "Quartermaster"
created: 2026-12-21
last_modified: 2026-12-22
description: "A walkable Infinite Adventure campaign: code builds and remembers the world, dice and factions move it, and the game master tells what happens"
tags:
  - "infinite-adventure"
  - "walkable"
  - "3d"
  - "procedural-generation"
  - "prd"
---

**Status: rewritten 2026-12-22, after tests A and A2 failed. Nothing here is built in the game.**
Numbers marked *(measured)* come from `prototypes/`; anything else is a proposal. The main change:
the game master no longer adds to the world. Code makes all of it.

## 1. Purpose

A campaign you can walk around in, in a browser, in first person. You look about, wander off,
notice an alley, come back to it later, and type what you do. The game master tells you what comes
of it.

### The rule this document turns on

> **Code makes the world and remembers it. The game master tells what happens in it.**

`PRD.md` already says the model is the narrator, not the database and not the referee. This plan
applies that to the ground: every wall, door, stair, room and road comes from code, and all the game
master knows about the place is what code tells it.

The story is not written in advance. It comes from what you do, what the dice say, and what the
factions are up to.

### Why it changed

| Test | What the model was trusted with | What happened |
| --- | --- | --- |
| **A** | Placing things on a map | Gaps in rivers, a blocked channel. 8 of 12 places fitted in each world |
| **A2** | Inventing rooms behind doors that code had made | A hall was given a staircase and a cellar door that existed only in its description. City: 7 of 11 good |
| **A2** | *Nothing:* streets and buildings were made by code | Built the same every time, and no seen ground was rebuilt |

Each time a piece of the world was left to the model, that piece broke. Code now does those pieces.

### What this is not

- **Not a replacement.** Text campaigns are untouched and stay the default.
- **Not realistic.** It is stylised on purpose: strong light, fog, simple shapes.

---

## 2. Decisions

Confirmed with the Commander:

| Question | Decision |
| --- | --- |
| Who makes the world | **The model describes the kind of area. Code makes everything in it**, exits, doors, stairs and rooms included, from a seed |
| Who remembers it | **Code.** The game master is told; it never has to remember |
| What drives the story | **Your actions, dice, and factions with goals.** No plot written beforehand |
| World structure | **Hexes for the map; free-form places inside them** |
| Order of work | **Explore first**, then fit the story to the place |
| Coming back | The place stays. People and small things, such as barrels, may have moved |
| People | **3D figures** in the world; **one painted portrait each** in conversation |
| Portrait style | **Illustrated, never realistic.** The genre and tone pick the style |
| When it is chosen | **At creation only.** Existing campaigns stay as text |
| The hex map in play | **Not on the main screen**; a view you open |
| Models | A Gemini API key may be used, as Familiar does |

Assumed, not asked:

- **Factions act only in walkable campaigns** for now. Text campaigns could gain it later.
- **Text play always works.** If the 3D view fails, the campaign can still be played.
- **Three.js is allowed**, as one local copy: an exception to the plain-JavaScript rule.

---

## 3. What it is like to play

You are in a forest clearing with a creek running through it. Paths leave east and west. You take
the east one, and the creek bends alongside you into thicker trees, then under a plank bridge. It is
the same creek, because the whole of it was drawn before you took a step.

You type *"I look for a way into the mill."* Code already knows the mill has a front door, a barred
hatch and a cellar. The dice say you find the hatch. The game master tells you how, and what you
hear on the other side.

You hear the Reeve's men, who were sent here two days ago because the Reeve wants the mill. Nobody
wrote that scene. A faction made its move while you were in the forest, and you walked into it.

---

## 4. Who does what

| Job | Who | How often |
| --- | --- | --- |
| Describe the region and its kinds of area | Model | Once, at creation |
| Write a recipe for a kind of area | Model | Once per kind |
| Sketch the whole region: land, water, roads, settlements | Code | Once, at creation |
| Build places, insides and all | Code | As you approach |
| Say what is behind a door | Code | When asked |
| Decide whether an action works | Code: dice, as now | Every turn |
| Decide what factions do | Code | By the day |
| Name a place, or give it a history or an owner | Model, saved for good | When the story uses it |
| Tell what happened | Model | Every turn |

---

## 5. The world

### 5.1 The region sketch

**Plan wide, then fill in close.** If each place were invented only as you reached it, the creek might
not meet itself, and the world would depend on your route. So code first draws the whole region
roughly: height, rivers running downhill to the sea or a lake, roads joining settlements, and
which kind of area lies where.

The model supplies words, not positions: *"a wet forest, with a mill town where the road crosses the
creek; moorland to the north"*. Code turns that into a map and refuses what it cannot draw.

A hex is about **500 m** across, some three minutes' walk. **The sketch fixes what crosses each edge**
(which creek or road, where, how wide, how high), so two neighbours agree whichever is built first.

### 5.2 Recipes

A recipe describes a *kind* of area, never one place in it. In A2, one recipe each was enough for a
fen and a city.

| Part | Example: mill town |
| --- | --- |
| **Buildings**, how common, how big | Cottage (often), mill (one), chapel (one) |
| **Insides**: rooms, floors, how likely a cellar, loft or back door is | Cottage: 1–3 rooms, loft usual, cellar rare |
| **Ways through** | Yards, alleys, culverts, stiles |
| **Things to find** | Loose boards, a locked chest, a hidden hatch, and how well hidden |
| **Fixed and everyday things** | Wells and signs; barrels, carts and washing |
| **People about** | Millers, carters, children |
| **Materials, light and air** | Wet stone; low fog |
| **Common sense** | A mill stands by water; a curtain does not lock |

The insides and the things to find are new. The model picks only from parts our code can build, and
lists what it wanted and could not have. That list is our backlog.

### 5.3 The builder

Three levels, each worked out from the seed and the one above:

1. **The hex:** ground, water, paths, plots.
2. **The place:** buildings, yards, doors, fixed things.
3. **The inside:** rooms, stairs, cellars, hidden things.

**Its promises, which code checks on every world:**

- Every exit leads somewhere, and leads back. A stair has a floor at both ends.
- Every place can be reached. Nothing blocks the only way through.
- Rivers are unbroken and never run uphill. Roads join.
- Rooms fit inside their building, and cellars do not overlap.
- **The world is the same whichever way you arrive.** Each place depends on its own seed and the
  sketch, never on which places were built before it.

A door may be locked, bricked up or guarded, but code always knows what is behind it.

Test E's builder makes a region of 19 hexes, insides included, in about 0.35 s on the M4 *(measured)*.

**Measure before accepting.** Test E showed that nearly right is not enough at this scale: the builder must
check that each building fits, and that some inside fits it, before it keeps it.

### 5.4 "Is there a cellar?"

**The answer already exists.** The inside comes from the seed, so asking early or late, or from
another direction, gives the same answer. The game master never says yes or no by itself.

- **If there is one,** finding it may still take a dice roll.
- **If there isn't,** you don't find one, and the telling offers something that is really there.

### 5.5 What the story may ask for

The story sometimes needs a hideout or a witness's house. It may **ask for a purpose, never a
place**. Code offers a few suitable places in the briefing, seen or unseen; the game master picks one,
and code saves that it is now the smugglers' hideout. This is "explore first, then fit the story".

If nothing suits, code may add one to a hex that has not been built and that nobody has been told about.
It is written into the region sketch and saved there, so the hex still comes out the same from any side.

### 5.6 Coming back

| Layer | Example | Changes | Kept |
| --- | --- | --- | --- |
| **Fixed** | Walls, doors, stairs, wells | Only through the story | Saved once seen or told |
| **Everyday** | Barrels, carts, washing, passers-by | By the day, while you are away | Worked out from the place and day |
| **Story** | The gate you forced, the crate you left, who owns the mill | Never by itself | Saved as a list of changes |

**Anything shown to you or put in a briefing is saved**, not just its seed. The builder will improve,
and a familiar street must not change when it does. A place came to about 4 KB in the
prototype, without insides *(measured)*.

Touch an everyday thing and it becomes story: a barrel you moved stays moved.

**This needs a day, and the game has none.** Resting, travelling or the story moves it on; otherwise
it advances every 15 turns or so (a guess, to tune).

---

## 6. A turn

Still one call to the game master.

1. You type an action. In 3D you have already walked to where you stand. In text (phase 2) you type
   where you go, and code finds the way or says there is none.
2. **Code gathers the truth:** where you are, who is here, and what each nearby exit leads to. It
   also works out the view from each place you might end the turn.
3. **Code rolls the dice** beforehand, as the game does now.
4. **The game master tells it.** It says what happened and which prepared result it used.
5. **Code checks and saves it.** Opening, closing, taking, moving, naming and giving a place a
   purpose are proposed by the game master and judged by code.
6. The scene changes in front of you.

**What is behind a door is in the briefing before you open it**, marked as secret, because there is
no second call to fetch it. The risk is a hint slipping out early, so test F counts that.

### What the game master is for

**You can see the place, so it does not describe it.** Its job, set by the Commander on 2026-12-22, is
what you cannot see:

- **Can it be done?** *"I get in the boat"* when there is no boat, or no water.
- **What comes of it?** What people say, what breaks, what it costs you.
- **What is happening?** It is cold. Something is coming through the trees.

Test F measured this. Over 160 turns it turned down 63 of 64 impossible attempts, told all 48 new
happenings properly and gave away no secret *(measured)*. What makes that work:

1. **Code gives it the whole truth and says that it is complete.** What is not listed is not there.
2. **It names what each action needs**, by id, before it answers. Code refuses a "yes" if one is missing.
3. **Code writes the directions.** The game master writes a marker, such as `{w1}`, and code puts in the
   words. In a Japanese campaign it puts in Japanese ones.
4. **Code judges every change.** One rewrite is allowed. If it is still wrong, the scene stands and the
   world does not change.

Still to do: sounds chosen from what is really near, people who know what they would know, and
refusals that do not all sound alike.

---

## 7. What moves the story

### 7.1 Factions

Every world already has three to five factions, each with something it wants and something it hates.
Nothing makes them act on it. Here, each one also has:

| Record | Example |
| --- | --- |
| **Goal**, from a fixed list | Hold a place, find a thing, remove somebody, grow rich, be left alone |
| **Target** | The mill |
| **Progress** | 2 of 6 |
| **Where it is strong** | These three hexes |
| **How it feels about you** | Wary |

**Each day, code picks each faction a move** from a short list (send people, guard, hunt, bargain,
sabotage, lie low), weighted by its goal and by who it hates. Dice decide how it goes. Your actions
count too: the game master may propose that you helped or hurt a faction, and code limits by how much.

Moves happen in real places with real people, so you can walk into one. The game master is told only
what has happened, never what is planned, because nothing is.

### 7.2 A story that can find you

If the story waits to be walked into, it may never start. Faction moves reach you as rumours, letters,
smoke on the horizon, or somebody following you. The briefing says how long it has been quiet, and
offers one. Nothing may move you, or change ground you have seen, to do it.

---

## 8. People

**A lasting record of looks.** Today the story overwrites what is known about somebody. Bailiff Hobb
now reads *"left coughing duckweed and bellowing threats in the weir basin"*, and no portrait can be
made from that. So: **looks** are written once and never edited, **clothes** change with the story, and
**condition** changes often. This is worth having in the text game too.

**In the world: 3D figures** built by code from that record. Names appear only once you know them.
Bystanders come from the recipe; speak to one and they become a character, keeping their look.

**In conversation: one painted portrait**, made in the background and saved. Variants are always
made from the first picture, so a face cannot drift. One illustrated style per campaign, set by its
genre. Shown as a framed card. **The background is always plain:** a painted window is a claim about the
world. Sides are given as the viewer sees them, and the painting uses the same looks record as the 3D
figure. In test B faces held through every change of clothes and injury. **The painter is Codex**: agy has
no picture tool, and the free Gemini key allows no pictures. Real campaigns met 21 named characters in 77 turns *(measured)*.

---

## 9. How it is built

- **One copy of the world rules, in JavaScript.** The browser runs it directly, and Swift runs the
  same file through JavaScriptCore; both built identical worlds in the prototype *(measured)*. A2's
  Python builder is a source of ideas, not a second copy.
- **The ground has its own database, `ground.sqlite3`.** It is only added to and never rewound.
  *Rewinding undoes the story, not the geography.* Open doors, purposes, factions and the day
  are story, so they live in the campaign database and do rewind. Backup, export and delete must
  handle both.
- **The browser uses WebGL2**; WebGPU needs HTTPS, which the LAN address lacks *(measured)*.
- **The M1 can serve the 3D game.** The browser does the drawing, so frames were the same whether the
  M1 or the M4 served it; going through a door took about 30 ms longer over Wi-Fi *(measured
  2026-12-22)*. So the story lives on the M1 and any computer can pick it up. Making the largest places
  there has not been timed; on the M4 the city took 0.1 s and the Mallard 1.4 s *(measured)*.

### What it costs

| Work | Cost |
| --- | --- |
| Building, walking, insides, coming back, faction moves | No model calls |
| A turn | One call. In test F: about 30 s, and up to 25,000 tokens as agy counts them *(measured)* |
| A rewrite | One more call, so another 30 s or so |
| A recipe | One call per kind of area, not measured |
| A portrait | About 40 s in the background, and a quarter of one percent of Codex's five-hour allowance *(measured, roughly)* |

---

## 10. Tests and phases

These run on prototypes, before anything is built in the game or a live campaign is touched. Each
test's detailed rules are written down before it runs, as for A and A2.

| Test | Question | It passes if | Cost |
| --- | --- | --- | --- |
| **E · The world** | Can code build a region that always makes sense, insides included? One forest region: creek, paths, a town | **1,000 seeds with no broken promise** (§5.3), each built in several orders with the same result. Then the Commander looks at five and says they are different enough, and worth exploring | One or two calls for recipes |
| **F · The telling** | Can the game master tell what can be done, and what is happening? 40 turns in each of two regions, read by a separate judge | In **each** region: at most 1 of 16 impossible things allowed, 1 of 12 possible things refused, 1 of 12 happenings missed, 2 false turns, 1 secret, 4 rewrites | **Passed on run 2.** 2.2 million agy tokens |
| **G · The factions** | Does a story appear without a plot? | The Commander plays 30 turns and wants to go on | **Passed** after 15 of the 30 turns: the Commander chose to go on. About 30 s a turn, or 13 s with Helium at low effort |
| **B · The portraits** | Do illustrations suit the world and stay consistent? | The Commander says so; time and cost are known | **Passed**: the Commander says they belong. The automatic judge failed its own check and was not counted |

> **Test E passed on 2026-12-22**, on the fourth run of 1,000 seeds; the first three each found one or two
> real faults, very rare ones. The Commander judged the regions varied and worth exploring. See
> `prototypes/walkable-tests/world/RESULTS.md`, and `maps.html` beside it.

> **Test F passed on 2026-12-22**, on its second run, with false statements exactly at the limit. The
> Commander changed its question first: from describing the world to judging what can be done in it. See
> `prototypes/walkable-tests/telling/RESULTS.md`. **G passed the same day:** *"I like it. A story seems to be forming."* See `prototypes/walkable-game/RESULTS.md`.
> **A first 3D view of it was built the same day**, at the Commander's choice, as part of the prototype: phase 4 in rough form.

> **Test B ran on 2026-12-22.** 40 pictures in two runs; see `prototypes/walkable-tests/portraits/RESULTS.md`.
> The judge could not say "none of these" when only a look-alike was shown, so its verdicts do not count.
> The Commander looked and decided: *"Yes, they belong."* **Test B passed.**

**Order: E, then F, then G.** E comes first because it is nearly free, and F means nothing without it.

**If E fails,** the builder is fixed and E is run again: it is ordinary code.
**If F fails,** it gets one revision and one more run. If that fails too, stop: a world the story
cannot describe truthfully is not worth drawing in 3D.

| Phase | What | Useful alone? |
| --- | --- | --- |
| **1 · World** | Region sketch, recipes, builder with insides, ground database, a flat map to look at | A map to explore |
| **2 · Tell** | Turns played on that map in text, with dice, checks and the day | Yes: a text game that never loses a door |
| **3 · Stir** | Factions, rumours and purposes | Yes |
| **4 · Walk** | The 3D view, and the everyday layer | Yes: the game itself |
| **5 · Meet** | Looks, varied figures, names, portraits | Yes |

**3D comes fourth on purpose.** Everything that failed so far failed in the words and the map, not the
drawing. The two prototype worlds already show that the drawing works.

Recording looks (§8) could go into the text game at any time. It changes the live schema, so it would
follow the rehearsal in `AGENTS.md`.

---

## 11. Deferred

- New openings made by the player, such as breaking through a wall.
- People who visibly walk between places or keep daily routines.
- Weather and time of day changing while you watch.
- A local model as a second proofreader. It read changes from prose correctly in 6 of 6 cases
  *(measured, small sample)*.
- Cheaper recipe writers, sound, combat animation, phones, other players.
- Making existing campaigns walkable.

---

## 12. Risks

**The telling drifts from the world.** Test F passed, but at the limit, over short sittings. *Mitigation:* §6,
and watching for it in long play.

**It all feels the same.** Giving code every shape makes this worse, because it can only combine
parts we have built. *Mitigation:* insides and things to find vary by recipe; the model gives places
names, owners and histories; the Commander judges sameness in test E.

**The game master feels boxed in.** It can no longer produce a secret passage because the scene wants
one. *Mitigation:* purposes (§5.5), things to find in every recipe, and people and events, which stay
free.

**Factions make noise, not story.** *Mitigation:* few moves, always at a real place, and test G.

**Insides are a lot of work.** A forest, a town and a ship need different ones. *Mitigation:* start
with one region, and draw unknown kinds as the nearest known one, logged.

**The M1 is small,** and turns drive an agent with its permissions skipped. *Mitigation:* one model
call at a time, no drawing on the server, the existing password and LAN-only rule, and refusing
requests from other pages.

---

## 13. Acceptance

1. Follow a creek or road across at least three hexes with no gap and no loading screen.
2. Every door, stair and hatch you are told about is there, and leads where you were told.
3. Leave a place, come back twenty turns later by another way, and find it unchanged except for its
   people and small things.
4. Ask for something nobody has mentioned, such as a cellar. The answer is the same whenever you ask.
5. Come across something a faction did while you were elsewhere.
6. Rewind five turns. The story goes back; the streets do not move.
7. Meet a character at turn 5 and turn 45, hurt in between, and recognise them.
8. A text campaign plays exactly as before, and there is a test asserting it.
