# Test G: passed

2026-12-22. **Passed: the Commander played 15 told turns, about half the planned 30, and chose to go on:**
*"I like it. A story seems to be forming. I think we can proceed."* Details are to be refined later.

## The conditions for handing it over
| Condition | Result |
| --- | --- |
| 300 worlds without a broken promise | **0 of 300** on the final code (seeds 80001 to 80300) |
| Planted faults caught | 13 of 13 in the world, 7 of 7 leaks to the page |
| One 30-turn sitting by models, read in full | Read. See below |
| Reviewed by another company's model | Codex: 8 serious findings, then a re-check that reopened 3. All closed since; **it has not seen the last fixes** |

An earlier sweep of 300 found one real fault: the player pushed out of the creek into a wall. A later one
came out clean only because the stand-in game master never delivered a visitor, so that part went
untested; the stand-in was repaired and the sweep run twice more.

## What happened in the sitting (`sitting/sitting1.txt`, seed 10003)
Played on the code as it was before the review's fixes. 30 turns, 31 calls, 35 s a call.
- A poacher found the surveyor in the woods and asked for her alders to be left out of the parish.
- She passed on that Corin Marsh had chalked OUT on the tollhouse. Asked to his face, Corin dodged.
- Corin and Nora Peat argued about tannery brine in front of the player.
- It ended with the miller asking for a sealed letter to be carried, in secret, to the man her guild wants gone.

Nobody wrote any of that. Code supplied who did what, who would know, and who came; agy supplied the voices.

## What I would watch for
- **People come to you a lot.** The model player hardly left the town road, and still met every faction. It may
  feel like a queue.
- **A turn takes 35 to 45 s**, and twice that when an answer is refused.
- **People stay while you talk to them**, all day if you let them.
- Not seen with the real game master: a fight, being carried home, opening a letter, finding the lost marker.
  The rules for them are tested without it.
- Refusals and stray sounds, test F's weak spots, were changed but not measured again.

## To refine later
- **Everybody's tread sounds the same.** The briefing itself says "footsteps that know where they are going", and
  the game master repeats it. Code should vary it, and say how that person walks.
- **Gossip is forced in.** When it has been quiet, somebody must pass on news, even in answer to a punch.
- **Two changes of feeling in one turn** are refused and rewritten. Code could simply keep the first.

## Which model (`tests/models.mjs`, answers in `models/`)
Neon medium runs the game now. Four settings were given 8 of the Commander's own turns and 24 tricky ones, 8 at a time.

| | Seconds a turn: talk | tricky | Tricky answers right | Rewrites in 32 turns |
| --- | --- | --- | --- | --- |
| Neon medium (now) | 28 | 25 | 24 of 24 | 0 |
| Neon low | 18 | 17 to 19 | 24 of 24 | 0 |
| Helium medium | 17 | 16 to 17 | 24 of 24 | 2 |
| **Helium low** | **13** | **13** | 24 of 24 | 2 |

The scripts counted 20 of 24 for each. Claude read those four and overruled them: two moves named somebody who was not there, and
two searches were marked wrong for the word "brass" in "a brass thimble". Not tested: long games, and
keeping a secret under pressure.

## Who did what
agy wrote the page and, in one call, the factions and clothes. Codex reviewed twice, and paints. The rest is Claude's.

## The 3D view (2026-12-22)

Built without any call to agy: a stand-in answered during testing. Helium low is set but **has not yet
played a live turn in this version**.

- About 7 ms a frame on the M4, in town and forest. Not timed on another machine.
- A script went into 60 rooms in and around Weirford with no errors, and found back doors that were not marked as leading outside.
- Codex found eight serious faults, among them talking on a bridge being judged from the bank, and the map
  page spending agy calls by itself. All fixed and tested here; Codex has not seen the fixes. One was
  answered in part: scenery within 900 m is still sent before it is seen.
- 31 tests, and 150 new worlds without a broken promise.

**Known gaps.** The land is flat. People do not walk to work in sight; they are where the clock puts them.
Rooms are entered one at a time through doors, not seen through them. Yards can be left by the gate but not
entered by it. A lost or stolen lantern leaves cellars nearly dark, on purpose.

- ~~**The bakery's upper floor shows its stair wrongly**~~ *(found by the Commander)*. Fixed on 2026-12-26: it was so on every
  upper floor, 20 in this region, and the game master was told the same.

## Served from the M1 (2026-12-22)
A copy ran on the M1 beside the live game, with the browser on the M4 over Wi-Fi, through an SSH tunnel. A stand-in
answered, so no agy was used. Same new story, same 153 m run through the forest.

| | Served by the M4 | Served by the M1 |
| --- | --- | --- |
| Frames in the run | 3,719 | 3,719 |
| Usual frame | 6.9 ms | 6.9 ms |
| Worst frame | 7.9 ms | 14 ms |
| Page files loaded in | 0.2 s | 0.6 s |
| Going through a door (typical, worst) | 6, 9 ms | 34, 116 ms |

**The M1 does not hurt the 3D view**, because the browser does all the drawing. The M1's own work on a door took 9 ms
(18 at worst); the rest is Wi-Fi. A door already fades out for 230 ms. The game used about 100 MB there.

