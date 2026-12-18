// Verdigris Court — card pool.
//
// The Court is an open-information duel: both hands lie face-up on the table,
// so every card below is designed to be read at a glance by both players.
// Four suits, each with its own colour, glyph and temperament:
//   Ember — aggression, direct damage, Pierce
//   Tide  — healing, drawing, patience
//   Thorn — Guard walls, Drain, attrition
//   Gilt  — expensive finishers, Shield, tempo tricks
//
// A card definition is plain data. `kind` is "creature" or "spell".
// Creatures carry atk/hp and optional keywords:
//   guard  — enemy creatures must attack this one first
//   swift  — may attack the turn it is played
//   drain  — damage it deals heals its hero for the same amount
//   pierce — excess damage past a slain defender strikes the enemy hero
//   shield — the first damage it would take is prevented, then shield breaks
// Spells carry an `effect` the engine resolves (see engine.js).

export const SUITS = {
  ember: { name: "Ember", glyph: "▲", hue: "#ff7a3c", deep: "#7a2410", glow: "rgba(255,122,60,.55)" },
  tide:  { name: "Tide",  glyph: "●", hue: "#3fc6d8", deep: "#0d4256", glow: "rgba(63,198,216,.55)" },
  thorn: { name: "Thorn", glyph: "✦", hue: "#7fd069", deep: "#1e4d1a", glow: "rgba(127,208,105,.55)" },
  gilt:  { name: "Gilt",  glyph: "◆", hue: "#f2c14e", deep: "#6b4a08", glow: "rgba(242,193,78,.55)" },
};

export const KEYWORD_TEXT = {
  guard: "Guard — enemies must attack this first.",
  swift: "Swift — can attack the turn it is played.",
  drain: "Drain — damage dealt heals your hero.",
  pierce: "Pierce — excess damage strikes the enemy hero.",
  shield: "Shield — prevents the first damage taken.",
};

