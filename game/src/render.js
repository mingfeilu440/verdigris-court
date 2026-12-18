// Verdigris Court — rendering.
//
// Everything on screen is DOM + CSS: card portraits are procedural (suit
// gradient, concentric court rings, one large motif glyph per card), so the
// game ships no image files and every screenshot is a true render of this
// code. render(state, ui) repaints the table from engine state; ui carries
// the interaction layer's selection so highlights survive repaints.

import { CARD_BY_ID, SUITS } from "./cards.js";
import { canAttack, canPlay, legalAttackTargets, legalTargets, roundOf, spellNeedsTarget } from "./engine.js";

// One motif glyph per art key — the "portrait" of each card.
const MOTIFS = {
  flame: "♨", spear: "†", brute: "♜", herald: "♞", bolt: "ϟ", storm: "☄",
  wave: "≈", duelist: "⚔", warden: "♟", leviathan: "🐋", vortex: "◎", drop: "💧",
  briar: "❦", elder: "♣", ranger: "➶", titan: "♚", vine: "❧", sap: "♠",
  seed: "🌱", page: "✉", knight: "♞", captain: "☀", regent: "♛",
  verdict: "⚖", coin: "◉", mend: "✚",
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Bold the keyword names inside rules text without ever injecting raw HTML
// from data — the pool is ours, but textContent discipline is free.
function rulesText(def) {
  const wrap = el("div", "card-text");
  const keywords = ["Guard", "Swift", "Drain", "Pierce", "Shield", "Freeze", "Destroy"];
  let rest = def.text || "";
  while (rest.length) {
    let hit = null;
    let hitAt = Infinity;
    for (const kw of keywords) {
      const at = rest.indexOf(kw);
      if (at !== -1 && at < hitAt) { hit = kw; hitAt = at; }
    }
    if (!hit) { wrap.append(document.createTextNode(rest)); break; }
    if (hitAt > 0) wrap.append(document.createTextNode(rest.slice(0, hitAt)));
    const b = el("b", "", hit);
    wrap.append(b);
    rest = rest.slice(hitAt + hit.length);
  }
  return wrap;
}

// A card face. `creature` is set for board cards (live atk/hp, shield,
// frozen); hand cards show their printed values.
export function cardElement(cardId, creature = null) {
  const def = CARD_BY_ID[cardId];
  const suit = SUITS[def.suit];
  const card = el("article", `card suit-${def.suit}`);
  card.dataset.cardId = cardId;
  if (creature) card.dataset.uid = String(creature.uid);
  card.title = `${def.name} — ${suit.name} ${def.kind}, cost ${def.cost}. ${def.text} ${def.flavour}`;

  const head = el("div", "card-head");
  const cost = el("div", "cost");
  cost.append(el("span", "", String(def.cost)));
  head.append(cost, el("div", "card-name", def.name), el("div", "card-suit", suit.glyph));
  card.append(head);

  const art = el("div", "card-art");
  art.append(el("span", "motif", MOTIFS[def.art] || suit.glyph));
  card.append(art);

  const keywords = creature ? creature.keywords : (def.keywords || []);
  if (keywords.length) {
    card.append(el("div", "kw-row", keywords.map((k) => k.toUpperCase()).join(" · ")));
  }
  if (creature?.shieldUp) card.append(el("div", "shield-badge", "🛡"));

  card.append(el("div", "card-type", `${suit.name} ${def.kind}`));
  card.append(rulesText(def));
  if (def.flavour) card.append(el("div", "card-flavour", `“${def.flavour}”`));

  if (def.kind === "creature") {
    card.classList.add("has-stats");
    const stats = el("div", "card-stats");
    const atk = creature ? creature.atk : def.atk;
    const hp = creature ? creature.hp : def.hp;
    stats.append(el("div", "stat stat-atk", String(atk)));
    const hpEl = el("div", `stat stat-hp${creature && creature.hp < creature.maxHp ? " hurt" : ""}`, String(hp));
    stats.append(hpEl);
    card.append(stats);
  }
  if (creature?.frozen) card.classList.add("frozen");
  return card;
}

function heroElement(state, who, ui) {
  const side = state.sides[who];
  const root = $(who === "player" ? "player-hero" : "rival-hero");
  root.replaceChildren();
  root.classList.toggle("active-turn", state.active === who && state.phase === "playing");

  const portrait = el("div", `portrait portrait-${who}`, who === "player" ? "◆" : "♛");
  const info = el("div", "hero-info");
  info.append(el("div", "hero-name", who === "player" ? "You" : "Seraphelle"));
  info.append(el("div", "hero-title", side.title));
  const bar = el("div", "hp-bar");
  const fill = el("div", `hp-fill${side.hp <= 8 ? " low" : ""}`);
  fill.style.width = `${Math.max(0, (side.hp / side.maxHp) * 100)}%`;
  bar.append(fill);
  info.append(bar);

  const aether = el("div", "aether");
  aether.append(el("span", "aether-label", "Aether"));
  for (let i = 0; i < 7; i++) {
    const pip = el("span", `pip${i < side.aether ? " full" : ""}`);
    if (i >= side.aetherMax) pip.style.opacity = "0.25";
    aether.append(pip);
  }
  info.append(aether);

  const nums = el("div", "hero-nums");
  const hp = el("div", "hp-num");
  hp.append(document.createTextNode(String(Math.max(0, side.hp))));
  hp.append(el("small", "", ` / ${side.maxHp} ♥`));
  nums.append(hp);

  root.append(portrait, info, nums);
  root.classList.toggle("targetable", isHeroTargetable(state, who, ui));
  return root;
}

function isHeroTargetable(state, who, ui) {
  if (state.phase !== "playing" || state.active !== "player") return false;
  if (ui.selectedAttacker !== null) {
    const attacker = state.sides.player.board.find((c) => c.uid === ui.selectedAttacker);
    if (attacker) return legalAttackTargets(state, attacker).some((t) => t.type === "hero" && t.who === who);
  }
  if (ui.selectedHand !== null) {
    const def = CARD_BY_ID[state.sides.player.hand[ui.selectedHand]];
    if (def && spellNeedsTarget(def)) {
      return legalTargets(state, "player", def).some((t) => t.type === "hero" && t.who === who);
    }
  }
  return false;
}

function creatureTargetClass(state, creature, ui) {
  if (state.phase !== "playing" || state.active !== "player") return "";
  if (ui.selectedAttacker !== null) {
    const attacker = state.sides.player.board.find((c) => c.uid === ui.selectedAttacker);
    if (attacker && legalAttackTargets(state, attacker).some((t) => t.type === "creature" && t.uid === creature.uid)) {
      return "targetable";
    }
  }
  if (ui.selectedHand !== null) {
    const def = CARD_BY_ID[state.sides.player.hand[ui.selectedHand]];
    if (def && spellNeedsTarget(def) &&
        legalTargets(state, "player", def).some((t) => t.type === "creature" && t.uid === creature.uid)) {
      return creature.owner === "player" ? "friendly-target" : "targetable";
    }
  }
  return "";
}

function renderHand(state, who, ui) {
  const root = $(who === "player" ? "player-hand" : "rival-hand");
  root.replaceChildren();
  const side = state.sides[who];
  side.hand.forEach((cardId, index) => {
    const card = cardElement(cardId);
    card.dataset.handIndex = String(index);
    card.dataset.owner = who;
    if (who === "player" && state.phase === "playing") {
      const def = CARD_BY_ID[cardId];
      if (state.active === "player" && canPlay(state, "player", index)) card.classList.add("playable");
      else if (def.cost > side.aether || state.active !== "player") card.classList.add("unaffordable");
      if (ui.selectedHand === index) card.classList.add("selected");
    }
    root.append(card);
  });
  $(who === "player" ? "player-deck-count" : "rival-deck-count").textContent =
    `· deck ${side.deck.length} · hand ${side.hand.length}`;
}

function renderBoard(state, who, ui) {
  const root = $(who === "player" ? "player-board" : "rival-board");
  root.replaceChildren();
  const side = state.sides[who];
  if (side.board.length === 0) {
    root.append(el("p", "board-empty",
      who === "player" ? "Your court awaits its first creature." : "Her court stands empty — for now."));
    return;
  }
  for (const creature of side.board) {
    const card = cardElement(creature.cardId, creature);
    card.dataset.owner = who;
    const targetClass = creatureTargetClass(state, creature, ui);
    if (targetClass) card.classList.add(targetClass);
    if (who === "player" && state.active === "player" && state.phase === "playing") {
      if (ui.selectedAttacker === creature.uid) card.classList.add("attacker");
      else if (canAttack(state, creature)) card.classList.add("ready");
      else card.classList.add("exhausted");
    }
    if (ui.justPlayedUid === creature.uid) card.classList.add("just-played");
    root.append(card);
  }
}

export function renderBattle(state, ui) {
  heroElement(state, "rival", ui);
  heroElement(state, "player", ui);
  renderHand(state, "rival", ui);
  renderHand(state, "player", ui);
  renderBoard(state, "rival", ui);
  renderBoard(state, "player", ui);

  $("round-badge").textContent = `Round ${roundOf(state)}`;
  const log = $("log");
  log.replaceChildren();
  for (const line of state.log.slice(-9)) {
    log.append(el("p", line.startsWith("—") ? "turn-line" : "", line));
  }
  const endBtn = $("btn-end");
  endBtn.disabled = !(state.phase === "playing" && state.active === "player" && !ui.busy);
}

// The prompt line: always tells the player exactly what a click will do.
export function promptFor(state, ui) {
  if (state.phase === "won") return "The Regent bows. <b>Victory.</b>";
  if (state.phase === "lost") return "The court dims. <b>Defeat.</b>";
  if (ui.busy || state.active === "rival") return "Seraphelle is moving… watch her open hand.";
  if (ui.selectedAttacker !== null) {
    const attacker = state.sides.player.board.find((c) => c.uid === ui.selectedAttacker);
    const name = attacker ? CARD_BY_ID[attacker.cardId].name : "Creature";
    const guards = state.sides.rival.board.some((c) => c.keywords.includes("guard"));
    return guards
      ? `<b>${name}</b> must strike a <b>Guard</b> first. Click one — or Esc to cancel.`
      : `<b>${name}</b> is ready. Click Seraphelle or one of her creatures.`;
  }
  if (ui.selectedHand !== null) {
    const def = CARD_BY_ID[state.sides.player.hand[ui.selectedHand]];
    if (def) return `Casting <b>${def.name}</b> — click a highlighted target. Esc cancels.`;
  }
  const playable = state.sides.player.hand.some((_, i) => canPlay(state, "player", i));
  const ready = state.sides.player.board.some((c) => canAttack(state, c));
  if (playable && ready) return "Your move: play a glowing card, or click a gold-ringed creature to attack.";
  if (playable) return "Your move: click a glowing card to play it. Her hand is open — plan around it.";
  if (ready) return "No plays left. Click a gold-ringed creature to attack, then end your turn.";
  return "Nothing left to do — end your turn and watch her hand.";
}

export function setPrompt(html) {
  // Only ever called with strings built in promptFor/main from card names in
  // our own pool — no user input reaches this line.
  $("prompt").innerHTML = html;
}

// Floating combat numbers anchored to a board card or hero plaque.
export function floater(anchorEl, text, kind = "") {
  if (!anchorEl) return;
  const stage = $("stage").getBoundingClientRect();
  const rect = anchorEl.getBoundingClientRect();
  const scale = stage.width / 1600;
  const node = el("div", `floater ${kind}`, text);
  node.style.left = `${(rect.left + rect.width / 2 - stage.left) / scale}px`;
  node.style.top = `${(rect.top + rect.height / 3 - stage.top) / scale}px`;
  $("floaters").append(node);
  setTimeout(() => node.remove(), 1200);
}

export function shake(anchorEl) {
  if (!anchorEl) return;
  anchorEl.classList.remove("shaking");
  void anchorEl.offsetWidth; // restart the animation
  anchorEl.classList.add("shaking");
}

export function findCardEl(uid) {
  return document.querySelector(`.card[data-uid="${uid}"]`);
}
export function heroEl(who) {
  return $(who === "player" ? "player-hero" : "rival-hero");
}

// Decorative fan of real card faces for the title / end screens.
export function renderFan(rootId, cardIds) {
  const root = $(rootId);
  root.replaceChildren();
  const mid = (cardIds.length - 1) / 2;
  cardIds.forEach((cardId, i) => {
    const card = cardElement(cardId);
    const tilt = (i - mid) * 7;
    const lift = Math.abs(i - mid) * 10;
    card.style.transform = `rotate(${tilt}deg) translateY(${lift}px)`;
    card.style.zIndex = String(10 - Math.abs(i - mid));
    root.append(card);
  });
}