Not tested: a live agy turn on the M1, drawing on the Linux machine (it was off), or two browsers playing one story.

## After the Commander's walk (2026-12-22)
- **The view jumped after speaking.** Pressing Enter gives the mouse back to the page, and the browser then reports its
  whole way from the text box as one movement (130 across, 596 up, when tried). Such leaps are now ignored. The person
  spoken to could also be moved to another spot round the player; now they stay put.
- **"I'll go to the inn" moved the player there.** Words now take nobody anywhere out of doors, except through a door
  within 6 m. Naming a place the player has been brings up a question, *Go there (Y)* or *Stay (N)*. For anywhere else
  they are told to find their own way, with the direction if they know of it. The map follows the same rule.
- "Been there" means having gone in, or stood within 6 m of the front door. Older saves count only buildings gone into.
- 34 tests, 100 new worlds without a broken promise, and two real Helium low calls, both right first time.
- Then added at the Commander's request: the journal beside the view on wide windows, and `saves/telemetry.json` for
  Familiar (`TELEMETRY.md`). No agy used. Familiar's side is not written yet, so nothing has read the file.

## The invisible barrier (found by the Commander, 2026-12-22)
South-east of the watermill, at (-250, 144), there was a patch nobody could walk on with nothing there. Page and server both
took a hex for a circle a little smaller than the hex, which left a hole of some 400 m² wherever three hexes meet. The same circle
let the player step 30 m past the flat edge of the region. Both now use the hex itself.

- Every inner corner of the region is tested, and one was walked through in the page.
- The region still ends, but now says so when the player reaches the edge.
- Added at the same time: a compass of eight points over the view, true indoors as well, and an arrow on the map for the way
  the player is looking.

## World and interface, first round (2026-12-26)
No agy used: a stand-in answered.

- **Stairs** say and show the way they really go, from both ends.
- **Yards** open by their gate from outside.
- **People walk to where they are going**, along the roads and tracks, leaving up to 20 minutes after the hour. In Weirford eight
  of them set out at about six in the evening. The game master is told that they are on their way, and they stop if spoken to.
- **F looks closer** at a person, a thing or furniture. It writes the words and leaves the sending to the player, because an
  answer takes a turn. The Commander had typed "Examine object" and got nowhere.
- **A side panel** with the journal (J), the story so far (T) and what you carry (I). The view makes room for it from 1100 pixels
  up, and it is always there from 1920.
- One step costs the server about 1 ms while people are walking; the first long route takes about 0.14 s, once.
- Codex found seven faults and six were fixed, the worst being a gate that could lead through the front door. The seventh, that a
  gate opens only from about 3 m, is meant. 43 tests, and 40 new worlds without a broken promise.

**Known gaps now.** Time moves only as the player does, so people on the road stand still when the player does. Rooms are
entered one at a time and not seen through doors, which the Commander has decided to keep. There is one kind of region.

## What people remember (2026-12-26, from the Commander's play)
Sister Odelia denied ever having a letter that she was given thirty turns before. The game master was only shown the last ten
turns, and nothing in her own lines said that they had met.

- **Each person now has their own memory of the player:** the last six turns they were there for, from the gists the story already
  keeps, and facts that code saw: letters, gifts, blows and promises kept. It costs no extra call and works on older saves.
- They know what was in a letter an hour after it arrives. The page is never told.
- Asked the Commander's own question again, once, with Helium low: *"I did read it, once the chapel was quiet."*
- **One errand at a time.** A faction whose letter the player still carries waits, and once it has arrived sends somebody to
  thank them and ask what was said. It never writes twice to the same person. People who know the player no longer introduce themselves.
- **Rocks were balls wrapped in the texture for squared masonry.** They are now lumps with pieces broken off, in plain stone with some moss.
  Rocks and trees can be looked at (F), and the game master has them by name, which it had not when "Examine object" failed.
- Not measured: how a person with a long history changes the game master's answers.

## Test J: the hills (2026-12-26)
The heights were in the builder all along. Now they are drawn, and nothing has moved on the map. No model calls.

- **100 regions, no faults** (`node tests/hills.mjs 1 100`, about 15 s): every front door within 0.39 m of its floor, bridge ends within
  0.2 m of each other, the creek at least 0.74 m below its banks, and roads no steeper than 24%. Regions have 23 to 39 m of relief.
- One grid of heights, 5 m to a square, is worked out by the server and sent with each piece of land. The page draws that
  grid and stands everything on it, so the picture and the game cannot disagree.
- Ground is levelled under each house with its yard, and at bridges, and slopes back over 10 m. Houses have a stone base that goes down into the slope.
- The game master is no longer told of doors, water, bridges or doings that a hill hides, and the page is not sent people behind one.
- A frame took 3.7 ms to draw on the M4, 1280 by 760. A piece of land takes about 0.1 s to work out, once, and is about 107 kB instead of 33.
- **Not settled yet:** whether the Commander prefers it to flat. Walking uphill takes no longer than walking down.
- Codex reviewed the memory and the hills together and found seven faults, all fixed: among them a bridge or bank drawn at the wrong
  height when its neighbour's land had not come yet, and two letters that looked alike being counted as one. Codex has not seen the
  fixes. 50 tests.

