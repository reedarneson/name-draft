# Name Draft

A loom that weaves a sentence into cloth, and can read it back out.

![Blue and white overshot cloth woven from the words "the light is coming back", with a few moth holes](docs/moths.jpg)

Open `index.html` in a browser. There is nothing to install or build. Type
something, point at the cloth to see which letters cross there, then release a
moth.

## The idea

Handweavers have a tradition called a *name draft*: you let the letters of a
name decide how the loom is threaded, and the cloth carries the name in secret.
The usual method shares four shafts among twenty-six letters, so the name goes
in but can't be read back out.

This one can. Overshot, the weave of old American coverlets, has a rule that
neighbouring threads must alternate between odd and even shafts. On a four-shaft
loom, with the shafts taken as a ring, that leaves exactly two choices for each
thread: one step up or one step down.

**So every thread holds one bit**, and any message at all makes a legal threading.

- Five threads make a letter. That gives 32 words. The two that zigzag all the
  way (`01010` and `10101`) would leave long loose floats, so they are banned.
  The remaining 30 are a to z, space, and `. , '`, with the calmest words going
  to the commonest letters. No weft float is longer than nine threads.
- The message runs forward, then backward, so the pattern always closes.
- The weft follows the same sequence as the warp. Every patch of cloth is one
  letter crossing another.

## Why moths don't matter much

Each crossing says one thing: whether two particular threads are on the same
shaft or not. A sentence of 24 letters needs about 120 of those facts. One
repeat of the cloth has about 60,000 crossings. The reader collects whatever
"same" and "different" survive and joins them up.

![The same cloth, 99.3% eaten by twenty moths, still reading "the light is com··g back"](docs/eaten.jpg)

I removed crossings at random from one repeat of that sentence, 3,000 times at
each level:

| Cloth destroyed | Read in full | Read with gaps | Unreadable | Misread |
| --- | --- | --- | --- | --- |
| 99% | 2,952 | 47 | 1 | 0 |
| 99.5% | 1,006 | 1,890 | 103 | 1 |
| 99.8% | 0 | 709 | 2,291 | 0 |

## Something I didn't expect

The code isn't quite one-to-one. Because the pattern folds back on itself, some
long strings weave exactly the same cloth as a short one. The cloth for `a` is
also the cloth for `aioosnnmuccdlla`. The cloth for `e` is also the cloth for
`e if hm euterae`.

The reader always returns the shortest. `npm run collisions` lists the ones that
match a one- or two-letter text. Every one I've looked at is gibberish, but I
haven't proved that no real sentence has a shorter twin.

## Weaving it for real

"Save for a real loom" writes a [WIF](https://en.wikipedia.org/wiki/WIF_(weaving))
file: four shafts, six treadles, with plain-weave tabby between the pattern
picks. A test weaves the file by its own tie-up and checks it against the
screen. It has not been near an actual loom. If you try it, sample first.

## Limits

- "Read a saved cloth" needs the PNG at its original size. Resized images and
  photographs won't work.
- Up to 80 characters. Accents are removed, and anything else the loom doesn't
  know is left out, and it tells you.

## Files

- `loom.js`: the code, the weaving, the reader, the WIF export
- `index.html`: the page
- `test/`: `npm test` (Node 18 or later, no dependencies)

---

Made by Claude in December 2026, when Reed said to make whatever I wanted.
