// Verdigris Court — interaction layer.
//
// Screens: title → (how to play) → battle → victory/defeat. The human and
// the Regent act through the same engine functions; her turn is replayed one
// action at a time with pauses so every play can be read off the open table.
//
// Screenshot / demo states (real renders of real states, used for the
// entry's screenshots):  ?shot=title|battle|victory|defeat&seed=7

import { CARD_BY_ID } from "./cards.js";
import {
  applyRivalAction, attack, canAttack, canPlay, endTurn, legalAttackTargets,
  legalTargets, newMatch, playCard, rivalNextAction, showcaseState, spellNeedsTarget,
} from "./engine.js";
import { findCardEl, floater, heroEl, promptFor, renderBattle, renderFan, setPrompt, shake } from "./render.js";
import { isMuted, playCue, setMuted } from "./audio.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed")) || Math.floor(Math.random() * 1_000_000) + 1;

let state = null;
const ui = { selectedHand: null, selectedAttacker: null, busy: false, justPlayedUid: null };
let matchNumber = 0;

// ---- stage scaling: one 1600×900 composition at any window size ----------
function fitStage() {
  const scale = Math.min(innerWidth / 1600, innerHeight / 900);
  $("stage").style.transform = `translate(-50%, -50%) scale(${scale})`;
}
addEventListener("resize", fitStage);

