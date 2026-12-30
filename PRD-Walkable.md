---
title: "Walkable Worlds — Product Requirements Document"
author: "Quartermaster"
created: 2026-12-21
last_modified: 2026-12-27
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
| Languages | **English by default, Spanish as an option, room for more.** A story keeps the language its world was made in; the interface has its own, changed at any time |
| Must the player play along? | **No.** Starting people and factions are something to do, never something one must do. Walking away is a proper way to play |
| How real? | **Feel before fact.** No care for the right helmet in the right century |
| Mixing | **Archetypes that combine**, to save drawing and computing; the player may still type anything |
| Going further | **Another town, with other people and factions**, once one is far enough. Between zones, a passage: at once, and with no flying or fighting to do |
| Who plays | **Several people, each with an account and stories of their own** (§4c). A world can be shared; a story never is, and nobody meets another player |
| What other players leave behind | **Tales only.** Their greatest deeds are told of in the same world, and change nothing in it (§4c) |
| Other peoples | **Yes, and none is hostile by birth.** Orcs, dwarves and others, with factions of their own and a memory of what the player did to them (§8b). *The peoples and their memory are built* |
| Nahuales, vampires, werewolves | **Hidden natures, not peoples.** Very rare at most, each with an aim of their own; the player may be one (§8b). *Built* |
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

## 4b. Making a world, and somebody to live in it

*Drafted on 2026-12-27 from the Commander's words. The table at its end says what is built. The next new game starts from this, and the story in Weirford is not mended for it.*

### The promise: nobody has to play along

> "At the start of Weirford I could have said that I'm not the surveyor, but a hunter, and then walk the other way. InfiniteAdventure should allow that. The factions
> and the starting people are there to have something to do and cause interesting interactions, not to force an action from the player." *(the Commander)*

| Rule | What it means |
| --- | --- |
| **Who you are is yours to say** | At creation and afterwards. Say you are a hunter now, and you are: the skills must still be learned, and whoever hired a surveyor may be cross |
| **Everything offered may be ignored** | An errand, a quarrel, a whole town. It goes on without you, and ends however it ends. Nothing follows you to make you care |
| **No world needs one great decision** | Alderweir has its map. Another may have nothing of the kind, and no lost thing, and even no factions where you begin |
| **Boring is allowed** | A long walk where nothing happens is a proper way to play |
| **Far enough is somewhere else** | Walk on, and there is another town, with other people and other troubles, that never heard of the first |
| **Feel before fact** | Nobody minds a wheelbarrow in the wrong century. The game master never corrects the player's history, and neither does the code |

**There may be something big, and it is still not the player's job.** "The demon king's army is building up at the border" may be typed at creation, like any wish (the Commander, 2026-12-27).
It colours the world: soldiers on the road, dear bread, people leaving, what everybody talks about. It moves by itself, by the day, as factions do, and it has a place, so it is worse near
the border and hardly heard of far away. The player may fight it, join it, sell it boots, or go and live in a country with fewer demon kings. All four are the game, and nobody says which
is the right one. Somebody else may deal with it, or nobody does, and then the world is different for it.

**Built on 2026-12-28, as the Commander settled it that day:**

| | |
| --- | --- |
| **When** | A choice at creation: nothing (what one gets by leaving it alone, unless a wish asks for it), a surprise, or in one's own words. A story already begun has one only if its world already names one, and it begins to move when the story is opened |
| **Kinds** | Twelve, in `data/great.json`: army, revolt; plague, famine; beast, flood, winter; gold rush, pilgrimage, coronation, fair, comet. Whatever the player types is told as they typed it, and moves like the kind nearest to it |
| **How it moves** | By the day, by code alone. Armies, revolts, fairs and beasts go from town to town; plagues and hunger spread from where they began and draw in again; floods, winters and comets are everywhere and have a height; gold, saints and crowns draw people to one place. Under a roof everything is everywhere at once. Each is over in two to five weeks if nobody turns it |
| **What one notices** | Four degrees, from nothing to the thick of it: signs told by code as it comes nearer, news that travels at a walk and is heard where people are, one piece a day, dearer bread, people on the road because of it, and what everybody talks of on the factions page |
| **What it costs** | By the violence dial. Always some who leave for a week or two; from 4 on people are hurt or ill, from 5 houses are wrecked, from 7 somebody dies, the first town included. Two people at least are left in every town, and neither the player nor whoever goes along with them is touched |
| **The player's part** | Deeds for it or against it, wherever it can be felt: what the game master says they did, if the dice allow, a soldier of its beaten, somebody it hurt seen to. At most three a day, some eight to turn it. Others are at it as well, both ways. When it ends, the news says whether the player had a hand in it |

### What the player is asked

Every question has a suggestion, "surprise me", and room to type anything. Nothing costs a model call until the first draft.

| Step | Asked | What it settles |
| --- | --- | --- |
| **1. Language** | English or Spanish | The story's language, for good (§5.9c) |
| **2. The idea** | One or two archetypes to mix, or a sentence: "cowboys, but with clockwork", "a monastery on the Moon" | The kits used, below |
| **3. The setting** | Open land, islands, or a closed place; one place or several with passages between | Its borders, and how one leaves |
| **4. The dials** | The text game's six, 0 to 10: humour, grit, darkness, weirdness, magic or technology, violence. And forgiving, standard or harsh | Violence sets the danger of the road; magic or technology what can be learned, made and carried; the last one the dice. The rest go to the game master every turn, as in the text game |
| **5. Wishes** | "A heist", "no dragons", "everybody is tired" | Told to agy when it writes, and kept |
| **6. The world, to look at** | Its premise, places and factions. "Make it less gloomy" is one more call, as often as wanted | Shown without its secrets: who lies, who hides a skill, what is lost |
| **7. You** | Name, who you are in your own words, looks, what you want or nothing at all, 20 points, up to three skills | The sheet as it is now |
| **8. How you begin** | In a town, on the road, or in the middle of nowhere. With something to do, or with no ties | Who knows you. "No ties" means nobody does |

**You may be anybody.** The suggestions fit the world, and typing something else is always allowed. If it goes beyond the dials, such as a wizard where there is no
magic, the game asks once: *is it real, for you alone, or is it only what you say you are?* Either is played honestly.

**What is real and what is believed are two questions** (the Commander, 2026-12-27: it is one thing to be a wizard where magic exists, and another where people think it does). So a world says both:

| | People believe in it | People do not |
| --- | --- | --- |
| **It is real** | A wizard has a trade, rivals and prices | A wizard has a secret, and nobody to ask |
| **It is not** | A wizard has customers, a reputation to keep up, and perhaps a pyre waiting. Charm and Guile do the magic | A wizard is a character, for better or worse |

Code holds to what is real, and the people in the world to what they believe. The same goes for ghosts, gods, curses and machines that think.

**The sun may never rise, or never set** *(built 2026-12-28)*. Asked for eternal night, the model used to choose land under the ground, the only dark land there was. Now any open land can have endless night or endless day: by the player's choice, or because their idea says so. In endless night there are stars and a moon, and weather of its own replaces the land's, which speaks of the sun; lamps are lit indoors for as long as people are up. In endless day the sun goes round, high at noon and low and golden by night. The clock goes on as before in both, and people live by it. Robbers wait for the hours when others sleep, and where it is never dark there are none. The game master is told all of it. It makes no difference under a roof.

**As built (2026-12-27):** six steps on a page of their own, `/stories`. The language of a new story is English for now, and the setting is open land, so neither is asked. The 20 points and the skills
are chosen when the story opens, as before. The game master is asked once for the world, once more for its kits if the idea is in the player's own words, and once for the player if they said who they are; each is
asked again once if the answer will not do. **Without the game master** there is a world too: plain folk and no quarrels. What is lost, who wants what and who belongs to whom is never shown beforehand.
Something great that is going on is told and talked of, but does not move by itself yet.

### Mixing: kits

**A kit is a tested box of parts**: buildings and rooms, furniture, clothes, goods with prices, trades with their skills, things to make, names, and the stuff everything is
made of. agy picks from kits, renames and mixes. It never invents prices or floor plans, which is what keeps a new world cheap and sound.

- **A world takes one kit as its ground and borrows from others.** Each part can come from a different one: the frontier's streets, clockwork goods, monks' clothes.
- **What no kit has** is drawn as the nearest thing that one has, under its own name and description, and written on a list of what to build next.
- **What cannot be had is not offered.** A recipe goes if nothing in the mix gives its stuff or its place, and a weapon or a lesson goes with the trade that had it.
- **Objects are one shared library.** Alderweir's 72 shapes were the start, and the frontier added 33, drawn by hand. New ones are made ten to a call (§9), and belong to every world after.

| Kit | Why, and when |
| --- | --- |
| **Old country** | Everything in Alderweir, taken out of it. First, since it exists |
| **Frontier** | Boardwalks, saloon, stable, mine. Second: timber houses along a road, so little is new to draw, and it proves the mixing |
| **Closed place** | A station, a great ship, a vault: corridors and halls, no sky. Third: it needs a builder of its own |
| **Medieval, Mesoamerica, Future West, Victorian** *(built 2026-12-27)* | The Commander's four. Victorian with the Future West makes steampunk, and Mesoamerica with Medieval another history |
| Later | Desert, harbour and islands, ruins after the fall, a modern city. A big city is the hardest, for its many people and tall houses |

### Settings, zones and passages

**A zone is a stretch of world with one kind of ground and its own border.** Open land has none (§5.1b). A closed place has walls, and they are real.

**A passage takes the player from one zone to another at once:** a shuttle, a ship, a caravan, a train, a door that should not be there.

| Rule | |
| --- | --- |
| **Whether there are any** | Decided at creation. A station with no passages is the whole world, and that is a fine world |
| **Where** | At a real place, with somebody who runs it: a dock, a harbour, a yard |
| **How to board** | Pay, bargain, work for it, or hide aboard. It is asked about before it leaves, like every trip |
| **What happens** | The time passes, the fare is gone, a few lines tell of the way. Once in a while something happens on it, by the violence dial. Nobody steers and nobody shoots: there is no space combat |
| **What is there** | A new zone, made when the player boards. It stays, and so does the way back |

