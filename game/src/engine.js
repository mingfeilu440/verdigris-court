// Verdigris Court — rules engine.
//
// Pure state + transitions, no DOM. render.js paints whatever this holds;
// main.js turns clicks and keys into the actions exported here. The AI uses
// the same action functions as the human, so there is exactly one ruleset.
//
// A match: two heroes at 26 health, aether that grows 1→7 across rounds,
// five-card opening hands (both face-up — the Court hides nothing), a board
// of at most five creatures per side, and fatigue when a deck runs dry.

import { CARD_BY_ID, buildDeck, makeRng } from "./cards.js";

export const HERO_HP = 26;
export const BOARD_MAX = 5;
export const HAND_MAX = 8;
export const AETHER_MAX = 7;

let uidCounter = 1;

function makeCreature(cardId, owner) {
  const def = CARD_BY_ID[cardId];
  return {
    uid: uidCounter++,
    cardId,
    owner,
    atk: def.atk,
    hp: def.hp,
    maxHp: def.hp,
    keywords: [...(def.keywords || [])],
    shieldUp: (def.keywords || []).includes("shield"),
    frozen: false,
    summonedTurn: -1,
    attackedTurn: -1,
  };
}

function makeSide(name, title, rng) {
  return {
    name,
    title,
    hp: HERO_HP,
    maxHp: HERO_HP,
    aether: 0,
    aetherMax: 0,
    deck: buildDeck(rng),
    hand: [], // card ids, face-up by design
    board: [], // creature objects
    fatigue: 0,
    cardsPlayed: 0,
    damageDealt: 0,
  };
}

export function newMatch(seed = 1) {
  uidCounter = 1;
  const rng = makeRng(seed);
  const state = {
    seed,
    rng,
    turn: 0, // increments every half-turn; round = ceil((turn+1)/2)
    active: "player",
    phase: "playing", // "playing" | "won" | "lost"
    log: [],
    lastEvents: [], // transient cues for render/audio: {kind, ...}
    sides: {
      player: makeSide("You", "Challenger of the Court", rng),
      rival: makeSide("Seraphelle", "the Verdigris Regent", rng),
    },
  };
  for (let i = 0; i < 5; i++) {
    drawCard(state, "player", true);
    drawCard(state, "rival", true);
  }
  beginTurn(state, "player");
  pushLog(state, "The court is seated. Both hands lie open — plan in plain sight.");
  return state;
}

export function other(who) {
  return who === "player" ? "rival" : "player";
}

export function roundOf(state) {
  return Math.floor(state.turn / 2) + 1;
}

