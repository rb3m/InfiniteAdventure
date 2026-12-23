# Test B: the portraits

Written 2026-12-22, before any deciding picture was painted.

**Question.** Can each character have one illustrated portrait that matches their 3D figure, stays the
same person when their clothes or condition change, and suits the world?

## How it works
1. Code picks a **looks record** for each person from a seed (`cast.mjs`). Looks never change.
   Clothes and condition can.
2. The 3D figure and the painting are both made from that record, and only that record.
3. A **master** is painted once. A **variant** is painted from the master picture plus one change,
   never from another variant.
4. One style per campaign, as a fixed paragraph. Forest: ink and watercolour. Valley: tinted wood engraving.
5. Backgrounds are plain. A painted window or hill would be a place the world does not have.

Painter: Codex's built-in picture tool, on the existing plan. The free Gemini key has a limit of zero
for every picture model, agy has no picture tool, and the paid key is not approved.

## What is painted: 20 pictures
- 8 masters: four per region, including a boar-headed knight and a donkey from a real campaign.
- 8 variants: two each for Maren Holt, Sir Guy, Old Barnaby and Enoch Grime.
- 4 **look-alikes**: the same four painted afresh from the same words, without seeing the master.
  They show whether starting from the master matters, and they test the judge.

A painting is tried once more only if no picture arrives. Every retry is counted. Nothing is
repainted because it is ugly or wrong.

## Marks
Judge: agy (another company's model), sees numbered files without names or roles.

| Mark | Passes if |
| --- | --- |
| Facts in the 8 masters that the picture contradicts | at most 1 in 20 |
| Variants matched to the master, with the look-alike beside it as the wrong answer | at least 7 of 8 |
| Variants that show their change | at least 7 of 8 |
| Pictures that are realistic, hold lettering or a frame, or show an invented place | at most 1 of 16 |
| Paintings needing a second try | at most 2 of 20 |

**Is the judge any good?** In 4 more line-ups the true master is missing, so the right answer is
"none". In 8 fact lists one fact is swapped for a false one. It must catch at least 10 of the 12, or
its verdicts do not count.

I look at every picture too, and report where I disagree with the judge.

**The Commander decides** whether the pictures suit the world. Passing these marks only means they are
worth their time. If a mark is missed: one revision, one more run, as in test F.

---
**Addendum 1, after painting, before any judging.** 19 of 20 files were saved. For `enoch-lookalike` the
tool painted a picture on both tries, but the model running the tool failed to copy the file. The picture
from its **first** try was taken from Codex's own folder. Both jobs that needed a second try
(`enoch-lookalike`, `enoch-hurt`) failed this way, and both still count: 2 of 20, exactly the limit.
`paint.py` now collects the file itself. That change was made after run 1 and painted nothing in it.

**Addendum 2, after run 1 was judged.** Run 1 met every painting mark (facts contradicted 3 of 63;
matched 8 of 8; change shown 7 of 8; odd pictures 0 of 16; second tries 2 of 20). **But the judge failed
its own check**, 8 of 12: with the true master missing it chose the look-alike all 4 times. So run 1's
verdicts do not count. This is the one allowed revision:

1. The judge must compare the closest candidate detail by detail, and is warned that a double may be there.
   Tried on run 1's pictures: 8 of 8 real matches, and "none" in 5 of 8 line-ups without the master.
2. Left and right are also given as the viewer sees them. Barnaby's torn ear was on the wrong side.
3. A change overrides the reference picture. Enoch kept his soot.
4. New seeds, so the six humans have new looks. Sir Guy and Barnaby keep theirs, which were written by hand.

The marks do not change, and there is no run 3. For the look-alikes the judge cannot tell apart, no
further tuning will be done.