**As built:** a closed place is laid out as any region is, and then everything that is not a way, a hall, a house or its yard is solid. A world has two other places, or none if the player asks for one place only. Each is made
once for its world, by one call. While the player is away it stays as it was left, and on their return it is brought up to date for at most three days.

This adds to the rule that quick travel goes only where one has been: a passage may lead somewhere new, since somebody else knows the way. **A sea may be crossed both ways:** at once,
as a passenger, or by oneself on whatever floats (test W).

### Towns that fill themselves

The land already sets a town about every 4.5 km. **What is missing is people**, who until now were written once for the whole game.

- **People, factions and troubles belong to a town.** When the player comes within two hexes of a new one, agy writes it, once, while they are still walking: what sort of place it is,
  a habit and a wish for each of its ten people, up to three factions and one thing going wrong. If agy fails, the place keeps its plain folk and nothing is said. *(Built 2026-12-27. Code gives names, trades and homes, which never change, so it may come at any moment, even while the player stands there.)*
- **Not every town is troubled.** Some are only somewhere to sleep: three in ten, by the seed, and they cost no call.
- **Only the town one is in, and those lately left, act by the day.** The others are brought up to date when somebody comes back. *(Built 2026-12-27: a day after the player has left, a town sleeps; the last seven days are made up on return.)*
- **Every town has prices of its own,** some things dear and some cheap, so that carrying goods between them pays. *(Built 2026-12-27.)*
- **News travels at walking pace,** so a deed may outrun the player or be left behind.
- **Everybody has a range.** Most people go no more than an hour's walk from home or work; carters, shepherds and robbers further; a great grudge stretches it. They walk every step, look where
  the player was last seen, and may miss them.
- **Every house that stands alone has a name of its own,** and no house that somebody at home lives by or quarrels over is copied within a day's walk of it.

### Danger on the way

Code throws for it, by the violence dial. **Measured over 1,000 journeys in code on 2026-12-27, and as it was meant to be:**

| Dial | Trouble that could turn violent, on average | Never sooner after the last than |
| --- | --- | --- |
| 0 | Never | |
| 2 | Every 20 hours on foot | 8 hours |
| 5 | Every 5 hours, or about one walk between towns in five | 2 hours |
| 8 | Every 2 hours | 40 minutes |
| 10 | Every 45 minutes | 10 minutes |

The gap is the point: no rhinoceros, hippopotamus and emu inside five minutes. Night and wild country make it likelier, a town and a busy road less. **Most meetings are not fights**, and what is met can nearly
always be seen coming, avoided, talked to, paid or run from. What it is comes from the kit.

### Who makes what

| Part | Who | When |
| --- | --- | --- |
| Which kits, how they mix, names, premise, dials turned into words | agy | One call; one more for each change asked for |
| The first town: its people, factions and troubles | agy | One call |
| The player's past, belongings and first money | agy, within the kit's prices | One call |
| Shapes for things no kit has | agy | One call for ten, if wanted at all |
| Land, houses, stock, prices, dice, danger, secrets | Code | From the seed |

**The aim is three or four calls before play, at Helium's low effort, and one for each new town.** *Not measured.* Code checks every answer, as it checks Alderweir now, and asks again once.

### What stands in the way today

Found in the code while drafting this:

1. ~~A story **must** have one decision that every faction pulls on, and one lost thing that a faction seeks.~~ Mended in step 1.
2. ~~The first people and factions are the only ones there will ever be, and every rule about them looks at one single list.~~ Mended in step 2.
3. The first region always has exactly one town, and the ground comes in four kinds with fixed names: town, farmland, forest and heath. A creek always runs through.
4. ~~The sentences for what happens are kept with Alderweir's story, though most would serve any world.~~ Mended in step 3.
5. ~~There is room for one story at a time.~~ Several are kept side by side since step 4, though only one is open at a time for the whole server (§4c).

### The order

Each step ends in something that can be played or checked, and Weirford stays playable to the end.

| Step | What | Test | agy |
| --- | --- | --- | --- |
| **1. Let go of the player** *(built 2026-12-27)* | No decision, lost thing or faction is needed any more; the player may say who they are | X | None |
| **2. People belong to places** *(built 2026-12-27)* | Towns have their own people and factions; range, travel time and news; houses with names | X | None |
| **3. Kits** *(built 2026-12-27)* | Old country taken out of Alderweir, then the frontier, then mixing them | Y | None, or one for shapes |
| **4. Creation** *(built 2026-12-27, in English and Spanish; settings other than open land come with step 7)* | The eight steps, several stories side by side, English and Spanish. **The Commander's new game starts here.** The finished world is written down whole when it is made, so that a kit changed later never changes a story already begun | Q, S | Three or four a world |
| **5. Towns that fill themselves** *(built 2026-12-27)* | People with habits and wishes, sides, and something the matter, written once as the player comes near | U | One a town, and none for three in ten |
| **6. Danger on the way** *(built 2026-12-27)* | By the violence dial: people and beasts of the kits, seen from afar, that can be avoided, talked to, paid or fought | V | None |
| **6b. Several people, shared worlds, tales** *(built 2026-12-27)* | §4c, in five parts | AA to AD | None but for trying it: a town and a few turns |
| **7. Passages and closed places** *(built 2026-12-27)* | A space station and an underground refuge first; the great ship later | Z | One a zone |
| **8. Great empty crossings, by one's own means** *(built 2026-12-27)* | The sea, and any wide stretch with almost nobody in it: desert, ice | W | None |
| **9. Companions and animals** *(built 2026-12-27)* | §5.10: two people and one animal at most, with minds of their own, and blows that throw somebody | P | A few turns to try it |
| **10. The move to home-server** *(in use since 2026-12-28, with copies on the second disk)* | §4d: an empty game there, reached through Tailscale, with daily copies | None of its own | None |
| **11. Dungeons** *(built 2026-12-28)* | Places under the ground or behind a wall, with dwellers, traps and treasure, in four parts, below | AE | None for making one; a turn only when the player speaks or tries something |
| **12. Ties between people** *(built 2026-12-28)* | §7.4: family, friends, rivals and love, and what people do about them | R | None but for trying it |
| **13. Peoples and hidden natures** *(built 2026-12-29)* | §8b, in five parts, in `docs/plan-peoples.md` | AF to AH | None but for trying it |
| **14. A companion screen** *(not built; asked for on 2026-12-30)* | §4d: the map on a second screen, such as an iPad, that follows the player by itself | None yet | None |

Steps 1 and 2 are the dull ones, and everything else stands on them.

---

### Great empty crossings

Settled with the Commander on 2026-12-27. **The sea is one kind of a more general thing: a wide stretch with almost nobody in it.** A great
desert and the ice are others. They share one set of rules, and each has its own dangers and its own means of crossing.

| | |
| --- | --- |
| **How it is played** | Day by day. Each day the player chooses the pace and the rations; food, water, weather and health are counted by code. When something happens, they stand there in 3D and play it |
| **By what means** | Whatever can be had: a boat, a raft, a beast, a sledge, one's own feet. Bought, made, begged or stolen |
| **The worst that can happen** | **Never death, in any world.** One is washed ashore, found or carried, and may have lost belongings, time and health, or be somewhere one never meant to go |
| **The far side** | There always is one |

**As built:** which crossing a world has comes from its kit: the sea for the old country, medieval and Mesoamerica; a desert for the frontier and the Future West; ice for Victorian; unlit galleries under the ground. A station has none. It leads to one
of the places that a passage goes to as well, begins where journeys leave from, at a road's end or by the sea, and costs no call to agy unless the player speaks to somebody on the way.

### Dungeons

Settled with the Commander on 2026-12-28. **A dungeon is a place of its own behind a door in the land.** What is inside need not fit the map above it. Who lives there depends on the world: monsters in one, and
in another teenagers who have found the one place where they can play sad music as loud as they like.

| | |
| --- | --- |
| **How many** | A dial of its own, 0 to 10. At 0 there are none; left alone it stands at 3 |
| **The way in** | A cave, a mine, a ruined temple, a cellar wall. Some are famous: anybody can see them, and people say where they are. Others are secret: a few know, or one faction uses it and guards it, though most factions have none. Any of them can be found by looking |
| **What grows round a famous one** | Where the dial is high, the nearest town lives off it: somebody who sells lanterns and rope, somebody who buys what comes out, people who have been down and talk. Where humour is high as well, there may be a stand with souvenirs at the entrance |
| **Size** | Mostly 6 to 10 rooms on one level; now and then two or three levels |
| **Who is there** | By the world's own settings. Real monsters only where magic is real or strange things are common. Elsewhere people, animals and nobody at all, and a rumour of a monster has a plain cause that can be found. The player's idea and wishes count |
| **Danger** | As the violence dial says. The player never dies of it, in any world (the Commander, 2026-12-28): they wake outside, hurt and poorer. In a harsh one it may cost everything they had on them, by the same chance as a companion has of dying there: none up to 4, and three in ten at 10. All of it can be got back: the things lie where they fell, and the money is with whoever took it. Above ground nothing changes |
| **Traps** | Drawn, so that whoever looks can see them. High wits give a warning. They can be walked round, jammed or set off on purpose |
| **Treasure** | Money and goods; things there is only one of, with a name and a history that people above may know or want back; things with powers, only where such things are real; and secrets: letters, maps, proof of what somebody did |
| **Meetings** | A faction that uses a dungeon really meets there, on some nights, and says what it really means to do. One can listen, be caught, or be let in |
| **Light** | Without a lantern, a torch or a candle one sees a few steps, and finds nothing by searching. Somebody left a light at every way in. A light never burns out. Where people live there are lamps |
| **The map** | It draws itself where one has been. A map that is found or bought fills in the rest |
| **Afterwards** | What was taken, opened or killed stays so. After some weeks somebody or something new may have moved in, with things of their own |
| **Worlds there are already** | Nothing changes in a story's first land, nor in closed places. New country may have them, as if the dial stood at 3 |