## Errands have time, secrecy and a memory (2026-12-26, from the Commander's play)
Two minutes after Huck pocketed a secret letter unopened, its sender walked up in front of four people to ask what he had made of it.
The game master did as it was told: the errand itself had no idea of time, of secrecy, or of how the sender could know.

- **Time.** Nobody asks for an answer until 8 to 18 hours after a letter arrives. A faction takes two hours to hear of an insult.
- **Secrecy.** Letters, thanks for them, demands and warnings wait until nobody else can hear. A visitor who finds others there asks for a word
  apart and names nothing, stays about, and speaks once the player is alone, or gives up after four hours.
- **Knowing.** The senders' own lines say whether they have heard yet that it came, and that it is private.
- **No nagging.** A faction does not come twice about the same thing in a day. Once a day it may ask whether the player has decided about the map.
- The same scene, replayed once with Helium low: *"When you have a spare moment, I'd be glad of a word alone."*

**What belonged only to this story** has since moved into its own file: see *Getting ready for a second world* below.

## Liars and double agents (2026-12-26, the Commander's idea)
What somebody says, what they mean and what they do can be three things, and only the last can be relied on.

- **Settled when a story begins**, from its seed, or by its own data (`nature`, `heart`): most people are plain, some guarded, some
  liars, and one member of a faction serves another. An older save gets them without a word of its story changed.
- **Code makes the lies,** by telling a true event with the two sides swapped. The game master may invent no others. The truth stays unheard, for
  somebody else to tell, and the journal says who told what, so that two people can be compared.
- **What they do is real, and can be found out.** A double agent meets the other side after dark, sometimes seen by a witness; the side they serve comes to know
  plans it should not; errands in their hands go wrong more often; and a promise that was not meant is passed on.
- **Owning up needs proof:** a lie since put right, or a meeting the player has heard of, and the dice.
- The page is sent none of it. Asked once with Helium low, in a throwaway story, a planted double agent blamed the wrong person and side, then
  insulted their real friends as cover.
- Not measured: whether the game master drops hints it should not over a long game.
- Over eight stories of a week each there were 22 such meetings, 16 of them seen, the first between day 1 and day 5.
- Codex reviewed this and the errands and found eight faults, all fixed: among them a confession the game master could let out unasked, a
  betrayal seen by a player who was elsewhere, and a witness in another building. Codex has not seen the fixes.

## Getting ready for a second world (night of 2026-12-26, no model calls)
- What belongs to Alderweir and not to the game is now in `data/alderweir.story.json`: who the player is, what every faction wants of them, the
  errands, the money, where people gather, where the driven out go, the sounds, and the words for everything that happens.
- `data/alderweir.world.json` lists the world's parts. `serve.mjs --world <name>` starts another, with its own saves. A story with something missing or
  wrong does not start, and says what in words its writer can act on.
- **Alderweir plays exactly as before:** 72 stories of 40 to 60 moves, and 16 more played on from a copy of the live save, gave the same states, prompts and
  pages, letter for letter. That was checked before containers were added.
- With every word of the story changed, 12 stories showed none of Alderweir's business in the prompts, the journal or the page.
- **Still the same in every world:** each region has a creek and a town, goals are the four kinds (hold, find, oust, grow), clothes and faces are
  drawn for village people, and `setup.py`'s questions to the model still speak of villages. The map page's own texts were only read, not tried.

## Chests, cupboards and searching (night of 2026-12-26, no model calls)
- **Opening.** Chests, presses, dressers, bins, desks and baskets hold small things that come from the seed. Neither the page nor the game master is told what
  is in one until it is opened; when it is opened in words, code adds what is seen. Things can be taken out and put in.
- **Locks.** Some are locked, and the key is somewhere else in the same building: in another piece, or hidden by one.
- **Searching with F** replaces asking the game master. There are no dice. The first look takes 1 minute of game time, the second 5, the third 15,
  and the third misses nothing. What it costs is time, in which somebody may come in. The answer is the same whether or not something is still there.
- **Theft.** What is in somebody's house is marked "not yours". If anybody sees it taken they remember it, those who live or work there like the player less, and it is talked of. Unseen, nothing comes of it.
- Fifteen small things were added, with shapes and descriptions written by hand.
- **Test L, the part for code: passed.** In 100 regions nothing is lost, doubled or locked in with its own key, and every key of a chest opens one thing. A region has about 61 pieces that open, 10 of them empty and 8 locked. The Commander's part: "It works. I like it."
- **Codex reviewed both parts twice** and found 11 faults, then 5 in the fixes. Thirteen were fixed, one of them only partly: among them the player's own things turning into somebody
  else's, an absent owner knowing of a theft at once, and F held down spending several searches. It has not seen the last fixes.
- Known and left: two doors of one name in a building share a key, as they did before. Things are known by name only, so the player's own copy of something
  can be taken for the one that came out of the same chest. A new world needs its own player, people and factions as well as its story file.