// id, name, suit, cost, then creature stats or a spell effect, plus flavour.
// `art` picks the procedural portrait motif drawn by render.js — every card
// face is painted in code (layered gradients + glyph geometry), no images.
export const CARDS = [
  // ---- Ember: burn bright, finish fast -----------------------------------
  { id: "cinder-imp",     name: "Cinder Imp",      suit: "ember", cost: 1, kind: "creature", atk: 2, hp: 1, keywords: ["swift"],            art: "flame",  text: "Swift",                 flavour: "It laughs at locked doors." },
  { id: "ash-lancer",     name: "Ash Lancer",      suit: "ember", cost: 2, kind: "creature", atk: 3, hp: 2, keywords: ["pierce"],           art: "spear",  text: "Pierce",                flavour: "The charge outlives the rider." },
  { id: "kiln-brute",     name: "Kiln Brute",      suit: "ember", cost: 4, kind: "creature", atk: 5, hp: 4, keywords: [],                   art: "brute",  text: "",                      flavour: "Fired twice. Angry once." },
  { id: "pyre-herald",    name: "Pyre Herald",     suit: "ember", cost: 5, kind: "creature", atk: 6, hp: 5, keywords: ["pierce"],           art: "herald", text: "Pierce",                flavour: "It announces the fire, then becomes it." },
  { id: "searing-bolt",   name: "Searing Bolt",    suit: "ember", cost: 2, kind: "spell", effect: { type: "damage", amount: 3, target: "any" },        art: "bolt",   text: "Deal 3 damage to any target.", flavour: "A short, bright argument." },
  { id: "ember-storm",    name: "Ember Storm",     suit: "ember", cost: 4, kind: "spell", effect: { type: "damageAllEnemy", amount: 2 },               art: "storm",  text: "Deal 2 damage to all enemy creatures.", flavour: "The sky keeps its sparks somewhere." },
  { id: "rekindle",       name: "Rekindle",        suit: "ember", cost: 1, kind: "spell", effect: { type: "buff", atk: 2, hp: 0, target: "friendly" }, art: "flame",  text: "Give a friendly creature +2 Attack.", flavour: "Old coals remember." },

  // ---- Tide: outlast, outdraw --------------------------------------------
  { id: "tide-acolyte",   name: "Tide Acolyte",    suit: "tide", cost: 1, kind: "creature", atk: 1, hp: 3, keywords: ["drain"],             art: "wave",   text: "Drain",                 flavour: "She counts the waves so they needn't." },
  { id: "mist-duelist",   name: "Mist Duelist",    suit: "tide", cost: 3, kind: "creature", atk: 3, hp: 3, keywords: ["swift"],             art: "duelist",text: "Swift",                 flavour: "By the time you see the blade, it has opinions." },
  { id: "deep-warden",    name: "Deep Warden",     suit: "tide", cost: 4, kind: "creature", atk: 3, hp: 6, keywords: ["guard"],             art: "warden", text: "Guard",                 flavour: "The harbour wall learned to walk." },
  { id: "leviathan-calf", name: "Leviathan Calf",  suit: "tide", cost: 6, kind: "creature", atk: 7, hp: 7, keywords: [],                    art: "leviathan", text: "",                   flavour: "Still teething on shipwrecks." },
  { id: "second-tide",    name: "Second Tide",     suit: "tide", cost: 2, kind: "spell", effect: { type: "healDraw", heal: 4, draw: 1 },                art: "wave",   text: "Restore 4 Health to your hero. Draw a card.", flavour: "What the sea takes, it returns with interest." },
  { id: "undertow",       name: "Undertow",        suit: "tide", cost: 3, kind: "spell", effect: { type: "stun", target: "enemy" },                     art: "vortex", text: "Freeze an enemy creature. It misses its next attack.", flavour: "The current has other plans for you." },
  { id: "clearwater",     name: "Clearwater",      suit: "tide", cost: 1, kind: "spell", effect: { type: "draw", draw: 2 },                             art: "drop",   text: "Draw 2 cards.",          flavour: "Look long enough and the bottom looks back." },

  // ---- Thorn: walls, roots, slow certainty -------------------------------
  { id: "briar-squire",   name: "Briar Squire",    suit: "thorn", cost: 1, kind: "creature", atk: 1, hp: 2, keywords: ["guard"],            art: "briar",  text: "Guard",                 flavour: "Polite. Pointy. In the way." },
  { id: "mossback",       name: "Mossback Elder",  suit: "thorn", cost: 3, kind: "creature", atk: 2, hp: 5, keywords: ["guard", "drain"],   art: "elder",  text: "Guard, Drain",          flavour: "A hill that decided to help." },
  { id: "thorn-ranger",   name: "Thorn Ranger",    suit: "thorn", cost: 3, kind: "creature", atk: 4, hp: 3, keywords: [],                   art: "ranger", text: "",                      flavour: "She maps the forest by walking it backwards." },
  { id: "grove-titan",    name: "Grove Titan",     suit: "thorn", cost: 7, kind: "creature", atk: 8, hp: 9, keywords: ["guard"],            art: "titan",  text: "Guard",                 flavour: "The court was built around it. Politely." },
  { id: "overgrowth",     name: "Overgrowth",      suit: "thorn", cost: 2, kind: "spell", effect: { type: "buff", atk: 1, hp: 3, target: "friendly" }, art: "vine",   text: "Give a friendly creature +1/+3.", flavour: "Given a season, everything is a wall." },
  { id: "sap-drain",      name: "Sap Drain",       suit: "thorn", cost: 3, kind: "spell", effect: { type: "drainBolt", amount: 3, target: "any" },     art: "sap",    text: "Deal 3 damage. Restore 3 Health to your hero.", flavour: "The tree thanks you for your contribution." },
  { id: "seedling-call",  name: "Seedling Call",   suit: "thorn", cost: 2, kind: "spell", effect: { type: "summon", token: "seedling", count: 2 },      art: "seed",   text: "Summon two 1/1 Seedlings with Guard.", flavour: "Small roots, long memories." },

  // ---- Gilt: polish, shields, the finishing flourish ---------------------
  { id: "gilt-page",      name: "Gilt Page",       suit: "gilt", cost: 1, kind: "creature", atk: 2, hp: 2, keywords: [],                    art: "page",   text: "",                      flavour: "Carries messages and grudges with equal care." },
  { id: "mirror-knight",  name: "Mirror Knight",   suit: "gilt", cost: 3, kind: "creature", atk: 3, hp: 4, keywords: ["shield"],            art: "knight", text: "Shield",                flavour: "Every blow lands on its own reflection." },
  { id: "sun-captain",    name: "Sun Captain",     suit: "gilt", cost: 5, kind: "creature", atk: 5, hp: 6, keywords: ["shield", "drain"],  art: "captain",text: "Shield, Drain",         flavour: "Her orders arrive before the dawn does." },
  { id: "verdigris-regent", name: "Verdigris Regent", suit: "gilt", cost: 8, kind: "creature", atk: 9, hp: 9, keywords: ["guard", "shield"], art: "regent", text: "Guard, Shield",       flavour: "The throne is green because she sat in it for a century." },
  { id: "gilded-verdict", name: "Gilded Verdict",  suit: "gilt", cost: 4, kind: "spell", effect: { type: "destroy", target: "enemy", maxHp: 99 },      art: "verdict",text: "Destroy an enemy creature.", flavour: "The court has considered. The court is done." },
  { id: "court-favour",   name: "Court Favour",    suit: "gilt", cost: 0, kind: "spell", effect: { type: "aether", amount: 2, draw: 1 },               art: "coin",   text: "Gain 2 Aether this turn. Draw a card.", flavour: "A nod from the throne spends like coin." },
  { id: "radiant-mend",   name: "Radiant Mend",    suit: "gilt", cost: 3, kind: "spell", effect: { type: "healAll", heal: 3 },                          art: "mend",   text: "Restore 3 Health to your hero and all your creatures.", flavour: "Gold leaf over every crack." },
];

// Token summoned by Seedling Call — not part of either deck.
export const TOKENS = {
  seedling: { id: "seedling", name: "Seedling", suit: "thorn", cost: 0, kind: "creature", atk: 1, hp: 1, keywords: ["guard"], art: "seed", text: "Guard", flavour: "It believes in you." },
};

export const CARD_BY_ID = Object.fromEntries([...CARDS, ...Object.values(TOKENS)].map((c) => [c.id, c]));

// Both duelists draft from the same court pool: two copies of every card,
// trimmed to a 30-card deck by the seeded shuffle in engine.js. Identical
// pools keep the open-information duel about sequencing, not collection.
export function buildDeck(rng) {
  const pool = [];
  for (const card of CARDS) pool.push(card.id, card.id);
  shuffle(pool, rng);
  return pool.slice(0, 30);
}

export function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Small deterministic PRNG (mulberry32) so ?seed= reproduces a match and
// screenshots are stable renders of real game states.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