**How it is built.** To the rest of the game a dungeon is a building whose inside is a maze of its own (`src/delve.mjs`): it has a front door, rooms, links, furniture and locks, so doors, stairs, chests, searching, companions and the map that draws itself
hold there as they do in a house. It is kept apart from the houses, so nobody lives or works in one or quarrels over it. The first plan was to make each a place of its own, reached by a passage; this turned out simpler, and one can go in and out at once.
Everything comes from the seed of the hex the entrance stands in, so it costs nothing until somebody walks in, and it is the same for everybody in a shared world.
Code makes the rooms, dwellers, traps and treasure. **The game master is not asked to write a dungeon,** only to tell what happens in it, as anywhere.

**Who lives below belongs to the world.** The game master already writes a world's names, people and factions in one answer; the same answer now also says who may live under it, three sorts out of the player's own idea, each with what they wear, do, want and why they are there. It costs no
question more. Code holds them to the settings: no creature where nothing of the kind is real, nobody who means harm at violence 0, nobody dangerous up to 2. From the Commander's idea of vampires who are only pale teenagers fond of sad music it made a band that rehearses in the old waterworks and wants nobody told, and
a poet in need of a rhyme. A world that says nothing has those of its kit (`data/dwellers.json`). What is noticed at the way in is a fair hint of who is there. One dungeon in five is empty. Each group stays as it was left; three to six weeks after the last of them is gone, others may have come.

**Traps lie on the floor in plain sight** (`src/traps.mjs`, `data/traps.json`): never in the way in, nor before a door, and always with room to walk round. High wits give a warning on coming in; in the dark there is none, and nothing is shown. By hand or in words one may jam a trap, which takes ten minutes and quiet
hands and goes off if they slip; set it off with a stone from a safe distance, which whoever lives there will hear and come to; or tread on it. Some hurt one step, some only hold one fast or make a noise, and at violence 0 none of them hurts. Where magic is real, a circle may put one back at the way in. How many there are goes by the violence dial.

**Treasure is put into a dungeon when the player first comes in** (`src/hoard.mjs`, `data/hoard.json`), in chests or hidden by the furniture, the best of it deep down: money and goods that the bigger shops buy; one thing in two dungeons out of three that belonged to somebody in the nearest town, with their name on it,
who tells of it when asked and gives more for it than any shop, and thanks besides; where magic is real, now and then one of six things with a power, such as a ring that makes one a little stronger, for as long as it is carried; and papers. A plan shows every room. A letter gives away something true that the player has not heard: a secret meeting, somebody who serves
another faction than they say, what a faction wants, or else where something is hidden. Whoever is shown it can be told what it says.

**Two in three are known to everybody in the nearest town** (`src/fame.mjs`): people say where it is, and what they tell of it is true of that very dungeon: what can be heard at the way in, a trap somebody found with their foot, what somebody came out with. With the dial at 6 or more the town lives off it: strangers are told of it
unasked, some have been down there, and the biggest shop has light and rope. With both the dial and humour at 7 or more somebody sells souvenirs at the entrance.

**One in three is hidden,** under an overgrown mound that anybody can see and nobody has looked at. Ten minutes by hand always finds the way in, or the dice in words; the page is not told what is under it before that. One or two people know of it, and tell a friend. Two times in three, where the town has factions, one of them has the place to itself, so nobody else lives there.
On every other night it meets there from ten to one, with somebody at the door if there are enough of them, and says what it is after. That is a real event. From the next room one overhears it; whoever walks in is asked what they want there, and is liked less for it, or is made room for if they are a friend. A letter found below may tell of it too.

**Each kit says what its dungeons are,** as data: mines for the frontier, a buried temple for Mesoamerica, crypts for the medieval kit, sewers for the Victorian one, a wrecked ship under the sand for the Future West. No kit is known to the code by name.

| Part | What | Playable? |
| --- | --- | --- |
| **11a. The way down** *(built)* | The dial, entrances in the land, the builder, light, the map, going in and out, companions along. The place is empty but for loose things | Yes: exploring |
| **11b. Who lives there** *(built)* | Dwellers by the world's settings, fights and talk, what happens to whoever falls, moving in afterwards | Yes: danger |
| **11c. What is there** *(built)* | Traps, treasure, one-of-a-kind things, powers, secrets that can be used above | Yes: reasons to go |
| **11d. What people make of it** *(built)* | Rumours and directions, the town that lives off it, the stand, hidden entrances, factions that guard one and meet in it | Yes: the whole |

**The dial needs a measure, and a day's walk is a poor one.** The Commander asked that at 10 one cannot walk more than a day without coming across one. A day on foot is some 36 km, which takes a player an hour and a half of running without a stop.
So it is measured by towns, which lie about 5 km apart, a quarter of an hour of running: at 10 there is one near every town, at 5 near one in three, at 3 near one in six, with an even chance of one in the first land. That keeps the Commander's promise many times over.

---

## 4c. Several people, and worlds they share

Settled with the Commander on 2026-12-27. **What is played on the workstation is development.** When the game is ready it goes to
home-server as a clean slate: no Weirford, no worlds and no accounts made here. So nothing here plans a move of
saves, and an empty server must be able to make its first administrator. Reaching it from outside is Tailscale's
work, set up on the server by the Commander, and no part of this plan.

### A world, and a story in it

Today one story is open for the whole server: two people would share a character, and one of them changing story
would change the other's. So two things that are now one folder come apart:

| | What is in it | Who changes it |
| --- | --- | --- |
| **The world** | As first made: land and its seed, starting people, factions and secrets, language, dials; distant towns as first written; portraits; the tales (below) | Nobody by playing. It only gains towns, portraits and tales |
| **The story** | One player's character, journal, belongings, position, and everything that has changed since day 1 | Its player alone |

- **Several stories are open at once,** each with its own turn under way. Calls to agy and Codex wait in one line, since the
  server is small; how many may run together is measured there. Walking, looking and trading wait for nobody.
- **A distant town is written once for each world.** The first player to come near has it written, and everybody later finds the same
  starting people. If two come near together, one call is made and both get its answer.
- **It is written from the world as first made, never from the story of whoever came first.** Today it is asked for
  from the running game, so this has to change.

### Accounts

| Part | How |
| --- | --- |
| **The first administrator** | Made by a command on the server, as `infinite set-password` does for the text game |
| **Joining** | An invitation token from the administrator. It works once and ends after seven days *(assumed)*. Its holder chooses a name and a password |
| **Signing in** | Name and password, and then a session token in a cookie that scripts cannot read. It ends on signing out, after 30 days unused *(assumed)*, or when the password changes |
| **A forgotten password** | The administrator gives out a reset token, on the same terms as an invitation |
| **What is stored** | Passwords as slow, salted hashes; tokens as hashes only. Neither is ever logged |
| **Guessing** | Slowed down after a few failures, as the text game does |
| **Every request** | Refused unless signed in, sign-in and joining apart; and refused unless the story asked for belongs to whoever asks. Requests from other pages stay refused |
| **The interface's language** | Remembered for each person |

**The administrator sees who has which stories, by title, when they were last played, and what they used. Never the text.** The
files can still be read by whoever runs the server, and people are told so when they join.

### Sharing a world

- **With everyone on the server at once,** by its maker only. A shelf lists the shared worlds. Worlds start out private.
- **The other player gets day 1:** the same land, people and secrets, with nothing its maker did. They make their own
  character; that part of creation is asked again, and the rest is not.
- **The language and the dials belong to the world,** violence included.
- **Sharing can stop.** Nobody new can begin there, and those already playing go on. A world stays on disk while any story needs it.

### Tales of other players

**The greatest things a player did are told of in the other stories of that world, under their character's name:** *"A man called
Tomas Finch stole from the church, some while before you came."* Nobody remembers a sandwich.

| Question | Answer |
| --- | --- |
| **What counts?** | Deeds code already records as widely known, such as killing, beating, robbing and breaking in. For what fits none of these, a dragon slain, agy marks the turn in the answer it already gives. No extra call |
| **What does it change?** | **Nothing in the world.** People tell of it, and may be warier or kinder to strangers. No door is broken, and nobody is missing |
| **Who tells it?** | People in the town where it happened, and later those further off, as news already travels |
| **What if somebody was killed?** | Beasts and wanderers may die in a tale. One of the world's own people cannot, since they are alive here: it is told as an attack they lived through |
| **How many?** | At most five in a world at a time *(assumed)*, the greatest first, and never two much alike |
| **When?** | Those of the day a story begins are written into it. They do not change under a player's feet, and undoing a turn takes back a deed not yet told |
| **What never travels?** | What a player typed; anything secret, or that gives a secret away; a deed nobody saw |
| **Can one keep out of it?** | Yes. Each story has a choice to keep its deeds to itself |

The words of a tale are code's own sentences, in the world's language, with names put in. The one
exception is agy's few words for an unusual deed: code checks them for length and secrets, and they are given to
the next game master as something people say, never as an instruction. The same goes for a character's name.

### Heavy use

No limits. Calls and tokens are counted for each person, and **the administrator sees a notice in the game when somebody passes a
number that can be changed**, 100 calls to agy in a day to begin with *(assumed)*. A page shows the use of each person, for agy and Codex.

### The order within it

| Part | What | Test |
| --- | --- | --- |
| **a. Worlds and stories apart** | Several open at once; towns and portraits kept with the world | AA |
| **b. Accounts** | First administrator, invitations, sign-in, ownership checked everywhere | AB |
| **c. The shelf** | Sharing, and beginning in somebody else's world | AC |
| **d. Tales** | Deeds kept, chosen and told, in both languages | AD |
| **e. Use** | Counting, the page and the notice | AB |

**b comes before anybody else is let in.** Each part is checked by a second vendor's model before it is merged, since accounts and saves are both at stake.

---

## 4d. Where it runs

Settled with the Commander on 2026-12-27. **The game on the workstation stays, for development:** Weirford lives there, and new things are tried there
first. home-server gets a release only when the Commander says so.

| Part | How |
| --- | --- |
| **The start** | Empty: no Weirford, no worlds, no accounts. The first start writes a link that makes the administrator |
| **Reaching it** | Through Tailscale only. The game listens on the server itself, and Tailscale gives it a certificate and a name |
| **Beside the text game** | On a port of its own. Nothing else on the server is touched |
| **A release** | One commit, in a folder of its own. If it does not answer, the one before is put back |
| **Copies** | Every day and before each release: 14 on the server's disk and 14 on its second disk (another disk), and one command puts one back. Those on the second disk leave out sign-in links and sessions, but hold the salted password hashes |

