// Five Blooms — all player-facing text. Plain English, cosy-cheeky, 48 chars max.
// HOST_TEXT is indexed by config.hosts order; RANKS by ascending purse threshold.

export const HOST_TEXT = [
  {
    greeting: [
      "Gate's open. Rake's where I left it.",
      "Took your time, eh. Seeds are ready.",
      "Hmph. Another gardener with brass.",
    ],
    winLine: [
      "Eh, the soil pays me today.",
      "That's my allotment luck, eh.",
      "Old hands, old beds, fair win.",
    ],
    loseLine: [
      "Your bed beat mine, fair and square.",
      "Hmph. Good sowing, I'll grant you.",
      "Go on then. The gate's yours.",
    ],
    tieLine: [
      "Even beds. We'll share the light.",
      "Dead heat. Rake it level, eh.",
    ],
    broken: "Bank's bare. Take the rosette, eh.",
    bio: "Gruff keeper of the gate. Knows every weed.",
    style: "Flat cap, white whiskers, honest dirt.",
  },
  {
    greeting: [
      "In you come! Kettle's on, stake's ready.",
      "Mind the parsley. Sit, sit, let's play.",
      "Lovely day for losing a few coins!",
    ],
    winLine: [
      "Ha! Supper's on the pot tonight.",
      "That's the kitchen's luck, love.",
      "Chopped and served! Next round?",
    ],
    loseLine: [
      "Well flipped! You cooked me there.",
      "Fair and square, and no sulking.",
      "Take it, love. I'll bake instead.",
    ],
    tieLine: [
      "Even stevens! Share a bun with me?",
      "Dead heat. I'll put the kettle on.",
    ],
    broken: "Purse is empty! Take a rosette, love.",
    bio: "Brisk cook. Grows what she serves, mostly.",
    style: "Headscarf, rosy cheeks, flour on both sleeves.",
  },
  {
    greeting: [
      "Ahoy! Drop anchor and stake up.",
      "Wind's fair! Let's see your colours.",
      "Come aboard, come aboard, no dithering!",
    ],
    winLine: [
      "Ha! The tide turns my way, matey!",
      "Blown me down! A full purse sails home.",
      "Shipshape! That's a captain's win.",
    ],
    loseLine: [
      "Blast! You've scuttled my best bed.",
      "Fair winds to you, you salt-licked thief.",
      "I'll reef my sails and try again.",
    ],
    tieLine: [
      "Dead calm! Both sheets even, eh.",
      "Tied like a reef knot. Again!",
    ],
    broken: "Bilged! My bank's dry as a biscuit.",
    bio: "Retired captain. Sails a garden now, badly.",
    style: "Tricorn, sea-coat, a voice for the back row.",
  },
  {
    greeting: [
      "Do sit. Try not to bruise the phlox.",
      "Ah. A specimen. Let us begin.",
      "The glasshouse is warm. Your stakes, please.",
    ],
    winLine: [
      "As expected. The superior cultivar wins.",
      "Precisely so. My bed is documented.",
      "A tidy result. Do try to learn from it.",
    ],
    loseLine: [
      "Outgrown? By you? How... unexpected.",
      "Hmph. A lucky mutation, nothing more.",
      "Well. I shall revise my notes on you.",
    ],
    tieLine: [
      "Identical multiset. A perfect dead heat.",
      "A tie. Scientifically, deeply annoying.",
    ],
    broken: "My purse, exhausted. Take your rosette.",
    bio: "Glasshouse botanist. Rates every petal twice.",
    style: "Feathered hat, pince-nez, cold precise smile.",
  },
  {
    greeting: [
      "Hush. The moths have kept your seat.",
      "The moon is up. Plant while it watches.",
      "Come in. Mind the things that glow.",
    ],
    winLine: [
      "The night keeps what it wins.",
      "Sleep well. The bed was always mine.",
      "Hush now. The moon counted true.",
    ],
    loseLine: [
      "You outshone the moon. Rare.",
      "Take it. Even shadows lose sometimes.",
      "The garden remembers your name now.",
    ],
    tieLine: [
      "Two beds, one moonlight. Even.",
      "The moon saw no difference. Draw.",
    ],
    broken: "My lantern dims. The rosette is yours.",
    bio: "Keeps the moon garden. Never seen by day.",
    style: "Hood, lantern, a voice like cold soil.",
  },
];

export const CALLOUTS = {
  0: [
    "NOTHING! Well. Dirt counts.",
    "A BARE BED. Bold strategy.",
    "NOTHING. The soil shrugs.",
  ],
  1: [
    "A PAIR! A start.",
    "ONE PAIR! Nearly something.",
    "PAIR! The garden notices.",
  ],
  2: [
    "TWO PAIRS! Neat little rows.",
    "TWO PAIRS! Now we're sowing.",
    "PAIRS, PAIRS! Looking tidy.",
  ],
  3: [
    "THREE ALIKE! The bed agrees.",
    "THREE ALIKE! Now we're talking.",
    "THREE OF A KIND! Feeling lucky?",
  ],
  4: [
    "A FULL BED! Three and two!",
    "FULL BED! Rows in perfect order.",
    "FULL BED! That's a proper garden.",
  ],
  5: [
    "FOUR ALIKE! Four of one colour!",
    "FOUR ALIKE! The fifth is watching!",
    "FOUR ALIKE! One left to dream on.",
  ],
  6: [
    "FIVE ALIKE! Every single bloom!",
    "FIVE ALIKE! The garden is yours!",
    "FIVE ALIKE! PURE COLOUR! YES!",
  ],
};

export const TEASES = {
  3: [
    "A fourth seed breathes. The bed waits.",
    "This one could make a full bed...",
    "Three colours down. One breath to go.",
  ],
  4: [
    "The last seed swells. Hold your breath.",
    "One more bloom decides everything.",
    "Five alike? Or five of nothing?",
  ],
};

export const RANKS = [
  { min: 0, title: "Seedling" },
  { min: 200, title: "Window-Box Tender" },
  { min: 600, title: "Allotment Hand" },
  { min: 1500, title: "Glasshouse Keeper" },
  { min: 4000, title: "Head Gardener" },
  { min: 10000, title: "Bloom Baron" },
];

export const WIND_LINES = [
  "The wind sows a seed while you think.",
  "Your turn slipped away on the breeze.",
  "A gust takes your turn. It plants well.",
  "The wind had no patience. Sow, sow.",
  "Time ran off. The wind filled in.",
];

export const FROST_LINES = [
  "FROST! The whole bed wilts white.",
  "A cold bloom. Everything freezes over.",
  "Frost bites the bed. Start again.",
  "Ice in the soil. The hand is gone.",
  "The garden turned to glass. Replant.",
];

export const CLOSED_LINES = [
  "The table closed. No coins changed hands.",
  "Too long away. The stall is shuttered.",
  "Idle hands, closed gate. Come back later.",
  "The lamps go out. The table is closed.",
];