- Not done: nobody misses what is gone if they did not see it taken; a lock can only be broken by saying so in words; nothing out of doors can be searched.

## A tidier bag (2026-12-26, no model calls)
- The Commander found the list of belongings unruly. Each thing is now one line that opens to its description, alike things share a line with a count, and
  they can be searched (names and descriptions) and sorted by kind, by name or newest first. The list beside an open chest works the same way.
- Kinds come from the words in a thing's name, by a list in the world's own things file (`sorts`). Whatever fits none is under odds and ends.
- This is all in the 3D page. The map page still has its plain list, and the saved game has not changed.

## Stats, fighting and the carrying limit (2026-12-26, no model calls)
- **Stats.** Might, Wits, Charm and Guile, 20 points shared out once in a story; until then each counts as 5. Every die now goes by one of them: Might forces
  locks, Wits finds things and reads faces, Charm persuades, Guile tricks and dodges. Wounds take from Might and Guile only.
- **Blows.** A twenty-sided die, plus Might, plus 2 for something handy or 4 for a real weapon, against 10, 14 or 18 for somebody weak, able or dangerous, and more
  if they are armed. The game master only says that somebody struck; what it did is worked out by code, and told to it beforehand.
- **The first balance was wrong.** One blow had the odds agreed on, but a whole fight takes two or three, which were far kinder: Might 4 with bare hands beat
  somebody able 88 times in 100. A clear miss now costs a wound, a bad one two, and it takes a better blow to fell somebody at once. In 10,035 fights:

| Whole fight won, Might 5 | Weak | Able | Dangerous |
| --- | --- | --- | --- |
| Bare hands | 97% | 74% | 37% |
| Something handy | 100% | 91% | 56% |
| A real weapon | 100% | 97% | 76% |

- **Killing** needs the player to say so, and somebody already senseless.
- **Others may start it.** A faction that hates the player, has warned them at least six hours before, and has been crossed again or ignored for a day may send
  somebody able. They say so first. They can be fought, talked down, paid with the purse, or run from, which costs a blow or does not. Losing ends the matter.
- **Bulk.** One bulky thing, and one more for every 3 points of Might. What is handed over beyond that lies at the player's feet.
- Five weapons were added, with shapes and descriptions by hand. Some chests hold one, and whoever is beaten drops theirs.
- Found on the way: "Take back" had never worked in the 3D page, because it threw away any action sent without details. Fixed.
- **Codex reviewed it twice.** It found that the game master could kill somebody the player had only knocked down, that a forgotten blow never fell, and that
  somebody who had left went on "fighting", among others. Eleven were fixed; four are as they should be or do no harm. It has not seen the last five fixes.
- Not done: nobody steps in to help either side; those with the player do not run from a drawn weapon by themselves, only as the game master tells it;
  there is no growth, no bag and nothing to buy. **The game master itself has not been tried with any of this.**

## The Factions page (2026-12-26, no model calls)
- **G opens it.** For each faction heard of: how they feel, what they want and what it would cost with their rival, who they are at odds with and why, their
  people as far as known, letters and promises still open, and what moved them. The card of whoever is close by says the same in short.
- **By place.** The town's own come first, then those that reach across the region or beyond, then the rest, folded by place. Tested with five
  made-up towns. The game itself still has one town, so `here` never changes yet.
- **Wits decide what is picked up unasked**: 7 or more read a faction exactly, 4 to 6 roughly, fewer only love and hate; 6 or more work out a quarrel
  once they know what a faction wants. Whatever is told is known. How feelings move has not changed; only how much of it is seen.
- Whether a quarrel was *told* is judged by words of the grudge in what was said, so a free paraphrase may be missed.
- **Codex reviewed it** and called five things blocking. Three were fixed. A quarrel naming a rival not yet met is as agreed. One is older than this page and still open:
  when somebody admits to a faction, any other of its members in the room is known for one too. It has not seen the fixes.
- What moved a faction is only written down from now on.
- For when there are more towns: the game master is still told of every faction the player knows, wherever it is.

## Lasting memories (2026-12-26, from the Commander's play, no model calls)
- **What went wrong.** At turn 158 Tamsin denied an evening at the inn with the player. Everybody was told only of the last six turns they were present for,
  whoever those were about, and the talk in the shop had pushed the inn out. The rule was as old as memory itself, not one of the latest changes.