How it is done is in `prototypes/walkable-game/ops/README.md`.

### A second screen beside it (for later)

*Asked for by the Commander on 2026-12-30, and not begun:* the 3D view on the desktop, and the map on an iPad next to it. Two pages can show one story already (`/walk` and `/`), but the map reads the story once, when it is opened, and then
only after something is done on it. So:

1. **The map follows by itself.** Every couple of seconds it asks whether anything has changed, and brings the place, the journal, the people and the moon up to date.
2. **A page that only shows,** at `/map`: nothing on it speaks or acts, so a stray touch does nothing in the story.
3. **The bare address opens the stories,** since the flat map has no way from it to the 3D view. The flat page that can be played on keeps an address of its own.

It needs no agy and changes nothing in a save. Whoever shows as playing in the telemetry must still be the 3D view, and not the page beside it.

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

### 5.1b The land has no end

*Ruled by the Commander on 2026-12-27, after walking to the edge of the first region: "No matter what direction the player goes or what they decide to do, the
world and the adventure must be infinite. It could be boring and at times feel like a walking simulator, but it doesn't matter, the player can come back the way they came."*

**How it works** *(built, `prototypes/walkable-game/src/wild.mjs`)*. The hex the player is in and the six beside it are made; on entering another, those beside
that one. Each follows from the seed and from where it is, and never from the way one came, so what is left behind can be forgotten and comes back the same.

| Part | Rule |
| --- | --- |
| **Heights** | One smooth land under everything. It takes up the first region's own heights at the rim, so that nothing there changes |
| **Water** | Each hex drains into its lowest neighbour. Springs feed creeks, which grow, end in lakes, or reach the sea |
| **Sea** | Wherever the land lies below nought. There is always land somewhere beyond it |
| **Towns** | About one to every 4.5 km, on dry land. The roads out of the first region lead to the places its people name |
| **Between** | Woods, moor and fields, paths, lone houses and things to find |

**Still to come** (§4b has the order): people in the towns (U), danger on the way (V), and the sea (W). The text game asks at creation *how often trouble turns violent*, 0 to 10,
and passes the number to the game master, who does as it sees fit; here code throws by it.

**The sea.** Anybody may try to cross by any means they can get: a boat bought, made or stolen, a passage, a raft, a swim. Storms, pirates, creatures, scurvy, hunger and boredom are
all fair. Losing never ends the game, as anywhere else.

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

### 5.7 Hills and mountains

*Agreed with the Commander on 2026-12-22. Step 1 was built on 2026-12-26, and step 2 on 2026-12-28.*

**The land always had heights; until step 1 the 3D view drew it flat.** The builder decides which way the water runs
first and shapes the ground round it. In Alderweir, seed 10001 *(measured)*: sampled ground lies between about 10 and
47 m, the creek falls from 34 to 8 m, roads slope 2% as a rule and 11% at worst, and the ground under a building
falls half a metre as a rule and 1.2 m at worst.

**Step 1: draw the hills that are there.** Nothing moves on the map, so stories already begun are safe.

- Ground, water, roads and bridges follow the heights, and the creek runs quicker where it drops.
- A building has a level floor on a stone base, with a step or two at the door. Insides do not change.
- Trees, people, fences and loose things stand on the ground, near and far.
- Whatever a hill hides is not in sight, and the game master is not told that it is.

**Step 2: mountains, for new regions only.** Here the land decides what may be where:

| | Rule |
| --- | --- |
| Water | Still first, with the land shaped round it. Steep streams, falls, and lakes in hollows. Never uphill |
| Buildings | Only on ground level enough, or on a terrace cut for them |
| Roads and paths | Go round by the gentler way, and so zigzag up a hillside |
| Trees | Thinner with height; none on a cliff |
| Animals | Each kind has a slope it can manage: a goat more than a cow |
| The player | Gentle ground as now, steep ground slower, and a cliff only by climbing it |

**What stops you must look as if it would.** The invisible barrier of 2026-12-22 came from a rule that nobody could see. The page and
the server use one rule for slopes, and a place that can only be reached over a cliff is a broken promise.

**No model calls in either step.**

**What the Commander settled on 2026-12-28, and how it was built:**

| | |
| --- | --- |
| **Which worlds** | New ones say how many mountains they have: none, some or many, chosen at creation or taken from the idea. One always stands in sight of the first town, which itself lies on gentle land. A world from before has them only from 30 km out, and whoever had already gone beyond 20 km keeps the land they know |
| **How big** | About 600 m. Trees thin out from 170 m and end at 330, and snow lies from 470. They are seen from miles away, through clearer air the higher they stand |
| **Cliffs** | Ground steeper than 1.2 m up for each along. Up or down one by E, or in words, with Might or a climbing skill: the higher the harder, and a rope makes it one step easier. A bad throw loses time, a very bad one is a fall that hurts and never kills. Whoever gets up cliffs on three different days learns to climb. A road, path or track is never a cliff |
| **Cold** | From 260 m up, faster by night, in wet weather and higher still. First it is only felt, after some three hours it hurts, and it never does more than hurt badly. A roof or lower ground puts it right by itself, a fire at once; in warm clothes only a night or foul weather on the tops gets through |
| **What is sold** | Every world with mountains sells something warm and a rope |

A stream falls with the ground and is white where it does. Ways are cut into the slope or built up on it, all those of one hex together, so that none hangs over another.
Test K: 1,000 mountain hexes in 100 worlds, with every door, open place and entrance walked away from without climbing.

### 5.8 Containers, trade and making

*Agreed with the Commander on 2026-12-22. All three steps were built in the prototype on 2026-12-26 and 27. What follows describes the game before that.*

**What there is today.** Alderweir's houses are full of chests, casks, boxes and tools that cannot be opened or used, and money is
one object, "a purse of county silver", with no amount. The original game has a real sum of money and a bag, but no
prices, containers or making.

**Code keeps the goods, the money and the prices. The game master plays the people.** Three steps, in this order, with stats (§5.9) between the first and the second:

| Step | What | Rules |
| --- | --- | --- |
| **1. Containers** | Open the chests and cupboards that are already drawn; put things in as well as take them out | Contents come from the seed, are saved once seen, and are secret until opened. Some are locked, with a key somewhere. Taking what is not yours is theft: whoever sees it talks, as they do now of any deed |
| **2. Trade** | Coins that are counted, and a price for everything | Sellers own real stock, which runs out and is made again by the day. Payment and goods change hands together or not at all. Haggling is talk: dice, your Charm (§5.9) and how the seller feels about you set the lowest price, and the game master never picks a number. Bartering uses the same values |
| **3. Making** | Make or improve a thing with the right materials, in the right place, taking time | Weirford has a forge, an anvil, a loom, an oven and a workbench. Stats and dice decide the quality: poor, sound or fine. A craftsman can be paid to do it instead |

**Quick and cheap:** opening, storing, paying the asking price and making a known thing are code, with no model call. Only
haggling and odd attempts, such as a lantern from a bottle and a candle stub, take a turn.

**It must not become bookkeeping.** One kind of coin, few materials, no weights to count (bulk, §5.9, is not a weight) and nothing that wears out. Each step
should feed the story: a debt, a theft or a rare part is something for a faction to act on.

**Robbers and the bank.** *Agreed and built on 2026-12-26.* A lost fight costs no money. A robber, who is somebody real and comes only in the dark, takes what is
carried and perhaps one good thing, and can be made to give it back. Money put by with whoever keeps it in this world is safe.

**Making, as built** *(2026-12-27, `prototypes/walkable-game/src/making.mjs`)*:

| Part | Rule |
| --- | --- |
| **What can be made** | The world's data lists it: materials used up, tools kept, a place to work at, a skill, how hard, how long. Code knows no thing by name |
| **How it turns out** | Poor, sound or fine, by the turn's dice, the stat and the skill. Nothing is ever ruined. Only somebody with the skill makes a fine thing, and some work, such as forging, cannot be done at all without it |
| **What quality does** | It is part of the name. A fine thing is worth half as much again and a fine weapon hits a little harder; a poor one is worth half |
| **Mending** | A blade can be bettered a step at a time with a whetstone |
| **A craftsman** | Does it at their own work, for half of what it is worth, with the player's materials; a friend asks half of that, and somebody who trusts the player makes it fine |
| **No endless profit** | A trader takes three, ever, of any kind of thing the player has once made |
| **Anything else** | Tried in words. The game master says only whether it could work; it can never be a priced thing, a key, money, a lockpick, or a better weapon than its parts |

**A gap to avoid, found in the original:** there, money and goods are changed separately, and money stops at zero. Somebody
with 5 coins can buy a 100-coin sword, and end with the sword and no coins. It is not fixed there yet.

### 5.9 Stats, fighting and weapons

*Agreed with the Commander on 2026-12-22, and built in the prototype on 2026-12-26, bags aside. The numbers are in `prototypes/walkable-game/src/fight.mjs`.*

**What there is today.** Alderweir has a stand-in: no stats, four states of health, and a flat 55% chance of winning a blow against
anybody. The original has four stats, health points and levels (`PRD.md` §5). In neither does it matter what you hit somebody
with. What Alderweir does well is what follows: people stay hurt or dead, factions turn on you, and word gets round.

| Part | Rule |
| --- | --- |
| **Stats and dice** | The original's, brought over rather than invented again: Might, Wits, Charm and Guile, renamed by genre, against its ladder of difficulties. They serve haggling, locks and making as well as fighting |
| **Other people** | Each has a simple strength, weak, able or dangerous, that follows from who they are and can be guessed by looking |
| **Objects as weapons** | Three levels, set by code when a thing is made: no use (a feather), handy (a poker, a bottle), a real weapon (a sword, a pistol). A better one hits harder. Carried openly, it makes people wary |
| **Who starts it** | Others may too. A faction that hates you can send somebody, and you can fight, run, talk or pay |
| **What follows** | As now: wounds last, a loss leaves you hurt, and poorer only if it was to a robber, but never ends the game, and people hear of it |

**How much you can carry: bulk, not weight.** *Agreed with the Commander and built on 2026-12-26: the limit is one bulky thing, and one more for every 3 points of Might.*

