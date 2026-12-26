# Test H: do things look like what they are? Rules fixed before any shape was made (2026-12-26)

**Question:** can a model write short shape recipes, once and cheaply, from which code draws small things that a person can name?

1. **Ten things** that lie about in Alderweir: the hinge and the charcoal, which the Commander named, and eight drawn by lot from the other
   twenty (`pick.mjs`, seed 1). `things.json` is the list. It is not shown to the Commander until the test is over.
2. **At most three calls** in all, to Gemini Helium at low effort. The first asks for all ten. A second may be used for recipes that code refuses, and a
   third for those that Claude, looking at a sheet of pictures, cannot recognise. What the first call alone gave is reported too.
3. **Code checks every recipe:** sizes, outlines that do not cross themselves, holes inside their outline, parts that touch, and at most 4,000 triangles.
4. **The Commander sees each thing turning, with a number and no name,** says what it is, and only then sees the name and how the game draws it today.
   They judge whether a name counts: "a bit of coal" is charcoal.
5. **It passes if at least 8 of the 10 are named.** One revision is allowed if it fails.
6. **The two examples in the prompt are not among the ten,** and nothing in the shape tools is made for one thing by name.