function pushLog(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

function emit(state, event) {
  state.lastEvents.push(event);
}

export function drawCard(state, who, silent = false) {
  const side = state.sides[who];
  if (side.deck.length === 0) {
    side.fatigue += 1;
    damageHero(state, who, side.fatigue, "fatigue");
    pushLog(state, `${side.name} reaches for an empty deck — fatigue ${side.fatigue}.`);
    return null;
  }
  const cardId = side.deck.pop();
  if (side.hand.length >= HAND_MAX) {
    pushLog(state, `${side.name}'s hand is full; ${CARD_BY_ID[cardId].name} is discarded.`);
    return cardId;
  }
  side.hand.push(cardId);
  if (!silent) emit(state, { kind: "draw", who });
  return cardId;
}

function beginTurn(state, who) {
  const side = state.sides[who];
  side.aetherMax = Math.min(AETHER_MAX, side.aetherMax + 1);
  side.aether = side.aetherMax;
  for (const c of side.board) {
    if (c.frozen) {
      c.frozen = false;
      c.attackedTurn = state.turn; // thawing costs the attack
    }
  }
}

export function endTurn(state) {
  if (state.phase !== "playing") return;
  const next = other(state.active);
  state.active = next;
  state.turn += 1;
  beginTurn(state, next);
  drawCard(state, next);
  pushLog(state, next === "player" ? `— Round ${roundOf(state)}: your move. —` : `— Seraphelle considers the open table. —`);
  emit(state, { kind: "turn", who: next });
}

// ---- playing cards ---------------------------------------------------------

export function canPlay(state, who, handIndex) {
  if (state.phase !== "playing" || state.active !== who) return false;
  const side = state.sides[who];
  const cardId = side.hand[handIndex];
  if (!cardId) return false;
  const def = CARD_BY_ID[cardId];
  if (def.cost > side.aether) return false;
  if (def.kind === "creature" && side.board.length >= BOARD_MAX) return false;
  if (def.kind === "spell" && spellNeedsTarget(def) && legalTargets(state, who, def).length === 0) return false;
  return true;
}

export function spellNeedsTarget(def) {
  return def.kind === "spell" && ["damage", "drainBolt", "buff", "stun", "destroy"].includes(def.effect.type);
}

// Targets are {type:"hero", who} or {type:"creature", uid}.
export function legalTargets(state, who, def) {
  const foe = other(who);
  const targets = [];
  const eff = def.effect;
  if (!eff) return targets;
  if (eff.target === "any") {
    targets.push({ type: "hero", who: foe }, { type: "hero", who });
    for (const c of [...state.sides[who].board, ...state.sides[foe].board]) {
      targets.push({ type: "creature", uid: c.uid });
    }
  } else if (eff.target === "enemy") {
    for (const c of state.sides[foe].board) targets.push({ type: "creature", uid: c.uid });
  } else if (eff.target === "friendly") {
    for (const c of state.sides[who].board) targets.push({ type: "creature", uid: c.uid });
  }
  return targets;
}

export function findCreature(state, uid) {
  for (const who of ["player", "rival"]) {
    const found = state.sides[who].board.find((c) => c.uid === uid);
    if (found) return found;
  }
  return null;
}

export function playCard(state, who, handIndex, target = null) {
  if (!canPlay(state, who, handIndex)) return false;
  const side = state.sides[who];
  const foe = other(who);
  const [cardId] = side.hand.splice(handIndex, 1);
  const def = CARD_BY_ID[cardId];
  side.aether -= def.cost;
  side.cardsPlayed += 1;

  if (def.kind === "creature") {
    const creature = makeCreature(cardId, who);
    creature.summonedTurn = state.turn;
    side.board.push(creature);
    pushLog(state, `${side.name} plays ${def.name} (${def.atk}/${def.hp}).`);
    emit(state, { kind: "summon", who, uid: creature.uid, cardId });
    return true;
  }

  pushLog(state, `${side.name} casts ${def.name}.`);
  emit(state, { kind: "spell", who, cardId });
  const eff = def.effect;
  switch (eff.type) {
    case "damage":
      applyDamageToTarget(state, who, target, eff.amount);
      break;
    case "drainBolt":
      applyDamageToTarget(state, who, target, eff.amount);
      healHero(state, who, eff.amount);
      break;
    case "damageAllEnemy":
      for (const c of [...state.sides[foe].board]) damageCreature(state, who, c, eff.amount);
      break;
    case "buff": {
      const c = findCreature(state, target?.uid);
      if (c) {
        c.atk += eff.atk;
        c.hp += eff.hp;
        c.maxHp += eff.hp;
        emit(state, { kind: "buff", uid: c.uid });
      }
      break;
    }
    case "stun": {
      const c = findCreature(state, target?.uid);
      if (c) {
        c.frozen = true;
        emit(state, { kind: "freeze", uid: c.uid });
      }
      break;
    }
    case "destroy": {
      const c = findCreature(state, target?.uid);
      if (c) {
        c.hp = 0;
        c.shieldUp = false;
        sweepDead(state);
        emit(state, { kind: "destroy", uid: c.uid });
      }
      break;
    }
    case "healDraw":
      healHero(state, who, eff.heal);
      for (let i = 0; i < eff.draw; i++) drawCard(state, who);
      break;
    case "draw":
      for (let i = 0; i < eff.draw; i++) drawCard(state, who);
      break;
    case "healAll":
      healHero(state, who, eff.heal);
      for (const c of side.board) c.hp = Math.min(c.maxHp, c.hp + eff.heal);
      emit(state, { kind: "healAll", who });
      break;
    case "aether":
      side.aether += eff.amount;
      for (let i = 0; i < (eff.draw || 0); i++) drawCard(state, who);
      break;
    case "summon":
      for (let i = 0; i < eff.count && side.board.length < BOARD_MAX; i++) {
        const token = makeCreature(eff.token, who);
        token.summonedTurn = state.turn;
        side.board.push(token);
        emit(state, { kind: "summon", who, uid: token.uid, cardId: eff.token });
      }
      break;
  }
  checkEnd(state);
  return true;
}

// ---- combat ----------------------------------------------------------------

export function canAttack(state, creature) {
  if (state.phase !== "playing" || state.active !== creature.owner) return false;
  if (creature.attackedTurn === state.turn) return false;
  if (creature.frozen) return false;
  if (creature.summonedTurn === state.turn && !creature.keywords.includes("swift")) return false;
  return creature.atk > 0;
}

// Guard rule: while the defender fields a Guard creature, attackers may only
// target Guard creatures — never the hero, never a non-Guard creature.
export function legalAttackTargets(state, attacker) {
  const foe = other(attacker.owner);
  const guards = state.sides[foe].board.filter((c) => c.keywords.includes("guard"));
  if (guards.length > 0) return guards.map((c) => ({ type: "creature", uid: c.uid }));
  return [
    { type: "hero", who: foe },
    ...state.sides[foe].board.map((c) => ({ type: "creature", uid: c.uid })),
  ];
}

export function attack(state, attackerUid, target) {
  const attacker = findCreature(state, attackerUid);
  if (!attacker || !canAttack(state, attacker)) return false;
  const legal = legalAttackTargets(state, attacker);
  const ok = legal.some((t) =>
    t.type === target.type && (t.type === "hero" ? t.who === target.who : t.uid === target.uid));
  if (!ok) return false;

  attacker.attackedTurn = state.turn;
  const who = attacker.owner;
  emit(state, { kind: "attack", uid: attacker.uid, target });

  if (target.type === "hero") {
    damageHero(state, target.who, attacker.atk, "attack");
    state.sides[who].damageDealt += attacker.atk;
    if (attacker.keywords.includes("drain")) healHero(state, who, attacker.atk);
    pushLog(state, `${CARD_BY_ID[attacker.cardId].name} strikes ${state.sides[target.who].name} for ${attacker.atk}.`);
  } else {
    const defender = findCreature(state, target.uid);
    if (!defender) return false;
    const defenderHpBefore = defender.hp;
    damageCreature(state, who, defender, attacker.atk);
    if (attacker.keywords.includes("drain")) healHero(state, who, attacker.atk);
    if (attacker.keywords.includes("pierce") && defender.hp <= 0) {
      const excess = attacker.atk - defenderHpBefore;
      if (excess > 0) {
        damageHero(state, defender.owner, excess, "pierce");
        pushLog(state, `Pierce: ${excess} spills through to ${state.sides[defender.owner].name}.`);
      }
    }
    // The defender strikes back with its own attack value.
    if (defender.hp > 0 || true) damageCreature(state, defender.owner, attacker, defender.atk, true);
    pushLog(state, `${CARD_BY_ID[attacker.cardId].name} trades blows with ${CARD_BY_ID[defender.cardId].name}.`);
  }
  sweepDead(state);
  checkEnd(state);
  return true;
}

// ---- damage / healing / death ----------------------------------------------

function applyDamageToTarget(state, source, target, amount) {
  if (!target) return;
  if (target.type === "hero") {
    damageHero(state, target.who, amount, "spell");
    if (target.who !== source) state.sides[source].damageDealt += amount;
  } else {
    const c = findCreature(state, target.uid);
    if (c) damageCreature(state, source, c, amount);
  }
  sweepDead(state);
}

export function damageCreature(state, source, creature, amount, isRetaliation = false) {
  if (amount <= 0 || creature.hp <= 0) return;
  if (creature.shieldUp) {
    creature.shieldUp = false;
    emit(state, { kind: "shieldBreak", uid: creature.uid });
    pushLog(state, `${CARD_BY_ID[creature.cardId].name}'s shield shatters.`);
    return;
  }
  creature.hp -= amount;
  emit(state, { kind: "hurt", uid: creature.uid, amount, retaliation: isRetaliation });
}

export function damageHero(state, who, amount, cause) {
  if (amount <= 0) return;
  const side = state.sides[who];
  side.hp -= amount;
  emit(state, { kind: "heroHurt", who, amount, cause });
}

export function healHero(state, who, amount) {
  const side = state.sides[who];
  const before = side.hp;
  side.hp = Math.min(side.maxHp, side.hp + amount);
  if (side.hp > before) emit(state, { kind: "heroHeal", who, amount: side.hp - before });
}

function sweepDead(state) {
  for (const who of ["player", "rival"]) {
    const side = state.sides[who];
    const dead = side.board.filter((c) => c.hp <= 0);
    for (const c of dead) {
      emit(state, { kind: "death", uid: c.uid, cardId: c.cardId, who });
      pushLog(state, `${CARD_BY_ID[c.cardId].name} falls.`);
    }
    side.board = side.board.filter((c) => c.hp > 0);
  }
}

function checkEnd(state) {
  if (state.phase !== "playing") return;
  const p = state.sides.player.hp;
  const r = state.sides.rival.hp;
  if (r <= 0 && p > 0) state.phase = "won";
  else if (p <= 0) state.phase = "lost";
  if (state.phase !== "playing") {
    pushLog(state, state.phase === "won" ? "The Regent bows. The court is yours." : "The court dims. Seraphelle keeps her throne.");
    emit(state, { kind: "end", phase: state.phase });
  }
}

// ---- the Regent's mind ------------------------------------------------------
// A transparent heuristic: she sees exactly what you see (your open hand
// included) and values board presence, lethal, and not wasting removal.

function creatureValue(c) {
  let v = c.atk * 1.15 + c.hp;
  if (c.keywords.includes("guard")) v += 1.2;
  if (c.keywords.includes("shield") && c.shieldUp) v += 1.6;
  if (c.keywords.includes("drain")) v += c.atk * 0.5;
  if (c.keywords.includes("pierce")) v += 0.8;
  if (c.keywords.includes("swift")) v += 0.6;
  if (c.frozen) v -= 1.5;
  return v;
}

function boardValue(state, who) {
  return state.sides[who].board.reduce((sum, c) => sum + creatureValue(c), 0);
}

// Returns one action at a time so main.js can animate her turn step by step:
// {type:"play", handIndex, target} | {type:"attack", uid, target} | {type:"end"}
export function rivalNextAction(state) {
  const who = "rival";
  const side = state.sides[who];
  const foe = state.sides.player;

  // 1. Lethal check: total ready attack vs the player's health, respecting Guard.
  const ready = side.board.filter((c) => canAttack(state, c));
  const playerGuards = foe.board.filter((c) => c.keywords.includes("guard"));
  if (playerGuards.length === 0) {
    const reach = ready.reduce((s, c) => s + c.atk, 0);
    const burn = side.hand
      .map((id) => CARD_BY_ID[id])
      .filter((d) => d.kind === "spell" && d.effect.type === "damage" && d.cost <= side.aether)
      .reduce((s, d) => s + d.effect.amount, 0);
    if (reach + burn >= foe.hp && ready.length > 0) {
      return { type: "attack", uid: ready[0].uid, target: { type: "hero", who: "player" } };
    }
  }

  // 2. Play the best affordable card. Creatures first (board presence wins
  //    open-information duels), then removal on real threats, then value.
  let best = null;
  side.hand.forEach((cardId, handIndex) => {
    if (!canPlay(state, who, handIndex)) return;
    const def = CARD_BY_ID[cardId];
    let score = -Infinity;
    let target = null;
    if (def.kind === "creature") {
      score = def.atk * 1.15 + def.hp + def.keywords.length * 0.9 - def.cost * 0.35;
      if (foe.board.some((c) => canAttack(state, c)) && def.keywords.includes("guard")) score += 2;
    } else {
      const eff = def.effect;
      if (eff.type === "damage" || eff.type === "drainBolt") {
        const threats = foe.board.filter((c) => c.hp <= eff.amount && !c.shieldUp);
        if (threats.length) {
          const t = threats.sort((a, b) => creatureValue(b) - creatureValue(a))[0];
          if (creatureValue(t) >= 4.5) { score = creatureValue(t); target = { type: "creature", uid: t.uid }; }
        }
        if (score === -Infinity && foe.hp <= eff.amount) { score = 99; target = { type: "hero", who: "player" }; }
      } else if (eff.type === "destroy") {
        const big = foe.board.filter((c) => creatureValue(c) >= 8).sort((a, b) => creatureValue(b) - creatureValue(a))[0];
        if (big) { score = creatureValue(big) - 1; target = { type: "creature", uid: big.uid }; }
      } else if (eff.type === "damageAllEnemy") {
        const kills = foe.board.filter((c) => c.hp <= eff.amount && !c.shieldUp).length;
        if (foe.board.length >= 2 && kills >= 1) score = 3 + kills * 2.2;
      } else if (eff.type === "stun") {
        const big = foe.board.filter((c) => c.atk >= 5).sort((a, b) => b.atk - a.atk)[0];
        if (big) { score = big.atk * 0.8; target = { type: "creature", uid: big.uid }; }
      } else if (eff.type === "buff") {
        const mine = [...side.board].sort((a, b) => creatureValue(b) - creatureValue(a))[0];
        if (mine) { score = 2.4; target = { type: "creature", uid: mine.uid }; }
      } else if (eff.type === "summon") {
        if (side.board.length <= BOARD_MAX - 2) score = 3.4;
      } else if (eff.type === "healDraw" || eff.type === "healAll") {
        if (side.hp <= 14) score = 3.2;
      } else if (eff.type === "draw" || eff.type === "aether") {
        score = 2.8;
      }
    }
    if (score > (best?.score ?? 1.6)) best = { type: "play", handIndex, target, score };
  });
  if (best) return best;

  // 3. Attack: favourable trades first, otherwise go face (through Guard if forced).
  //    When the player's board threatens lethal within two turns, she stops
  //    racing and starts removing attackers — an open hand cuts both ways.
  const incoming = foe.board.reduce((s, c) => s + c.atk, 0);
  const onDefence = incoming >= 8 || incoming * 2 >= side.hp;
  for (const attacker of ready) {
    const targets = legalAttackTargets(state, attacker);
    let chosen = null;
    let chosenScore = 0;
    for (const t of targets) {
      if (t.type === "hero") {
        const score = attacker.atk * (onDefence ? 0.35 : 0.9) + (foe.hp <= 10 ? 2.5 : 0);
        if (score > chosenScore) { chosen = t; chosenScore = score; }
      } else {
        const defender = findCreature(state, t.uid);
        const kills = defender.hp <= attacker.atk && !defender.shieldUp;
        const dies = attacker.hp <= defender.atk && !attacker.shieldUp;
        let score = 0;
        if (kills && !dies) score = creatureValue(defender) + 1;
        else if (kills && dies) score = creatureValue(defender) - creatureValue(attacker) + 0.4 + (onDefence ? defender.atk * 0.7 : 0);
        else if (defender.keywords.includes("guard")) score = 1.1; // must chew through eventually
        else score = -2; // bad trade, skip
        if (score > chosenScore) { chosen = t; chosenScore = score; }
      }
    }
    // A creature that can only make a bad trade holds back — unless Guard
    // leaves no other legal target and the wall must come down.
    if (chosen) return { type: "attack", uid: attacker.uid, target: chosen };
    if (playerGuards.length > 0 && ready.length >= 2) {
      const weakestGuard = [...playerGuards].sort((a, b) => a.hp - b.hp)[0];
      return { type: "attack", uid: attacker.uid, target: { type: "creature", uid: weakestGuard.uid } };
    }
  }

  return { type: "end" };
}

export function applyRivalAction(state, action) {
  if (action.type === "play") return playCard(state, "rival", action.handIndex, action.target);
  if (action.type === "attack") return attack(state, action.uid, action.target);
  endTurn(state);
  return true;
}

// A curated mid-game tableau for screenshots: real cards, real rules state,
// arranged so one frame shows both open hands, a contested board, Guard and
// Shield icons, aether, health and the log — the whole game at a glance.
export function showcaseState(seed = 7) {
  const state = newMatch(seed);
  const p = state.sides.player;
  const r = state.sides.rival;
  state.turn = 8; // round 5
  state.active = "player";
  p.hp = 19; r.hp = 17;
  p.aetherMax = 5; p.aether = 4;
  r.aetherMax = 5; r.aether = 1;
  p.hand = ["searing-bolt", "mirror-knight", "second-tide", "ash-lancer", "court-favour"];
  r.hand = ["gilded-verdict", "kiln-brute", "undertow", "briar-squire"];
  const place = (who, cardId, atkBonus = 0, hpNow = null, ready = true) => {
    const c = makeCreature(cardId, who);
    c.atk += atkBonus;
    if (hpNow !== null) c.hp = hpNow;
    c.summonedTurn = ready ? state.turn - 2 : state.turn;
    state.sides[who].board.push(c);
    return c;
  };
  place("rival", "mossback", 0, 4);
  place("rival", "pyre-herald", 0, 5);
  place("rival", "tide-acolyte", 0, 2);
  place("player", "sun-captain", 0, 5);
  place("player", "thorn-ranger", 1, 3);
  place("player", "briar-squire", 0, 2);
  state.log = [
    "Seraphelle plays Pyre Herald (6/5).",
    "Sun Captain trades blows with Mossback Elder.",
    "— Round 5: your move. —",
    "Both hands lie open. The Verdict in her hand is the problem.",
  ];
  return state;
}