- Small things, such as letters, keys and feathers, never count. Only bulky ones do: a cask, an anvil, a sword.
- Bulk belongs to the thing's own record and is set by code or the world's data, never by the game master. A thing nobody has described is small.
- **Might** sets how many bulky things you can manage. When your arms are full you are told so, and you put something down or store it.
- Being full never loses anything. What somebody hands you then lies at your feet, and a story already over the limit keeps what it has but
  picks up nothing more that is bulky.
- **Later, bags:** a backpack adds room, and is itself a thing that can be found, bought, made or stolen. A bag of holding does the same and holds far
  more, only in a world whose data says there is magic. A bag inside a bag adds nothing.

**A fight stays turn by turn and in words,** one model call a turn, with the dice rolled first. Fighting in real time would need animation and is
not planned. Anything stronger than bare hands comes from the object's record, never from the game master's say-so.

**Remedies** *(built 2026-12-28)*. The Commander: what hurts people had been added, and nothing that heals them but a night's sleep. Three strengths, since there are four states and no points:

| Strength | Such as | What it does |
| --- | --- | --- |
| Simple | a bandage, a leaf poultice | One step better, in ten quiet minutes, so not in a fight; and once until one has rested, or cheap cloth would make every fight harmless |
| Good | a salve, pills, a first-aid kit, a mending draught | One step at once, also in a fight, where it costs the turn |
| Strong | a surgeon's roll, a trauma injector, a healing potion | Well again at once. Rare and dear |

How well it was made moves it one strength up or down, and a poor bandage may do nothing. Potions are only where magic is real; where people merely believe in it, somebody sells a miracle water that is water, and the page does not say so. Healers sell all of them, and whoever keeps
the biggest shop has the simple ones, or also the good ones where there is no healer. Anybody can roll a bandage; the better things take a healer's skill, which healers teach, or one of the player's own that amounts to it. Every dungeon has at least one, more in a harsher world, and better ones further in. They can be used on anybody
who is hurt, and people remember it. They are laid over a world when it is loaded (`src/remedies.mjs`, `data/remedies.json`), so older worlds have them and no save is changed.

### 5.9b Skills

*Agreed with the Commander and built in the prototype on 2026-12-26.* The Commander: "I don't want a rigid list of skills, but one that makes sense for the world and the character."

| Part | Rule |
| --- | --- |
| **What a skill is** | A name, a line on what it covers, the stat it leans on, any tools, and a level: beginner, able, master. The code knows none by name, so bee-keeping is thrown for like any other |
| **Where they come from** | Up to three of the player's own, in their words; everybody's trade, from the world's data; and pastimes the game master invents for people, which then stay true |
| **Who decides** | Code throws the dice first. The game master says only whether the skill fits, and names it, and the page shows it |
| **Learning** | From people, in three lessons on three days, for money, a favour or friendship. Using a skill improves it |
| **Locks** | Only with the skill and the tools, once a day for each lock. Those who know hide it. Without it, there are still keys and force |

**Making (test N) comes after the languages (§5.9c) and leans on these:** a skill such as candle-making has little use until things can be made.

### 5.9c Languages

*Agreed with the Commander on 2026-12-26. Step 1 is built in the prototype.* The Commander: "if you started an adventure in English it stays in English."

| Part | Rule |
| --- | --- |
| **The story's language** | Chosen when its world is made, and never changed. The telling, what people say, the journal, the names of things and what the player types |
| **The interface's language** | The player's own choice, at any time. Buttons, headings, help and refusals. It may differ from the story's |
| **Fixed names** | Everything has one hidden English name in every world, by which code draws, sorts, weighs and saves it, and a name in the story's language beside it |
| **Sentences** | None in the code: a folder for each language, with its own grammar. A new language is a new folder |
| **The game master** | Is always briefed in English, and tells in the story's language |
| **Spanish** | As spoken in Mexico; the interface says "tú" |

**Step 1, built:** the interface in both languages, every sentence code tells in both, and fixed names. **Step 2, built on 2026-12-27 with world creation:** the question itself; a world written
in Spanish, with both names for each thing, those agy invents in play included; agy telling in Spanish; and, for each language, the rules that read words: sums, promises, threats and
offers in what the player types, and secrets, compass words and slips by liars in what agy writes. **Those last are the risk:** a weak check lets a liar give themselves away.

### 5.10 Companions, and Old Barnaby's kick

*Agreed with the Commander on 2026-12-22, settled further and built on 2026-12-27.*

**Where it comes from.** In one of the Commander's text stories, Old Barnaby the donkey is talked into kicking an
attacker, and sends him flying. The original has no party: the game master just keeps mentioning whoever is along, so
nothing guarantees that they are still there.

**A companion is somebody whose place is "with you".** Everybody already has a place by the clock, which can be overridden.

| Part | Rule |
| --- | --- |
| **Joining** | You ask. They decide by how they feel about you, what they want and what their faction thinks; some want paying |
| **Travelling** | They walk behind you, come through doors, and wait where they are told |
| **Helping** | Each brings something of their own: strength, a trade, knowing the country |
| **A mind of their own** | They object, quarrel with each other, and leave if you cross them |
| **How many** | At most two people and one animal. Everybody present makes the briefing longer and easier to muddle |

**Settled on 2026-12-27:** they can die only as the violence dial allows, and never on a crossing; in a fight they act by their own nature unless told; and
somebody badly wronged may rob or attack the player, not only leave.

**As built:**
- **Asking** is talk, and code has decided the answer: how they feel about the player counts most, then how settled they are and the dice. Strangers rarely come, and only for pay. A wage is agreed to on the page and paid each day.
- **They object first.** Each is strict, plain or easy-going about theft, locks and violence, by the seed. What bothers them they say; they go only if it is let lie or happens again.
- **They are worth having:** more arms to carry with, their own trade, the places of their own town, a blow in a fight and now and then a blow taken. Fares and food cost more. On a crossing one goes a little faster and comes to less harm.
- **Private business is still told in front of a companion,** who steps aside, unless they belong to that side's enemy.
- **Every kind of world has a beast of burden and a stray** in each town: donkeys and dogs, a goat under the ground, a cargo machine with a temper in the station. The one is bought, or led away; the other is won with patience or food. They never walk into trouble without showing it.

**Animals can be asked to do things.** Each kind has a strength, a temper and a few things it can do, and the player thinks of the use. The rule is
never "donkeys kick this man", so uses nobody planned for work too. Persuading an animal is a roll, and a carrot helps.

**A blow can move somebody.** Code picks a clear spot a few metres back, puts them there and leaves them hurt; the 3D view shows them thrown.
They cannot go through a wall, and land in the creek only if it is behind them. Shoving, tripping and throwing use the same rule. The game master tells it and never
says where they land.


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

**Built on 2026-12-28** (`src/telling.mjs`, `src/ken.mjs`):

- **Sounds have something real behind them.** A workplace is heard only while somebody is at work in it, and an inn only while there is company. In a house one hears whoever else is
  really there, and in the dark whoever goes by. Each says where it comes from, and none comes twice in a short while.
- **People know what they would know.** Whoever is asked after somebody says what they can see from there, where they would look at this hour by that person's habits, or that they do not know them. They may be
  wrong. Nobody is told where anybody really is.
- **A no follows from why.** There are ways of saying it for a thing that is missing, a door that holds, a claim that is not so, a feat beyond anybody and people who will not have it. They go round, and the game master is
  shown how the last ones began.
- **The player may ask the game master itself something,** by beginning with "Game master" or "GM" ("máster" or "narrador" in Spanish). It is told only what the player knows, so it can let nothing out. No time
  passes, nobody in the story hears it, and it is not remembered.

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

**Factions belong to places.** Some matter in one town, others across a region, a nation or a galaxy. The Factions page (G, built)
shows those that matter where you are, and folds the rest away by place. How much it tells you beyond what you were told depends
on your Wits.

Moves happen in real places with real people, so you can walk into one. The game master is told only
what has happened, never what is planned, because nothing is.

### 7.2 A story that can find you

If the story waits to be walked into, it may never start. Faction moves reach you as rumours, letters,
smoke on the horizon, or somebody following you. The briefing says how long it has been quiet, and
offers one. Nothing may move you, or change ground you have seen, to do it.

### 7.3 What people hide

*Built on 2026-12-26, from the Commander's play and idea.* **Everybody's words, wishes and deeds are kept apart.**

| | Who decides | Can it be relied on? |
| --- | --- | --- |
| What they say | The game master, within what code lists for them | Not always. Some are guarded, some lie, and one serves another side |
| What they want | Code, once, when the story begins | It never shows in words, unless they own up |
| What they do | Code, by what they want | **Yes.** It leaves meetings, witnesses, leaked plans and failed errands |

A lie is always made and recorded by code, so that it can be caught. Errands have time and secrecy too: nobody asks for an answer before there was time for one, or speaks of
private business where others can hear.

### 7.4 What people are to each other

*Agreed with the Commander on 2026-12-26, built on 2026-12-28 (`src/bonds.mjs`). The old draft on the local branch `ties-draft` is no longer needed.*

People have feelings about the player and loyalties to a faction, and ties between each other: friends, rivals, families, and love, including
the kind where C loves D, who loves E.

**One number, 0 to 16,** for what one person feels about another: 0 is hate, 8 is indifference, 16 is love.

- **It is only kept where there is something to keep.** People who do not know each other, or do not care, have no entry, and count as 8. That saves space, and
  keeps the briefing short.
- **It goes one way.** C may feel 16 for D while D feels 9 for C. A love polygon is nothing more than that.
- **Family is kept apart from feeling:** somebody can be your daughter and still dislike you.
- **It moves with what happens,** slowly: a kindness, an insult, a betrayal found out. The player's own standing keeps its scale of -3 to 3.
- **Settled when a story begins,** by its seed or its own data, for whatever people it has.

**What it is for.** People act on it, and code decides how:

| Because of it | For example |
| --- | --- |
| They shield somebody | A father keeps quiet, or lies, about what his daughter did. Code makes the lie, as in §7.3 |
| They hold it against you | Hurt somebody's wife and he turns on you, once word reaches him, whatever his faction thinks |
| They do something about it | They linger outside a door, leave a gift, settle a score. Somebody may see it and talk |
| They colour what they say | They are glad to pass on anything against somebody they cannot stand |