// ---- drifting gold motes behind the court ---------------------------------
function startMotes() {
  const canvas = $("motes");
  const ctx = canvas.getContext("2d");
  let motes = [];
  const resize = () => {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    motes = Array.from({ length: 90 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 0.8 + Math.random() * 2.2,
      vy: -(0.08 + Math.random() * 0.3),
      vx: (Math.random() - 0.5) * 0.16,
      phase: Math.random() * Math.PI * 2,
    }));
  };
  resize();
  addEventListener("resize", resize);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  (function frame(t) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const m of motes) {
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t / 1400 + m.phase));
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(242, 193, 78, ${0.34 * twinkle})`;
      ctx.fill();
      if (!reduced) {
        m.y += m.vy; m.x += m.vx + Math.sin(t / 900 + m.phase) * 0.08;
        if (m.y < -6) { m.y = canvas.height + 6; m.x = Math.random() * canvas.width; }
      }
    }
    requestAnimationFrame(frame);
  })(0);
}

// ---- screens ----------------------------------------------------------------
function show(screenId) {
  for (const id of ["screen-title", "screen-how", "screen-battle", "screen-end"]) {
    $(id).classList.toggle("hidden", id !== screenId);
  }
}

function paint() {
  if (!state) return;
  renderBattle(state, ui);
  setPrompt(promptFor(state, ui));
}

// Turn engine events into sound, shakes and floating numbers. Events are
// drained after each action; anchors are looked up after the repaint, so a
// creature that just died simply has no anchor and the cue still plays.
function presentEvents() {
  const events = state.lastEvents.splice(0);
  for (const ev of events) {
    switch (ev.kind) {
      case "draw": if (ev.who === "player") playCue("draw"); break;
      case "summon": playCue("summon"); ui.justPlayedUid = ev.uid; break;
      case "spell": playCue("spell"); break;
      case "attack": playCue("attack"); shake(findCardEl(ev.uid)); break;
      case "hurt": {
        const anchor = findCardEl(ev.uid);
        shake(anchor); floater(anchor, `−${ev.amount}`);
        break;
      }
      case "heroHurt": {
        const anchor = heroEl(ev.who);
        shake(anchor); floater(anchor, `−${ev.amount}`);
        playCue("heroHurt");
        break;
      }
      case "heroHeal": floater(heroEl(ev.who), `+${ev.amount}`, "heal"); playCue("heal"); break;
      case "healAll": floater(heroEl(ev.who), "✚", "heal"); playCue("heal"); break;
      case "buff": floater(findCardEl(ev.uid), "▲", "buff"); break;
      case "shieldBreak": floater(findCardEl(ev.uid), "🛡✕", "buff"); playCue("shieldBreak"); break;
      case "freeze": floater(findCardEl(ev.uid), "❄", "buff"); playCue("freeze"); break;
      case "death": playCue("death"); break;
      case "destroy": playCue("death"); break;
      case "turn": if (ev.who === "player") playCue("turn"); break;
      case "end": playCue(ev.phase === "won" ? "victory" : "defeat"); break;
    }
  }
}

function afterAction() {
  paint();
  presentEvents();
  paint(); // justPlayedUid / disabled states settle after events
  if (state.phase !== "playing") {
    ui.busy = true;
    setTimeout(showEnd, 1500);
  }
}

function startMatch(matchSeed) {
  matchNumber += 1;
  state = newMatch(matchSeed);
  ui.selectedHand = null;
  ui.selectedAttacker = null;
  ui.busy = false;
  ui.justPlayedUid = null;
  show("screen-battle");
  paint();
  presentEvents();
}

function showEnd() {
  const won = state.phase === "won";
  const screen = $("screen-end");
  screen.classList.toggle("defeat", !won);
  $("end-kicker").textContent = won ? "The court has decided" : "The court has decided";
  $("end-title").textContent = won ? "VICTORY" : "DEFEAT";
  $("end-sub").innerHTML = won
    ? "Seraphelle bows across the open table. <strong>The Verdigris Court is yours</strong> — every card you played, she saw coming."
    : "Seraphelle gathers the cards with a small, satisfied nod. <strong>She read your hand better.</strong> Seat yourself again.";
  renderFan("end-fan", won
    ? ["verdigris-regent", "sun-captain", "pyre-herald", "grove-titan", "leviathan-calf"]
    : ["briar-squire", "tide-acolyte", "cinder-imp", "gilt-page", "seedling-call"]);
  const p = state.sides.player;
  const r = state.sides.rival;
  $("end-stats").innerHTML = "";
  const stats = [
    ["Rounds", String(Math.floor(state.turn / 2) + 1)],
    ["Your health", String(Math.max(0, p.hp))],
    ["Her health", String(Math.max(0, r.hp))],
    ["Cards played", String(p.cardsPlayed)],
    ["Damage dealt", String(p.damageDealt)],
  ];
  for (const [label, value] of stats) {
    const div = document.createElement("div");
    const dt = document.createElement("dt"); dt.textContent = label;
    const dd = document.createElement("dd"); dd.textContent = value;
    div.append(dt, dd);
    $("end-stats").append(div);
  }
  show("screen-end");
  ui.busy = false;
}

// ---- the Regent's turn, one readable step at a time ------------------------
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runRivalTurn() {
  ui.busy = true;
  ui.selectedHand = null;
  ui.selectedAttacker = null;
  paint();
  await wait(650);
  let guard = 0;
  while (state.phase === "playing" && state.active === "rival" && guard++ < 40) {
    const action = rivalNextAction(state);
    applyRivalAction(state, action);
    afterAction();
    if (action.type === "end") break;
    await wait(action.type === "attack" ? 780 : 640);
  }
  ui.busy = false;
  if (state.phase === "playing") paint();
}

function playerEndTurn() {
  if (!state || state.phase !== "playing" || state.active !== "player" || ui.busy) return;
  ui.selectedHand = null;
  ui.selectedAttacker = null;
  endTurn(state);
  afterAction();
  if (state.phase === "playing") runRivalTurn();
}

// ---- pointer play -------------------------------------------------------------
function clearSelection() {
  ui.selectedHand = null;
  ui.selectedAttacker = null;
}

function onHandCard(index) {
  if (ui.busy || state.active !== "player" || state.phase !== "playing") return;
  const def = CARD_BY_ID[state.sides.player.hand[index]];
  if (!def) return;
  if (!canPlay(state, "player", index)) {
    playCue("invalid");
    const side = state.sides.player;
    setPrompt(def.cost > side.aether
      ? `<b>${def.name}</b> costs ${def.cost} aether — you have ${side.aether}.`
      : def.kind === "creature" && side.board.length >= 5
        ? "Your court is full (5 creatures). Trade something off first."
        : `<b>${def.name}</b> has no legal target right now.`);
    return;
  }
  if (spellNeedsTarget(def)) {
    ui.selectedAttacker = null;
    ui.selectedHand = ui.selectedHand === index ? null : index;
    playCue("select");
    paint();
    return;
  }
  clearSelection();
  playCard(state, "player", index);
  afterAction();
}

function onBoardCard(uid, owner) {
  if (ui.busy || state.active !== "player" || state.phase !== "playing") return;

  // Resolving a targeted spell?
  if (ui.selectedHand !== null) {
    const def = CARD_BY_ID[state.sides.player.hand[ui.selectedHand]];
    const target = { type: "creature", uid };
    if (def && legalTargets(state, "player", def).some((t) => t.type === "creature" && t.uid === uid)) {
      const index = ui.selectedHand;
      clearSelection();
      playCard(state, "player", index, target);
      afterAction();
    } else {
      playCue("invalid");
    }
    return;
  }

  // Resolving an attack?
  if (ui.selectedAttacker !== null && owner === "rival") {
    const attacker = state.sides.player.board.find((c) => c.uid === ui.selectedAttacker);
    const target = { type: "creature", uid };
    if (attacker && legalAttackTargets(state, attacker).some((t) => t.type === "creature" && t.uid === uid)) {
      const attackerUid = ui.selectedAttacker;
      clearSelection();
      attack(state, attackerUid, target);
      afterAction();
    } else {
      playCue("invalid");
      setPrompt("A <b>Guard</b> creature stands in the way — it must be attacked first.");
    }
    return;
  }

  // Selecting one of your creatures to attack with?
  if (owner === "player") {
    const creature = state.sides.player.board.find((c) => c.uid === uid);
    if (creature && canAttack(state, creature)) {
      ui.selectedAttacker = ui.selectedAttacker === uid ? null : uid;
      playCue("select");
      paint();
    } else if (creature) {
      playCue("invalid");
      setPrompt(creature.frozen
        ? `<b>${CARD_BY_ID[creature.cardId].name}</b> is frozen and misses this attack.`
        : creature.summonedTurn === state.turn
          ? `<b>${CARD_BY_ID[creature.cardId].name}</b> just arrived — only Swift creatures attack at once.`
          : `<b>${CARD_BY_ID[creature.cardId].name}</b> has already attacked this turn.`);
    }
  }
}

function onHero(who) {
  if (ui.busy || !state || state.active !== "player" || state.phase !== "playing") return;
  if (ui.selectedHand !== null) {
    const def = CARD_BY_ID[state.sides.player.hand[ui.selectedHand]];
    const target = { type: "hero", who };
    if (def && legalTargets(state, "player", def).some((t) => t.type === "hero" && t.who === who)) {
      const index = ui.selectedHand;
      clearSelection();
      playCard(state, "player", index, target);
      afterAction();
      return;
    }
  }
  if (ui.selectedAttacker !== null && who === "rival") {
    const attacker = state.sides.player.board.find((c) => c.uid === ui.selectedAttacker);
    if (attacker && legalAttackTargets(state, attacker).some((t) => t.type === "hero")) {
      const attackerUid = ui.selectedAttacker;
      clearSelection();
      attack(state, attackerUid, { type: "hero", who: "rival" });
      afterAction();
      return;
    }
    playCue("invalid");
    setPrompt("A <b>Guard</b> creature protects Seraphelle — deal with it first.");
  }
}

$("screen-battle").addEventListener("click", (event) => {
  const card = event.target.closest(".card");
  const hero = event.target.closest(".hero");
  if (card && card.dataset.handIndex !== undefined && card.dataset.owner === "player") {
    onHandCard(Number(card.dataset.handIndex));
  } else if (card && card.dataset.uid) {
    onBoardCard(Number(card.dataset.uid), card.dataset.owner);
  } else if (hero) {
    onHero(hero.dataset.hero);
  }
});

// ---- buttons & keys -----------------------------------------------------------
$("btn-start").addEventListener("click", () => { playCue("summon"); startMatch(seed + matchNumber * 7919); });
$("btn-how").addEventListener("click", () => show("screen-how"));
$("btn-how-back").addEventListener("click", () => show(state && state.phase === "playing" ? "screen-battle" : "screen-title"));
$("btn-end").addEventListener("click", playerEndTurn);
$("btn-again").addEventListener("click", () => { playCue("summon"); startMatch(seed + matchNumber * 104729); });
$("btn-title").addEventListener("click", () => show("screen-title"));
$("btn-concede").addEventListener("click", () => {
  if (!state || state.phase !== "playing" || ui.busy) return;
  state.sides.player.hp = 0;
  state.phase = "lost";
  state.log.push("You rise from the table and concede the court.");
  playCue("defeat");
  paint();
  setTimeout(showEnd, 900);
});
function toggleMute() {
  setMuted(!isMuted());
  $("btn-mute").textContent = isMuted() ? "Sound off" : "Sound on";
}
$("btn-mute").addEventListener("click", toggleMute);

addEventListener("keydown", (event) => {
  const titleVisible = !$("screen-title").classList.contains("hidden");
  const endVisible = !$("screen-end").classList.contains("hidden");
  const howVisible = !$("screen-how").classList.contains("hidden");
  if (event.key === "Enter" && (titleVisible || endVisible)) {
    playCue("summon");
    startMatch(seed + matchNumber * 7919);
    return;
  }
  if (event.key.toLowerCase() === "h") {
    if (howVisible) show(state && state.phase === "playing" ? "screen-battle" : "screen-title");
    else show("screen-how");
    return;
  }
  if (event.key.toLowerCase() === "m") { toggleMute(); return; }
  if (!state || $("screen-battle").classList.contains("hidden")) return;
  if (event.key === "Escape") { clearSelection(); paint(); }
  else if (event.key === " ") { event.preventDefault(); playerEndTurn(); }
  else if (/^[1-8]$/.test(event.key)) onHandCard(Number(event.key) - 1);
});

// ---- boot, including deterministic screenshot states --------------------------
fitStage();
startMotes();
renderFan("title-fan", ["pyre-herald", "mirror-knight", "verdigris-regent", "mossback", "mist-duelist"]);

const shot = params.get("shot");
if (shot === "battle") {
  state = showcaseState(seed);
  show("screen-battle");
  paint();
} else if (shot === "victory" || shot === "defeat") {
  state = showcaseState(seed);
  state.turn = 14;
  state.phase = shot === "victory" ? "won" : "lost";
  if (shot === "victory") { state.sides.rival.hp = 0; state.sides.player.hp = 11; }
  else { state.sides.player.hp = 0; state.sides.rival.hp = 9; }
  state.sides.player.cardsPlayed = 14;
  state.sides.player.damageDealt = shot === "victory" ? 31 : 22;
  showEnd();
} else if (shot === "how") {
  show("screen-how");
} else {
  show("screen-title");
}