- **Strong impressions last** (the Commander's rule). The game master marks who will not forget a turn, in the same answer as the turn. Those are kept however old.
- Small talk fades, but the player's own words bring back what was said of the same place or thing, and every meeting is kept as one line, so nobody denies having been there.
- Letters, gifts, thefts and blows were cut to six as well. They are kept now, and a day's trade is one line.
- Turns from before this have no marks: the ones that were about that person stand in for them. On a copy of the live save, Tamsin is told of the whole evening again.
- Every strong one is told, without a limit; small talk goes after three days at the latest. Whether the game master marks the right turns has not been tried.

## Trade and haggling (2026-12-26, no model calls)
- **Money is counted.** The purse became 60 pence, in old saves too, and so do coins that are picked up. Being carried home senseless cost all of it at first; see the next part.
- **Nine trades** sell and buy at their own place, by day. Stock is made again one a day, their money daily. Six new goods got shapes and descriptions by hand.
- **Code sets every price.** The game master is told each one, and what haggling would come to, before it writes. A sum nobody has settled sends the telling back once.
- **Haggling is a guess.** Dice, Charm and the trader's liking decide how far they would go. An offer within that is taken as it is, one a little beyond is met half way,
  and an insult ends it. Whatever comes of it stands for that day.
- **Swaps** count the player's goods at what that trader would pay for them. They give no change.
- **Not bought:** the lost thing, letters, keys, what the story needs, and what was taken from that trader's own furniture.
- **Checked:** in 10,000 random trades no coin or thing appeared or vanished. Over every priced thing and pair of traders, the best haggled sale never beats the cheapest haggled purchase.
- A gift cannot be sold on. A named sum is the most that is paid in that turn, all told.
- **Codex reviewed it and the memories**, and called eight things blocking. Six were fixed: an offer charged twice, a swap costing more cash than was named, gifts sold on, shops with
  things the story needs, made-up prices, and strong impressions beyond the 24th. Daily restocking and losing the purse in a defeat are meant. That a telling may name
  somebody the player has not met is older, and how people here are spoken of. It has not seen the fixes.
- **Not done:** a price for several together, commissions, debts and any use for what is bought beyond carrying, giving, swapping and fighting with it. **The game master has not been tried with it.**

## Robbers, the bank and skills (2026-12-26, no model calls)
- **Losing a fight costs no money**, unless it is lost to a robber. The Commander: "A fight shouldn't cost all the money." This replaces the lost purse above.
- **Robbers** come seldom, and only in the dark, to somebody alone out of doors with 20 pence or more. They are real people of the world, whose trade fits `robbery.who`
  and who are no friends of the player. They take the money carried and, half the time, the best thing. They keep the money on them and the thing at home, so both can be had back.
- **The bank** is one person's strongbox: free, no interest, by day. It passes to somebody else if its keeper dies, and a grudge does not shut it.
- **Skills have no list in the code.** Each is a name, what it covers, a stat and a level (beginner, able, master), worth 2 a level on the dice. They come from
  the player (up to three, in their own words), from people's trades, and from pastimes the game master thinks of when asked, one to a person.
- **The game master judges only whether a skill fits**, and names it; the page shows it. It opens no lock and changes no price or blow.
- **Lessons:** three, on three days, two hours each. The asking fee, half for a friend, nothing for somebody trusted, or one promised favour for all three. Use on 5 and 15 days makes able and master.
- **One secret skill, lock-picking.** Who has it follows from the seed; a few others have an idea. Its first tools come with the last lesson.
- **Not tried:** the game master itself with any of this, and so whether it stretches skills too far or invents good pastimes.
- **Checked:** 146 tests; 48 new worlds of 40 moves, played twice; the live save on a copy. One crash was found and mended: a visitor who left in the very turn that told of them.
- **Codex** found nine faults, then six of them not wholly mended and two new. All are mended and have tests, but it has not seen the last round.

## Languages, step 1 (2026-12-26, no model calls)
- **Two settings.** The interface is in English or Spanish, changed on the first screen or the flat map at any time. A story keeps the language of its world; the Commander's stays English.
- **No sentences in the code.** About 430 for the interface and 100 told by code are in `lang/en` and `lang/es`. The server sends the page the name of a sentence and what goes in it.
- **Fixed names.** Things are kept, drawn, sorted and weighed by one English name, with another for the story to show.
- **Checked:** twelve worlds of 60 moves came out word for word as they did before. A made-up language, in which all that is translated is marked, played three worlds
  of 70 moves with nothing told by code left unmarked. The live save on a copy is unchanged.
- **Found by looking:** the flat map matched doors to ways by their English words, and broke in Spanish. It goes by fixed names now, and a test keeps sentences out of the pages.
- **Codex** found two faults, a trip shown as [object Object] on the flat map and a refusal that carried the way to a place not yet found, and some smaller ones. All are mended.
- **Not done, and only needed for a story in Spanish:** what the player types, the checks on what agy writes, and agy itself. Nobody but its writer has read the Spanish yet.

## Making things (2026-12-27, no model calls)
- **C** lists what can be made where the player stands. Fourteen things are on Alderweir's list, and five materials are new in its shops: iron, ash wood, hide, beeswax and flour.
- **Works at** a fire, a forge, an oven, a loom or a spinning wheel, by what the furniture is called. All five are in each of 60 worlds.
- **Test N, first half:** over 300 days a trader bought three pouches and no more.
- **Checked:** 60 worlds played by somebody well supplied, and 24 played twice, with nothing broken. The live save on a copy plays on. Looked at in the browser, in both languages.
- **Codex** found eight faults, then five more in the mending: ways to cheat by a badly written list, by swapping, by naming one sum for two things, and by working while somebody has come to fight. All are mended and tested, but it has not seen the last round.
- **Not tried:** agy with any of it, in words. The second half of N is the Commander's.

## Land that never ends (2026-12-27, no model calls)
- **Found by the Commander,** who walked to the rim of the 19 hexes: a wall, and no ground beyond it. The plan had never said what lies there.
- **Now** the hex one is in and the six beside it are made, and the next ones on entering another. Coasts, lakes, creeks, roads, towns and lone houses go on in every direction.
- **Checked:** about 650 hexes outside some 50 regions. No road, creek or hill failed to meet at a join, the steepest rise in 3 m was 3.5 m, on a bank above a creek, and hexes made twice in another order were the same.
  Four of some 1,500 ways found no route through their hex and stop at its edge.
- **Speed:** entering a new hex costs the server 0.2 to 0.3 s in pieces, and the page one frame of about 0.2 s; other frames took 6 to 9 ms.
- **Codex** found seven faults, then five more small ones in the mending: a lake crossed by a click on the map, a key that opened boxes in two towns of one name, saves that grew with every step, and smaller ones. All are mended, but for a page that stops 3 cm sooner at the water than the server would, which is meant. It has not seen the last round.
- **Not there yet:** towns out there have nobody in them, nothing on the road is dangerous, and the sea stops whoever has no boat, since there are none.

## Letting go of the player (2026-12-27, no model calls)
- **Nothing is forced.** A world may ask no decision, have lost nothing, have one faction or none, or nobody in it at all. A player may start with no ties, and then nobody comes looking for them.
- **Who you are is yours to say:** on the Belongings page, or in words. In words the game asks whether it was meant, since "I'm a judge" may be a lie told to an innkeeper.
- **Saying you are somebody else gives up the decision.** Nobody asks about it again, and drawing the line takes it up again.
- **Nobody asks for ever.** Two visits about one thing, two letters left lying, or being walked away from twice, and a faction leaves it.
- **Checked:** 1,000 games in seven kinds of bare world, in which the player walks off: nobody stopped or followed them. 21 went less than 1.2 km, turned about by water.
- **Codex** found nine faults, among them two worlds that could not start and a lie taken for the truth, then eight in the mending. All are mended but three, left as they are: a robber may still stop a stranger, since danger is not a quarrel;
  and the game master is still trusted to say when somebody owns up to their faction, and not to put a secret into who the player says they are. It has not seen the last round.
- **Looked at in the browser:** said in words, confirmed with Y, and changed by hand. agy has not been tried with it.

## People belong to places (2026-12-27, no model calls)
- **From the Commander's play:** Nora Peat found the player 39 minutes' walk away in a few, and swore there was one tollhouse while standing in the second.
- **Towns have their own people,** seven to ten of them, with homes, trades, habits and evenings at the inn. They know their own houses and not Weirford's quarrels.
- **Whoever comes, walks.** They set out for where somebody last saw the player, within an hour's walk for most, are put right once if the player was seen close by, or go home. News goes about on foot too.
- **Lone houses have names,** and none is like what somebody at home lives by. Every town has prices of its own.
- **An older story** keeps the land and house names it knew, but its people walk like everybody else, and the towns it comes to fill up.
- **Codex** found eight faults: who lived in a town hung on the order of a journey, portraits could change hands, and somebody hidden could be found; then three more in the mending. All mended and tested, but it has not
  seen the last round. One thing is meant: whoever saw the player at a door will look inside it.
- **Checked:** some 5,200 moves on 60 journeys between towns, with nothing broken; the slowest move took 0.8 s with six of them running at once. Oakhaven Shire looked at in the browser.
- **Not tried:** agy with the new people. Each one the player talks to is painted by Codex, as in Weirford.

## Kits, and the frontier (2026-12-27, no model calls)
- **Alderweir is now a kit and a story.** Its land, houses, goods, clothes and names are `kits/old-country`; what is left in `data/` is its own. It plays the same: twelve games of the same moves, played in the old code and the new, came out identical.
- **The second kit is the frontier:** 24 kinds of building, 33 new objects drawn by hand, its own trades, prices, recipes, skills and names, dirt streets, pines and cactus.
- **Any part may come from either kit,** and single houses from one may stand in the other's town. A world that nobody has written people for gets plain folk, one for every kind of house with a trade.
- **Checked:** 200 worlds mixed at random, with nothing unpriced, undrawn, unstaffed or impossible to come by, and test E's promises kept in the 12 that were looked at in full.
- **Found on the way:** a traveller with the same name as the carpenter, two kits teaching one skill, and recipes for things whose stuff grew only in the other kit.
- **Codex** found eleven faults, then three more in the mending. All are mended but one, which is for step 4: a world made only of kits changes if its kit does, so creation must write the whole world down. It has not seen the last round, nor the dirt streets and lower house fronts that came after it.
- **Looked at in the browser:** three of the five mixed worlds properly and the fifth only up against a wall, a barroom, a mine, a mission and a water tower. **Not tried:** agy in a mixed world, and the frontier in Spanish.

## Four more kits (2026-12-27, no agy calls)
- **Medieval, Mesoamerica, the Future West and Victorian,** 96 kinds of building and 141 new objects. Drafted by four Codex workers at once, against a checker that mixes each kit with every other; then read, corrected and drawn here.
- **New to draw:** keeps, stepped platforms, domes, vaults, flat and hipped roofs, town houses, turf, stucco, painted metal, neon, gas lamps, palms and agaves, five kinds of hat, and some twenty pieces of furniture.
- **Corrected by hand:** the drafter had named Mesoamerican townsfolk after kings. They now have day names and everyday ones. Doors and censers there have no iron.
- **Checked:** 200 random mixes of all six, and every house and piece of furniture built without a browser. Seen in the browser: all but the two old kits, by day; Victorian by night, but no gas lamp close by.

## Making worlds, and several stories (2026-12-27, three agy calls)
- **One real world was made,** steampunk with a wish for an airship war: 30 s for the world and 15 s for the player, about 47,000 tokens together, and neither had to be asked twice. *All Brass and No Brakes* has 26 people and three factions.
- **One real turn was played in it,** in the tone that was asked for.
- **Weirford is not moved.** It stays in `saves/`, and the others stand beside it.
- **Codex** found eleven faults, among them that a page left open could play on in another story, then a few more in the mending. All are mended, but it has not seen the last round. One older thing is left: if the program is stopped at just the wrong moment, a turn may be missing from the log, though never from the save.
- **Not there yet:** stories told in Spanish, closed settings, and a great event that moves by itself. Portraits have not been tried in the new worlds.

## Stories told in Spanish (2026-12-27, about 20 agy calls)
- **Chosen when a world is made, for good.** All six kits can be told in Spanish: some 2,350 names and 1,100 lines, drafted by seven Codex workers at once, then sampled and corrected here. Nobody has read all of it.
- **Two names for everything.** Things are drawn, sorted and weighed by their English names as before; the player only sees the Spanish ones. What agy thinks of in play has to come with both.
- **People and towns:** old country, medieval and frontier have Spanish names of their own; Mesoamerica has its day names in Spanish; Victorian England keeps its English ones. A trade has a form for a woman.
- **The rules that read words are now one file for each language:** sums, offers, promises, killing, banking, threats, directions, and slips by liars.
- **One real world was made,** a frontier with a long drought: 30 s and 15 s, about 48,000 tokens, nothing asked twice. Seventeen turns were played in it, about 27,000 tokens each; one had to be asked twice. No English was left in any, and haggling, the bank, a blow and an impossible act came out right.
- **English is unchanged:** twelve worlds of 60 moves and the live save, with everything agy would be told, came out identical in the old code and the new.
- **Found by looking:** what is left at a door (a chain, a heap of stone) was drawn by its words, so in Spanish it was not drawn at all. It goes by the English ones now.
- **Codex** found fifteen faults, the worst being refusals read as consent ("no quiero sacar cinco" would have moved money), then eight more in the mending. All that are real are mended, with tests, but it has not seen the last round. Left as in English: a side nobody here belongs to can be named by the game master before the player has heard of it.
- **Two small changes to English** came of it: a place with a direction in its name no longer counts as a direction, and a hidden thing that begins with "an" is now caught when it is told too soon.

## Towns that fill themselves (2026-12-27, about 15 agy calls)
- **As the player comes within two hexes of a town,** agy is asked once, in the background, what goes on there. Nobody waits for it: until it has answered, or if it never does, the town has its plain folk. What comes is kept in `towns.json` beside the save, so that taking a turn back or beginning again never asks twice.
- **Names, homes and trades are code's and never change.** agy adds what sort of place it is, one thing that is the matter, a habit and a wish for each person, and up to three sides. What sides want is checked against the houses that are there.
- **A town has been at it for one to four days** when the player first gets there, sleeps from a day after they have left, and makes up at most seven days when they come back.
- **Nobody there takes the player for the first town's surveyor.** Its sides come to the player only once they have had to do with each other.
- **Two real towns:** *High Kettle* (steampunk, English), quarrelling over a valve that fell off an airship, and *Páramo de los Buitres* (frontier, Spanish), over the only shade in the street. One call each, 24 to 32 s, 6,000 to 26,000 tokens, nothing asked twice.
- **Found on the way:** in worlds made from kits, towns further out had five people instead of ten, since the first town had used up the first names. All have ten now, and always somebody at the inn.
- **The first town is unchanged:** twelve games of 60 moves and the live save came out the same in the old code and the new.
- **Codex** found twelve faults, among them that a walk back skipped the days a town had missed, and that an answer could be lost by opening another story at the wrong moment; then six smaller ones in the mending. All that matter are mended, with tests, but it has not seen the last round. Left: a side called by one common word, such as "the Rain", may be taken to have been named when the weather is.

## Danger on the way (2026-12-27, about 10 agy calls)
- **By the violence dial, and measured over 1,000 journeys of an hour for each setting:** never at 0; about every 20 hours on foot at 2, 5 hours at 5, 2 hours at 8 and 45 minutes at 10, with at least 8 hours, 2 hours, 40 and 10 minutes of quiet after each. Night and open country make it likelier, a road less, and there is none in a town or by a house.
- **Seen before it is met:** somebody or something stands 50 to 95 m ahead (26 to 32 by night), and a line says so. The player may go up to them, go round or turn back. Whoever is let be stays where they are, and is forgotten.
- **Most only want something.** From one in five (at 2) to one in two (at 10) means harm, and can still be talked round, paid, fought or run from. A beast cannot be paid.
- **A trip is a walk too:** it may be stopped on the way, and goes on when the player asks again.
- **Each kit has its own:** four sorts of people and two beasts, in English and Spanish, from a relic pedlar to a stray security drone. Beasts are drawn from a few measures.
- **Three meetings were played with agy:** a holdup in Spanish that ended in paying, a boar felled with a stoneware cup, and a card player who only wanted his luck back.
- **Worlds with no dial have none,** Weirford among them.
- **Codex** found twelve faults, among them a crash on a long trip over water and one when a robber was sought while a traveller stood about, then five smaller ones in the mending. All that matter are mended, with tests, but it has not seen the last round. Left: a greeting that happens to mention a coin may be taken for the start of a holdup.

## Several people, shared worlds and tales (2026-12-27, about 5 agy calls)
- **Nobody plays without an account.** An invitation works once, passwords are kept as slow salted hashes, and what is another's is as good as not there: every page and every move was tried with no session, a made-up one and somebody else's.
- **Several stories are open at once.** Three people playing at the same moment left the same saves, to the letter, as when each played alone.
- **A shared world is found as on its first day,** whatever its maker has done in it. Distant towns are written from that first day too, once for everybody.
- **Tales:** in some 1,000 made-up histories none killed anybody of the world, named a side or changed anything. Told by agy in both languages: *"Others, like Tomas Finch, when he came through, beat the woman pouring it senseless and think themselves clever for it."*
- **Weirford is unchanged:** agy would be told the same, word for word, and a copy of the live save opened for a new administrator as it was left.
- **Codex** found nine blocking faults, then four in the mending: among them sessions that could outlive a new password, one person keeping everybody waiting, and a wounded face shown from another's story.

## Closed places and passages (2026-12-27, about 5 agy calls)
- **1,002 stations and refuges by code alone,** every door, hall and open place reached, and nowhere to stand outside. The space station and the underground refuge are kits like the others, with 62 new objects and all their words in Spanish.
- **A closed place is a region with everything else filled in,** so people, trade, sides and danger work there as anywhere.
- **There and back:** both ends are found as they were left, and taking it back works across the passage.
- **One place was written by agy,** a hub called *Jig Hub* with three sides: one call, 25,000 tokens.

## Great empty crossings (2026-12-27, about 2 agy calls)
- **Some 5,200 crossings by code alone,** over sea, desert, ice and unlit galleries. All ended, and none in death. With good means and enough food, 92 to 100 in 100 reached the far side; with nothing, most were found or washed ashore.
- **Played with agy at sea, in Spanish:** a pale thing with too many teeth looked over the side, and was offered dinner.
- **Codex** found five blocking faults in this and the passages, among them that learning a stranger's name could stop the next day from coming. All are mended, with tests.
- **Left:** if agy answers in English for a place in a Spanish story, nothing notices. It has not happened yet.
- **Not tried:** any of this in long play.

## Companions and animals (2026-12-27, about 6 agy calls)
- **1,000 journeys by code alone,** on foot, indoors, waiting, parting and taking back: nobody was lost, in two places or left in a wall. Over 500 people were thrown, and all landed on clear ground, or in running water right behind them.
- **Worth having, and no more than that:** against somebody able the player alone won 66 fights in 100, with a companion 88, and with a donkey that was asked 76; against somebody dangerous 28, 53 and 36.
- **Told by agy in both languages.** Bram, after the donkey was set on a woman: *"I offered to walk the hills with you, not watch you knock folk about."* Gonzalo, in Spanish, hired at six dineros a day, would not forget a killing either.
- **Found on the way:** strangers came along far too easily, three in ten for nothing; and the blow was told twice, once by agy and once by code.
- **Codex** found eight blocking faults, among them that a companion left in another place could stop the clock, that an animal let go there was in two places, and that food bought for one fed three. All are mended, with tests.
- **Tables drawn as beds:** a "scrubbed" table ends in "bed". In the same way woven mats were ovens, and pewter-topped counters pews. The last word now decides, in every kit.
- **Not tried:** a long journey with anybody.

## The move to home-server (2026-12-27, about 3 agy calls and 3 pictures)
- **It runs there, empty,** beside the text game, and only the server itself can hear it until Tailscale is switched on for it. Killed, it was back within seconds; a second release went on, the first was put back, and the second again. Nothing else there was touched.
- **agy and Codex work when the system starts them.** Codex had no picture tool on its very first call and did on the next; the game asks twice.
- **The second disk is not in use yet:** macOS waits for a yes on the server's own screen. Copies are made on its own disk meanwhile, and the Players page says so.
- **Codex** found eight blocking faults in the scripts before they were ever run, one of which would have kept the game from starting without a word.
- **Not tried there:** playing, and putting a copy back, which is only tested here.