As with liars, the game knows who feels what, the page is never sent it, and the player finds out by watching and asking.

**As built:**

- **Who gets what.** Everybody in every town of every kit, from the seed: some parents, couples, brothers, sisters and cousins; a chain of loves; sometimes two who love each other across
  a quarrel; friends; and people who cannot stand each other, with a reason. Married people share a house. A world can say it all itself (`data.bonds`). Whoever speaks of a family of
  their own in what is written about them, has taken vows or lives as a hermit gets none here.
- **Older stories** get the feelings, but no family for anybody the player has met, since they never spoke of one, and nobody moves house.
- **Shielding.** Plain people keep quiet about what somebody dear to them did, and it comes out only under pressure. The guarded and the liars tell it with somebody else in it.
- **The player's own deeds.** Word of a blow, a theft or a killing, and of a wound seen to, reaches those who care about whoever it was done to, each at their own time, and moves what they feel for the
  player. Somebody who cannot stand the victim is quietly glad. If it was bad enough, one of them comes to have it out, once: in words, or with their fists where the world is violent
  enough and it was worse than a blow. No money settles that.
- **Among themselves.** Somebody in love lingers, leaves a present, or is met by the other, and may be seen at it. Whoever fought somebody may have to answer to those who care for them. Both are real events, so they are news.
- **What moves a number:** a fight, a wrong, a meeting, and the player's words, one step at a time and only if the dice allow it; telling somebody of a betrayal that is proven costs four. The reason is written down. Friends never drift into love.
- **What the player learns** goes into the journal and onto the person's card, once somebody has said it. Love is owned to only when it is drawn out.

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

## 8b. Peoples, and hidden natures

*From the Commander's idea, talked over on 2026-12-29. All five parts are built. The plan is in `docs/plan-peoples.md`.* The tone is that of *Enemy Mine* (1985): two who are
enemies by habit, until they have to share a shelter.

**Settled with the Commander:**

| | |
| --- | --- |
| **Peoples** | Orcs, goblins, dwarves, elves and others live in the world, with factions of their own |
| **Nobody is hostile by birth** | Some are hostile and some are not, for reasons of their own |
| **A people remembers** | Whoever goes about killing orcs finds the orcs turning against them |
| **Hidden natures** | A nahual is not a people but something a person secretly is, as in the folklore. So are vampires and werewolves |
| **They are rare** | At 0 there are none. At 10 they are still very rare |
| **They have an agenda** | Each wants something of their own, and is not necessarily hostile |
| **Chosen at creation** | How common they are is asked when a world is made, and the player may be one |

Everything below is how that would work. What we proposed, and the Commander agreed to, is listed at the end.

### Three layers, never mixed up

| Layer | Decides | Today |
| --- | --- | --- |
| **The person** | Temper, ties, what they hide, how they feel about the player | Built |
| **The faction** | What it wants, who it is against, who comes to warn or fight the player | Built, -3 to 3 |
| **The people** | Looks, names, customs, and one shared memory of what the player did to them | New |

A people has no goal, no enemy and no temper written down anywhere, so nothing in the code can make "all orcs" attack. One orc clan robs travellers and another runs the mill. A faction may have
members of several peoples. What people *believe* of each other is another matter: somebody may distrust every orc and be wrong, as with magic (§4b, what is real and what is believed).

### What a people is

Data, in `data/peoples.json`, and none known to the code by name:

| Part | What it says |
| --- | --- |
| **Body** | Height, breadth, colours of skin and hair, ears, tusks, nose. Out of a fixed list of parts, drawn by code on the figure there is now |
| **Names** | First names and surnames of their own. No two peoples sound alike |
| **Customs** | One courtesy and one offence. Keep the one and a stranger warms to you; the other is taken badly, and people say why |
| **One gift, one limit** | Things that change how one plays, not a heap of bonuses |
| **Where they live** | Towns of their own, or a share of everybody else's |

| Ready-made | Gift | Limit |
| --- | --- | --- |
| **Orcs** | Carry one big thing more | Eat twice as much on a crossing |
| **Goblins** | Can make things with one part missing. What comes of it is makeshift: it serves, but nobody buys it, and nothing better can be made of it | Carry one big thing less |
| **Dwarves** | Notice traps in the dark | Seasick from the second day to the fifth |
| **Elves** | See danger on the road from further off | Wounds take twice as long to heal |

**Any other people the player asks for** ("fox-folk", "people of glass") is written by the game master in the same call that writes the world, out of the same fixed parts, as those who live below are now. Code checks it, and leaves
out what will not do. In a space station the same thing gives aliens.

### How many

**A dial, 0 to 10, apart from magic:** a world may have dwarves and no spells. Left alone it stands at 0, unless the idea or the wishes speak of such a people. At 0 a world is exactly what it is today.
From the seed, every town is of humans, of one other people, or mixed. At 3 about one town in three has some of another people; at 10 humans are one people among several, and most towns are mixed.

### What a people remembers

Every wrong and every kindness done to somebody because the player chose it is written down once, with its weight, place and time. What a given person makes of it depends on whether **word has reached them**.

| Deed | Weight |
| --- | --- |
| Killing somebody who did the player no harm | 3 |
| Beating somebody senseless who did the player no harm | 1 |
| Killing somebody senseless who had attacked the player | 1 |
| Fighting back, and leaving them alive | 0 |
| Saving somebody's life, or a great deed for a town of theirs | -2 |

| Known weight | What those who have heard it do |
| --- | --- |
| 0 to 2 | Nothing |
| 3 to 5 | **Wary.** They ask about it, and prices are worse |
| 6 to 9 | **Shut out.** No trade, no lessons, nobody goes along |
| 10 to 14 | **Turned away.** In a town of theirs somebody stops the player and tells them to go. Nobody is locked in, and one may still walk through |
| 15 and more | **Hunted.** Somebody comes for the player: with a weapon where violence is 5 or more, with a demand for the blood price where it is less |

- **It travels.** Word goes at the pace of all news, so a town far off has not heard, and one very far off never will.
- **Nobody saw it, nobody knows,** as with theft (below).
- **It is not unanimous.** A friend among them asks for the player's side first. An enemy of the dead may be pleased. What one person feels always counts for more than what their people does.
- **It is asked about before it is acted on.** Whoever is wary says why, so the player is never punished for something they cannot name.
- **It can be mended:** by a blood price, by deeds, and slowly by time. The last of it goes only with the first two.
- **It holds for every people, humans too.** Kill enough humans in an orc country and they will hear of it.
- **The player's own people do not count double.** Being an orc opens some doors at first, and closes them as fast.

### A killing that nobody saw

*Settled with the Commander on 2026-12-29:* "When we steal something and no one sees, no one knows, it should be the same with killing." This holds in every world, with other peoples or without.

- **The dead tell nothing.** Neither faction, family nor people learn who did it, and an unseen beating just before it is forgotten with them. Whoever goes along with the player and saw it knows, and keeps it to themselves.
- **The body** is found the next morning if it lies in a house, or near a house or a road. In the wilds or under the ground it never is. Then people know that somebody is dead, and not by whose hand.
- **Suspicion needs a reason:** the player was seen near the place at about that time, or was known to have quarrelled with the dead. Without one, nobody ever wonders.
- **They ask where the player was.** Nobody knows the minute, only "in the small hours" or "in the evening", so **an alibi is having been seen elsewhere in those hours** by somebody who is alive and no companion. The player has to think of it: the game never says that there is one. Anything else is a lie, and
  believed only if Guile and the dice allow.
- **A poor answer, or walking away twice, makes the player suspected and never more:** the dead one's faction and those dear to them think a little less of the player, and their people keep it at a third of a murder. A true alibi, or a believed lie, clears it, and that goes round as well.
- **Owning up is believed.** From then on it is known like a killing that was seen.

### Hidden natures

Nahuales, vampires and werewolves are **somebody first**: a baker, a member of a faction, anybody's cousin, of any people. What they are is kept as liars and double agents are (§7.3): the game always knows, the page
is never told, and it is found out by watching and asking.

| | Nahual | Vampire | Werewolf |
| --- | --- | --- | --- |
| **What they are** | Somebody who can become one certain animal, their own for life | Somebody who died and did not stop | Somebody who changes when the moon is full |
| **When** | By night, when they choose | Always | Three nights a month, wanted or not |
| **What gives them away** | An animal where none should be. Wound it, and the person is hurt in the same place next day | Never seen by day, a cellar with no stores, somebody pale and tired in the morning | Three nights nobody can account for, torn clothes, a locked shed |
| **What holds them** | The animal can be caught or hurt like any other | Daylight weakens them and drives them in. A door they were not asked through stays shut to them | They do not know friend from stranger, and remember little |
| **What they might want** | To watch over a place, to settle a wrong by night, to teach somebody before they die | To be left in peace, to find another of their kind, to look after a family that thinks them dead | To be cured, to be locked up in time, to know what they did last month |

- **Each has one aim of their own,** picked by code from a list, and acts on it at night as real events with places and witnesses. Whether anybody is harmed goes by the violence dial. At 0 nobody ever is: vampires feed on
  animals or on somebody willing, and wolves stay in the woods.
- **Hostile only for a reason,** such as being hunted, betrayed or cornered. Somebody who keeps such a secret well may have a friend for life.
- **How many: a dial of their own, 0 to 10,** so that a world of humans can have its one vampire. At 0 there are none. At 10 about one town in four has one person like that, which is one in forty; at 5, one town in eight. Never two in a
  town unless they are why the other is there. Left alone it stands at 0, unless the idea or the wishes speak of them.
- **Which of the three** goes by the kit: mostly nahuales in Mesoamerica, vampires in the Victorian one, werewolves in the medieval one. Any may turn up anywhere.
- **Above 0 they are real,** whatever the magic dial says. Whether people *believe* in them is the other question, as always (§4b). At 0 there may still be talk, and it has a plain cause.
- **There is a moon.** It has a phase, 28 days from full to full, the same in every world and counted under a roof as well. It is on the page, so that a careful player can work it out.
- **An animal is a creature of its own** to the page and to everybody, with nothing that joins it to the person, who is simply not at home. *(built 2026-12-29)*
- **People may gossip as they like** about such things, and be right or wrong. What is refused is anybody, the narrator above all, saying it of the one who is.
- **A town may learn of it** by the player's words or their own eyes. What it does then goes by belief and by the dials: from awkward silence to torches.

