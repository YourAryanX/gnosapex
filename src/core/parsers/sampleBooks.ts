export interface BuiltInSample {
  id: string;
  title: string;
  author: string;
  fileName: string;
  hue: number;
  content: string;
}

export const BUILT_IN_SAMPLES: BuiltInSample[] = [
  {
    id: 'sample-architecture-of-reading',
    title: 'On Paper, Light, and Deep Reading',
    author: 'Gnosapex Anthology',
    fileName: 'On Paper, Light, and Deep Reading.txt',
    hue: 24,
    content: `# On Paper, Light, and Deep Reading

## Chapter I — The Quiet Architecture of the Page

When a reader opens a physical book, the mind enters an agreement with stillness. Paper does not buzz, notify, or demand a hurried scroll. It reflects the light already resting in the room, letting the eye move across ink at a human pace.

Cognitive researchers call this spatial grounding. As your fingers weigh the pages already turned against the thicker stack waiting on the right, your memory quietly builds a landscape of ideas. You do not merely remember what a passage argued; you remember that it stood near the top of a left-hand page, two-thirds of the way through the chapter.

---

## Chapter II — Why Small Screens Break the Spell

On a narrow phone display, traditional fixed pages force an exhausting choreography. You pinch to enlarge a paragraph, trace a sentence past the edge of the glass, drag horizontally to catch its ending, and slide back to locate the start of the next line. Every return sweep risks losing your place.

Worse still, an uncalibrated pure-white screen radiates like a small lamp held a foot from your face. High-contrast black letters bleed subtly against harsh luminance, tiring the ciliary muscles long before the chapter ends.

> "True comfort in digital reading begins when the glass stops insisting it is a feed, and learns the patience of paper."

---

## Chapter III — How to Read Comfortably Anywhere

1. Switch to Folio Pages to turn crisp, viewport-fitted sheets with a single tap or thumb flick—never dragging sideways across a line.

2. Tap the Ink Ruler icon when reading in motion or late at night; glide the right-edge thumb rail to keep your eyes anchored without squinting.

3. Open the Paper & Scan Studio to warm the substrate, add subtle cotton grain, or rescue dim camera-scanned PDFs by stripping uneven shadows in real time.

4. Toggle between Lucid Glass and Atelier Paper whenever your mood shifts—from translucent floating minimalism to warm tactile bookcraft.`,
  },
  {
    id: 'sample-midnight-bookshop',
    title: 'Letters from the Inkbound Studio',
    author: 'Clara Vance',
    fileName: 'Letters from the Inkbound Studio.txt',
    hue: 152,
    content: `# Letters from the Inkbound Studio

## Part I — Rain on the Skylight

Every autumn, before the first frost settled over the canal, old Arthur brought down the brass reading lamps and tested each switch twice. He believed light had texture, just like linen or cedar.

"Never read under a cold bulb," he liked to tell apprentices while trimming margins at the wooden press. "Cold light hurries the eye. Warm light invites the mind to linger."

Outside, steady rain traced thin silver threads down the skylight. Inside, trays of freshly bound signatures smelled faintly of cotton rag and beeswax.

---

## Part II — The Dog-Eared Map

People often apologized to Arthur when they returned a borrowed volume with folded corners or pencil notes in the margin. He only smiled and ran his thumb along the creased edge.

"A spotless book has only been stored," he said. "A dog-eared book has been lived in. Those little folds are milestones—proof that you paused right here to think."

Try tapping the top-right corner of this page to leave a subtle fold, or pull down the silk bookmark ribbon to save your place before turning onward.`,
  },
];