### What they ask of the player

*Built 2026-12-30, after a trial with the real game master showed that they asked for things which then did nothing.* Only somebody whom the player has found out asks anything, in private, and it is never a duty. Agreeing takes plain words, and is
written down as a promise. What comes of it is settled by code:

| They ask | What the player does | What comes of it |
| --- | --- | --- |
| **To be locked in** | Bolts them into the shed at dusk, on each of the three nights | They stay in, whatever they say through the boards. Open too soon, and what comes out is not them. A night let go by is remembered |
| **A cure** | Brings the strongest remedy there is | They are only somebody from then on |
| **To know what they did** | Finds out and tells them | They breathe easier; or, if somebody came to harm, ask to be locked in |
| **To teach somebody** | Takes three lessons on three nights | They offer to hand it on. **It is offered, by hand, and never befalls the player** |
| **Another of their kind** | Brings word of one, from any land | They set out, and come back in ten days a friend |
| **To watch over a place** | Keeps quiet, and brings word of trouble | Robbers keep away while they are about |
| **Quiet, for a wrong they are settling, a family, or peace** | Says nothing for a week | A thing is given back, or a purse is found on a windowsill |

A werewolf does not wait until the player looks away: they get up, go out without a coat, and come in barefoot with the light.

### Being one

The player may be of any people, and may have a hidden nature, chosen at creation. It costs nothing and has its gift and its limit.

**Being of a people is built (2026-12-29).** The choice is among the peoples of the world that was drawn, or of the shared world one joins, and is not asked where there are none. The player sees from the height of such a body. Their own people trade with them a little more kindly until there is something against them.

**Having a hidden nature is built (2026-12-29).** The choice is offered in every world, since an offer made only where there are such people would give them away; in a world without them it is real for the player alone. As built:

- **The animal** is nobody anybody knows: whoever sees it has not seen the player, so it is no alibi and no evidence. What was carried is out of reach until the change back, and never lost.
- **The three nights** stop the clock with a warning shortly before nine, and are then settled by code. Safe is under the ground, more than 600 m from any house, or bolted in, which holds three times in four, and always if somebody who knows does the bolting. Whoever the wolf kills is found in the morning, and the player may be asked where they were.
- **Hunger** wears the vampire down after three days and more after five, and no further. By night in the wild there is always an animal to be found.
- **Whoever sees it, or is told, knows,** and word goes round as of anything else. A friend keeps it if asked. Somebody of the same nature may own up in turn.

| | Can | Has to |
| --- | --- | --- |
| **Nahual** | Become their animal at night: pass unnoticed, run faster, slip through where it fits. It can carry nothing and say nothing | Bear its wounds as their own |
| **Vampire** | See in the dark, and be stronger by night | Feed every few days. Weak by day under an open sky |
| **Werewolf** | Be far stronger on the three nights | Be somewhere safe by then, or read in the morning what they did, as code settled it by the violence dial |

**Nobody dies of it,** as in every world. **Saying it does not make it so:** who one *is* can be changed at any time (§4b), but not one's body, so an elf who says they are an orc is an elf with a story. **A people meets the player as
one of their own or as a stranger,** and what they first expect is only that.

### What does not change

- Stories already begun, and worlds already made, stay as they are, their new towns included.
- A world with both dials at 0 is the same to the last name as it would have been before.
- No call to agy is added. The one that writes a world has more to say, and only if there are peoples to write.
- Code decides who, where, how many, what is known and what is done about it. The game master tells it.

### Proposed by us, and agreed by the Commander on 2026-12-29

1. Two dials and not one, so that hidden natures do not need orcs.
2. Both at 0 when nothing is said.
3. The gifts and limits, the weights and steps of a people's memory, and the share of towns. They are first guesses, to be measured and played.
4. No bite and no curse turns the player into anything. If that is wanted, it should be offered and never befall them.
5. ~~Killing somebody costs the player with that person's *faction* at once, seen or not.~~ Replaced the same day by the Commander: what nobody saw, nobody knows.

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

### Things and bodies that look like what they are

*Agreed with the Commander on 2026-12-22.*

Today every object and person is put together from spheres, boxes and tubes, and people look like chess
pieces. The aim is about *Vice City* (2002): simple shapes, outlines you recognise, good painted
textures. A hinge should look like a hinge, and coal like coal. Not realism.

*Small things were done on 2026-12-26 (test H); furniture and people were not.* **Things come from shape recipes.** Code gets a few more ways to make a shape: cut from an outline, turned as
on a lathe, chipped or worn, bent or twisted. A recipe says how to use them, such as *two plates, five
holes, one pin, rusted iron*. A model writes it once and code draws it from then on. The same method
serves any genre, with no packs to buy and no clash of styles.

**People come from a few shared bodies.** One jointed body each for men and women, stretched to be thin,
stout, old or tall; clothes as separate pieces with painted textures; a face that matches the portrait; and ready-made
movements for walking, sitting, talking and working. Animals would work the same way, and the world must place
them before anything draws them, so that the game master knows of them too.

**Quick and cheap to build is a requirement, not a hope:**

| Limit | Why |
| --- | --- |
| No model call while playing. Recipes are written when a campaign is made, about ten to a call, and shared by every campaign that has the same thing | Turns stay as fast and cheap as now |
| One retry for a bad recipe, then today's plain shape | A missing hinge never holds up a game |
| Textures made by code, as now, not painted by a picture tool | No cost for each object or villager |
| Bodies and movements are free ones that may be published (CC0 or similar), not made by us | Modelling and animating people is slow, skilled work |
| Only what gets looked at closely: things you can pick up first, then furniture | Most of the region is seen from afar |
| No drop in smoothness in a full village | It runs in a browser |

**Outside 3D generators are the fallback**, for the odd thing no recipe can manage, such as a carved idol. The good ones cost
money or need more memory than the M4 has, so none is assumed.

### What it costs

| Work | Cost |
| --- | --- |
| Building, walking, insides, coming back, faction moves | No model calls |
| A turn | One call. In test F: about 30 s, and up to 25,000 tokens as agy counts them *(measured)* |
| A rewrite | One more call, so another 30 s or so |
| A recipe | One call per kind of area, not measured |
| A portrait | About 40 s in the background, and a quarter of one percent of Codex's five-hour allowance *(measured, roughly)* |
| Shape recipes | Aim: one call for ten things, once. Not measured |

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
| **H · The shapes** | Do things look like what they are, cheaply? Ten objects from Weirford, the hinge and the coal among them, each beside today's version | The Commander can name at least 8 of the 10 without a label, from at most three model calls in all | **Passed by the Commander** on 2026-12-26, with 7 of the 9 that counted: believable once named is enough, so the game names things and describes them |
| **I · The bodies** | Do people stop looking like chess pieces? Three villagers on shared bodies, standing and walking beside today's | The Commander says so, and a full village is as smooth as before | **Shelved by the Commander** on 2026-12-27, who has grown fond of how people look. Animals follow the same style |
| **J · The hills** | Does drawing the heights make the region better to walk in, with nothing floating, buried or out of reach? Step 1 only | Code finds no door, person, tree or bridge off the ground anywhere in 100 regions; the village is as smooth as before; the Commander prefers it to flat | **Passed** on 2026-12-26: 100 regions, no faults, and the Commander: *"The hills look great!"* No model calls |
| **K · The mountains** | Does step 2 always make sense? | 1,000 mountain regions with no broken promise, as in test E, and the Commander wants to climb one | **Code's half passed on 2026-12-28**: 1,000 mountain hexes in 100 worlds. The Commander's climb is still to come |
| **L · The chests** | Is opening things worth doing? | In 100 regions code finds nothing lost, doubled or given away before it is opened, and no key locked in with its own lock; the Commander opens ten and wants to open more | **Passed** (2026-12-26, no model calls). The Commander, after trying it: "It works. I like it." How many they opened was not counted |
| **M · The market** | Does trade hold together, and is haggling fun? | In 10,000 random trades no coin or thing appears or vanishes by itself; the Commander haggles five times and it feels like talking to somebody | **Code's part passed** (2026-12-26, no model calls). The Commander's five not yet |
| **N · The workshop** | Is making things worth the trouble? | Nothing can be made and sold for endless profit; the Commander makes three things and uses one | **Built 2026-12-27; the first half holds in tests.** Passed by the Commander on 2026-12-27: "It works. I like it." |
| **O · The fight** | Do strength and weapons matter, and is a fight worth having? | In 10,000 fights played by code alone, a stronger opponent wins more often, a better weapon helps, and none is hopeless or certain; the Commander fights three, one of them started by somebody else, and says so | **Code's part passed but for one thing** (2026-12-26, no model calls): somebody strong or well armed is all but certain to beat the weak. The Commander's three fights not yet: picking one is out of character for the surveyor, and the Commander chose to go on to M |
| **P · The party** | Do companions stay real, and are they good company? | In 1,000 journeys by code alone, no companion is lost, left inside a wall or in two places, and nobody thrown lands anywhere they could not stand or fall; the Commander travels twenty turns with one and would miss them | **The part code can answer passed on 2026-12-27.** The Commander's twenty turns are still to come |
| **Q · The second world** | Does all this work in a world nobody tuned it for? Another genre, made from the player's answers (§4b) by three or four calls | It starts and plays 30 turns **without a line of code changed for it**; a script finds no word of Alderweir in it; the Commander wants to go on | Not run. Three or four calls to make it, then the turns |
| **R · The ties** | Do feelings between people make the story better? | In 100 stories by code alone nobody has two feelings for the same person, a family that cannot be, or an entry of 8; the numbers move only for a reason that is written down; the Commander works out a love or a family secret by playing, and says it was worth it | **The part code can answer passed on 2026-12-28.** The rest is the Commander's |
| **S · The languages** | Does a story hold together in Spanish? | Step 1: a made-up language shows no English left in what code tells. Step 2: a new world plays 30 turns in Spanish; code finds no secret let out in either language; the Commander reads ten turns and says they sound right | **Step 1's code part passed on 2026-12-26.** Step 2 about five turns, then the Commander's ten |
| **T · No edge** | Can one walk for ever, in any direction, and come back the same way? | Every road, creek and hill meets at every join; a place is the same whenever it is seen; no stutter; the Commander walks out and does not find the end | **Passed by the Commander** on 2026-12-27, after walking to a house past the old edge: "I like it, I think it works." |
| **U · Somewhere to arrive** | Is a town beyond the first region worth reaching? Its own people, factions and troubles | One town is made by agy as the player nears it, once, and plays 20 turns; its story owes nothing to the first; the calls are counted | **Two towns written and three turns played in each on 2026-12-27**, one call and some 26,000 tokens a town. The twenty turns are the Commander's |
| **V · The road is not safe** | Is travel as dangerous as the world was asked to be? | At 0 nothing on the road ever turns violent; at 10 a day's walk is a real risk; code measures both over 1,000 journeys, and the player can always talk, pay, hide or run | **The part code can answer passed on 2026-12-27.** What it feels like is the Commander's |
| **W · The sea** | Can one try to cross it, by any means they can get? | A boat can be bought, made, begged a place on or stolen; a crossing can meet a storm, pirates, a creature, scurvy, hunger or plain boredom, and a desert or the ice its own; none ever ends in death, and there is always a far side: 1,000 crossings of each kind by code alone | **Some 5,200 crossings passed on 2026-12-27**, none ending in death. What it feels like is the Commander's |
| **X · The free player** | Can one ignore everything? | In 1,000 games by code alone, a player with no ties, in worlds with no decision, no lost thing and sometimes no faction, walks off and is never stopped, chased or stuck; the Commander says "I am a hunter", leaves, and is let go | **Code's half passed** (2026-12-27, no model calls): 1,000 games, nobody stopped, chased or stuck. The Commander's turns are still to come |
| **Y · The kits** | Do mixed worlds hold together? | 200 worlds mixed at random from two kits: nothing without a price, a shape or a place, and test E's promises kept; the Commander looks at five and can tell them apart | **Half passed, 2026-12-27:** the 200 hold together, and the Commander has yet to look at five (`node tests/mixed.mjs`). No model calls |
| **Z · The passage** | Is a closed place a world, and is leaving it easy? | 1,000 stations with every room reached and no way out but the dock; a passage there and back finds both ends as they were; the Commander takes a shuttle | **1,002 stations and refuges passed on 2026-12-27.** The Commander's shuttle is still to come |
| **AA · Side by side** | Can several people play at once and never touch each other's story? | In 1,000 mixed runs by code alone, stories in one world and in several, no story ever changes by another's move; a distant town comes out the same whoever nears it first, whatever they did before; two who near it together cost one call | **Passed by code on 2026-12-27**, over some hundreds of mixed moves in place of 1,000 runs |
| **AB · The door** | Does an account keep others out? | Code tries every page and request with no session, an ended one and somebody else's, and gets nothing; used and old tokens fail; no password or token is in any file or log; the count of calls is right for each person | **Passed by code on 2026-12-27** |
| **AC · The same first day** | Is a shared world really as first made? | A story begun after its maker has played 200 turns is the same as one begun before, tales apart, and no page gives away a secret | **Passed by code on 2026-12-27** |
| **AD · The tales** | Are they worth hearing, and do they harm nothing? | In 1,000 worlds no tale kills one of the world's people, lets out a secret or carries a player's own words, and small deeds leave none; with tales or without, the world is the same; the Commander meets one and likes it | **The part code can answer passed on 2026-12-27.** Whether they are worth hearing is the Commander's |
| **AE · The way down** | Is a dungeon worth going into, and does it keep its promises? | In 1,000 dungeons by code alone every room is reached, no way out is lost and no trap bars the only way; nothing real is there that the world's settings deny; at violence 0 nobody dies; the first lands of older stories are the same as before. The Commander goes into three, in different worlds, and wants to go into a fourth |
| **AF · The peoples** | Do other peoples belong in a world, and are they more than costumes? | By code alone the share of each people follows the dial, everybody has a name, body and clothes that fit, and with the dial at 0 every world is the same as before; the Commander visits three towns and can say what sets one people apart from another without looking at them | **Code's part passed on 2026-12-29**, over 40 whole worlds and many thousand towns by the rules alone, and 200 worlds without peoples unchanged to the letter. The three towns are the Commander's |
| **AG · The memory** | Is what a people makes of the player fair? | In 1,000 stories by code alone nobody acts on what they could not have heard, no single deed gets anybody hunted, defending oneself never does, and there is always a way back; the Commander wrongs one people, notices, and thinks it just | **Code's part passed on 2026-12-29**, over 300 stories of deeds and 200 of unseen killings. The rest is the Commander's |
| **AH · What some people are** | Can a secret nature be found out, and is it kept until then? | In 1,000 worlds the share is as §8b says, and none at 0; nobody is harmed at violence 0; every one of them leaves something true to find within a month; no page, picture, tale or telemetry gives one away. The Commander finds one out by playing, and says it was worth it | **Code's part passed on 2026-12-29:** a month in twin worlds, with a secret one and with that cut out, in each of the three natures, and no difference in anything sent but where somebody stood and could see it. The rest is the Commander's |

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

**Languages before N** (the Commander, 2026-12-26): each new feature adds sentences, so it gets dearer the longer it waits. From here on, every feature is written in both.
**If E fails,** the builder is fixed and E is run again: it is ordinary code.
**R can come any time after Q,** since feelings must be made for a new story's people as well.
**Every rule must serve new stories, not this one** (the Commander, 2026-12-26). What belongs to one story lives in its data: who the player is, what they decide, their
money, where people gather, what an errand looks like, what can be heard. Test Q proves it, and should come before much more is built on Alderweir alone.
**From here the order is that of §4b:** X, Y, Q with S, U, V, AA to AD, Z, W, and then P, so that companions have somewhere to travel.
**The order is L, O, M, N.** Containers need nothing else; haggling and making need stats, so O comes before them. M and N each go
ahead only if the one before was worth having. P needs O, and may come before or after trade; animals join once the world has them.
**J comes before K**, and K only if the Commander still wants mountains after walking the hills.
**H comes before I:** it is quicker, and shows whether shape recipes work at all. None of H to P starts until the
Commander calls its phase; world generation and the interface come first. **If H fails,** it gets one revision; after
that, keep today's shapes and try free ready-made models instead of spending more on recipes.
**If F fails,** it gets one revision and one more run. If that fails too, stop: a world the story
cannot describe truthfully is not worth drawing in 3D.

| Phase | What | Useful alone? |
| --- | --- | --- |
| **1 · World** | Region sketch, recipes, builder with insides, ground database, a flat map to look at | A map to explore |
| **2 · Tell** | Turns played on that map in text, with dice, checks and the day | Yes: a text game that never loses a door |
| **3 · Stir** | Factions, rumours and purposes | Yes |
| **4 · Walk** | The 3D view, and the everyday layer; hills after test J, mountains after test K | Yes: the game itself |
| **5 · Meet** | Looks, varied figures, names, portraits; better things and bodies, after tests H and I | Yes |
| **6 · Own** | Containers, then stats and fighting, then trade, then making, after tests L, O, M and N | Yes |
| **7 · Travel together** | Companions and animals that help, with test P. Built in the prototype on 2026-12-27 | Yes |

**3D comes fourth on purpose.** Everything that failed so far failed in the words and the map, not the
drawing. The two prototype worlds already show that the drawing works.

Recording looks (§8) could go into the text game at any time. It changes the live schema, so it would
follow the rehearsal in `AGENTS.md`.

---

## 11. Deferred

- **Seeing into rooms through open doors.** Decided on 2026-12-26: a door leads into the next room, as in Bethesda's games, and
  nobody looks through it first.
- New openings made by the player, such as breaking through a wall.
- People who visibly walk between places or keep daily routines.
- Weather and time of day changing while you watch.
- A local model as a second proofreader. It read changes from prose correctly in 6 of 6 cases
  *(measured, small sample)*.
- Cheaper recipe writers, sound, combat animation, phones.
- Players meeting each other in one story, and what one player did changing the world of another beyond a tale (§4c).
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

**Peoples turn into costumes, or into clichés:** every orc gruff, every elf aloof. *Mitigation:* tempers and wishes belong to persons and aims to factions, never to a people (§8b), and test AF.

**A secret nature slips out** through a picture, a word in the telling or a field sent to the page. *Mitigation:* it is kept and checked as liars are, and test AH.

**Factions make noise, not story.** *Mitigation:* few moves, always at a real place, and test G.

**Insides are a lot of work.** A forest, a town and a ship need different ones. *Mitigation:* start
with one region, and draw unknown kinds as the nearest known one, logged.

**Companions muddle the telling,** with words given to the wrong person, or somebody forgotten. *Mitigation:* the limit on how many,
code that knows who is there, and test P.

**It turns into bookkeeping,** or into a way to print money. *Mitigation:* the limits in §5.8, goods that run out, and tests L to N.

**Slopes break what was proved on the flat.** Doors, bridges, yards and tunnel mouths all assume level ground.
*Mitigation:* step 1 moves nothing on the map, code checks that everything stands on the ground, and step 2 runs test E's checks again.

**Shape recipes come out wrong.** Models drew maps badly in test A, though a hinge is far simpler than a
landscape. *Mitigation:* code checks size, joins and gaps, a person looks at a sheet of pictures before a set is used, and test H.

**The M1 is small,** and turns drive an agent with its permissions skipped. *Mitigation:* one model
call at a time, no drawing on the server, accounts (§4c) with nothing open to the internet, and refusing
requests from other pages. With several people playing, calls to the model may have to wait for each other.

**One player's story leaks into another's,** by a mixed-up save, a town that knows what its first visitor did, or a tale that says too
much. *Mitigation:* worlds that playing cannot change, tales that only add talk, and tests AA to AD.

**Somebody writes to another player's game master** through a character's name or a deed. *Mitigation:* code's own sentences, short checked names, and
telling it as hearsay (§4c).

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
