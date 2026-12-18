/**
 * rules.js - Core game rules: state creation, turn flow, playing cards, combat, win/loss.
 * Pure-ish logic operating on the game state object. UI triggers are handled by main.js.
 */

import { buildDeck, SUIT_INFO, getDef } from './cards.js';
import { shuffle } from './random.js';

export const MAX_FLAMES = 20;
export const HAND_LIMIT = 5;
export const MAX_EMBER = 10;
export const LANE_COUNT = 3;

export function createGame(rng) {
  return {
    rng,
    turn: 1,
    active: 'player', // 'player' | 'enemy'
    phase: 'title',   // title | player | enemy | resolving | gameover
    winner: null,     // 'player' | 'enemy' | null
    player: createSide('player', rng),
    enemy: createSide('enemy', rng),
    lanes: [createLane(0), createLane(1), createLane(2)],
    selectedHandIndex: null,
    selectedLane: null,
    log: [],
    lastAction: null,
    cindersThisTurn: 0, // temporary ember from burned cards for the player turn
    enemyTelegraphIndex: null,
    shotMode: null,
  };
}

function createSide(owner, rng) {
  const deck = shuffle(rng, buildDeck(owner));
  // stable unique ids
  deck.forEach((c, i) => { c.uid = `${owner}-${i}-${c.defId}`; c.owner = owner; c.justPlayed = false; });
  return {
    owner,
    flames: MAX_FLAMES,
    maxFlames: MAX_FLAMES,
    ember: 0,
    maxEmber: 0,
    deck,
    hand: [],
    discard: [],
    cinders: 0,
  };
}

function createLane(index) {
  return { index, playerUnit: null, enemyUnit: null };
}

export function startMatch(state) {
  state.turn = 1;
  state.active = 'player';
  state.phase = 'player';
  state.winner = null;
  state.selectedHandIndex = null;
  state.selectedLane = null;
  state.log = [];
  state.cindersThisTurn = 0;
  state.enemyTelegraphIndex = null;

  // Opening draw: 5 cards each. No cinder burn during setup.
  for (let i = 0; i < HAND_LIMIT; i++) {
    drawCard(state, state.player, { allowCinder: false, silent: true });
    drawCard(state, state.enemy, { allowCinder: false, silent: true });
  }
  beginTurn(state, state.player, { isFirstTurn: true, skipDraw: true });
  addLog(state, 'The duel begins. Your Ember Court takes the first move.');
}

export function drawCard(state, side, opts = {}) {
  const allowCinder = opts.allowCinder !== false;
  const silent = !!opts.silent;
  if (side.deck.length === 0) {
    side.flames = Math.max(0, side.flames - 1);
    if (!silent) addLog(state, `${sideName(side)} draws from an empty deck and loses 1 Flame.`);
    return { burned: false, fatigue: true, card: null };
  }
  const card = side.deck.shift();
  card.owner = side.owner;
  if (side.hand.length >= HAND_LIMIT) {
    if (allowCinder) {
      side.discard.push(card);
      side.cinders += 1;
      if (side.owner === 'player' && state.active === 'player') state.cindersThisTurn += 1;
      if (!silent) addLog(state, `${sideName(side)}'s hand is full. ${card.name} burns to a Cinder (+1 Ember this turn).`);
      return { burned: true, fatigue: false, card };
    }
    side.discard.push(card);
    return { burned: true, fatigue: false, card };
  }
  side.hand.push(card);
  return { burned: false, fatigue: false, card };
}

function sideName(side) {
  return side.owner === 'player' ? 'Your court' : 'The Ashen Court';
}
function sideLabel(owner) {
  return owner === 'player' ? 'Your court' : 'The Ashen Court';
}

export function beginTurn(state, side, opts = {}) {
  if (opts.isFirstTurn) side.maxEmber = 1;
  else side.maxEmber = Math.min(MAX_EMBER, side.maxEmber + 1);
  side.ember = side.maxEmber;
  side.cinders = 0;
  if (side.owner === 'player') state.cindersThisTurn = 0;

  // Crown synergy: +1/+1 at turn start for units in a side that has 2+ crown units.
  applyCrownStartOfTurn(state, side.owner);

  if (!opts.skipDraw) {
    if (side.hand.length < HAND_LIMIT) {
      drawCard(state, side, { allowCinder: false });
    } else {
      drawCard(state, side, { allowCinder: true });
    }
  }

  state.selectedHandIndex = null;
  state.selectedLane = null;
}

export function getBoardSuitCounts(state, owner) {
  const counts = { torch: 0, ward: 0, flask: 0, crown: 0 };
  for (const lane of state.lanes) {
    const u = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (u) counts[u.suit] += 1;
  }
  return counts;
}

export function suitSynergyActive(state, owner, suit) {
  return getBoardSuitCounts(state, owner)[suit] >= 2;
}

function getSideUnits(state, owner) {
  const units = [];
  for (const lane of state.lanes) {
    const u = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (u) units.push(u);
  }
  return units;
}

export function effectiveAtk(state, lane, owner) {
  const unit = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
  if (!unit) return 0;
  let atk = unit.atk;
  if (unit.suit === 'torch' && suitSynergyActive(state, owner, 'torch')) atk += 1;
  return atk;
}

export function totalEmberAvailable(state, side) {
  const cinders = side.owner === 'player' ? state.cindersThisTurn : side.cinders;
  return side.ember + cinders;
}

export function applyWardSynergyOnEntry(state, owner) {
  syncWardBuffs(state, owner);
}

function syncWardBuffs(state, owner) {
  const active = suitSynergyActive(state, owner, 'ward');
  for (const lane of state.lanes) {
    const u = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (!u) continue;
    if (u.suit === 'ward') {
      if (active && !u.wardBuffed) {
        u.vig += 1;
        u.maxVig += 1;
        u.wardBuffed = true;
      } else if (!active && u.wardBuffed) {
        // remove the buff but don't kill from buff removal alone
        u.maxVig = Math.max(1, u.maxVig - 1);
        u.vig = Math.min(u.vig, u.maxVig);
        u.wardBuffed = false;
      }
    }
  }
}

function applyCrownStartOfTurn(state, owner) {
  if (!suitSynergyActive(state, owner, 'crown')) return;
  const crowned = [];
  for (const lane of state.lanes) {
    const u = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (u && u.suit === 'crown') {
      u.atk += 1;
      u.vig += 1;
      u.maxVig += 1;
      u.crownGrew = true;
      crowned.push(u.name);
    }
  }
  if (crowned.length > 0) {
    addLog(state, `${owner === 'player' ? 'Your' : "The Ashen Court's"} Crown synergy empowers ${crowned.join(' and ')} (+1/+1).`);
  }
}

export function canPlayCard(state, side, card, laneIndex) {
  if (!card) return { ok: false, reason: 'No card selected.' };
  const totalEmber = totalEmberAvailable(state, side);
  if (card.cost > totalEmber) return { ok: false, reason: `Not enough Ember (need ${card.cost}).` };
  if (laneIndex == null || laneIndex < 0 || laneIndex > 2) return { ok: false, reason: 'Choose a lane.' };
  const lane = state.lanes[laneIndex];
  if (card.kind === 'unit') {
    const slot = side.owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (slot) return { ok: false, reason: 'That lane is already occupied on your side.' };
  }
  if (card.kind === 'spell') {
    if (card.spell === 'mend' || card.spell === 'decree') {
      const target = side.owner === 'player' ? lane.playerUnit : lane.enemyUnit;
      if (!target) return { ok: false, reason: 'That spell needs a friendly unit in the lane.' };
    }
    // flare/siphon/draught can be cast on any lane
  }
  return { ok: true, reason: '' };
}

export function playCard(state, side, handIndex, laneIndex) {
  const card = side.hand[handIndex];
  const check = canPlayCard(state, side, card, laneIndex);
  if (!check.ok) return { ok: false, reason: check.reason, events: [] };

  payCost(state, side, card.cost);
  side.hand.splice(handIndex, 1);

  const lane = state.lanes[laneIndex];
  const events = [];

  if (card.kind === 'unit') {
    card.justPlayed = true;
    card.owner = side.owner;
    if (side.owner === 'player') lane.playerUnit = card;
    else lane.enemyUnit = card;
    addLog(state, `${sideName(side)} plays ${card.name} in Lane ${laneIndex + 1}.`);
    events.push({ type: 'play-unit', owner: side.owner, lane: laneIndex, card });

    // Sync ward buffs for both sides (placing/removing can affect)
    syncWardBuffs(state, side.owner);

    // Flask synergy: heal 1 flame on play when 2+ flasks on board for this side.
    const flaskCount = getBoardSuitCounts(state, side.owner).flask;
    if (card.suit === 'flask' && flaskCount >= 2) {
      const before = side.flames;
      side.flames = Math.min(side.maxFlames, side.flames + 1);
      const healed = side.flames - before;
      if (healed > 0) {
        events.push({ type: 'heal', owner: side.owner, amount: healed, lane: laneIndex });
        addLog(state, `Flask synergy restores ${healed} Flame to ${sideName(side).toLowerCase()}.`);
      }
    }
  } else if (card.kind === 'spell') {
    events.push({ type: 'play-spell', owner: side.owner, lane: laneIndex, card });
    addLog(state, `${sideName(side)} casts ${card.name}.`);
    applySpell(state, side, card, lane, events);
    side.discard.push(card);
  }

  syncWardBuffs(state, 'player');
  syncWardBuffs(state, 'enemy');
  return { ok: true, reason: '', events };
}

function payCost(state, side, cost) {
  let remaining = cost;
  if (side.owner === 'player') {
    const useCinders = Math.min(state.cindersThisTurn, remaining);
    state.cindersThisTurn -= useCinders;
    side.cinders = Math.max(0, side.cinders - useCinders);
    remaining -= useCinders;
  } else {
    const useCinders = Math.min(side.cinders, remaining);
    side.cinders -= useCinders;
    remaining -= useCinders;
  }
  side.ember = Math.max(0, side.ember - remaining);
}

function applySpell(state, side, card, lane, events) {
  const owner = side.owner;
  const foe = owner === 'player' ? state.enemy : state.player;
  if (card.spell === 'flare') {
    const target = owner === 'player' ? lane.enemyUnit : lane.playerUnit;
    if (target) {
      target.vig -= 2;
      events.push({ type: 'spell-damage', lane: lane.index, targetOwner: foe.owner, amount: 2, cardName: card.name });
      addLog(state, `Flare Surge hits ${target.name} for 2.`);
      if (target.vig <= 0) killUnit(state, lane, foe.owner, events);
    } else {
      foe.flames = Math.max(0, foe.flames - 2);
      events.push({ type: 'face-damage', targetOwner: foe.owner, amount: 2, lane: lane.index });
      addLog(state, `Flare Surge strikes ${foe.owner === 'player' ? 'your court' : 'the Ashen Court'} for 2 Flames!`);
    }
  } else if (card.spell === 'mend') {
    const target = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (target) {
      const before = target.vig;
      target.vig = Math.min(target.maxVig, target.vig + 3);
      const healed = target.vig - before;
      events.push({ type: 'unit-heal', lane: lane.index, owner, amount: healed });
      addLog(state, `Mending Ash restores ${healed} vigour to ${target.name}.`);
    }
  } else if (card.spell === 'draught') {
    const before = side.flames;
    side.flames = Math.min(side.maxFlames, side.flames + 3);
    const healed = side.flames - before;
    events.push({ type: 'heal', owner, amount: healed, lane: lane.index });
    addLog(state, `Healing Draught restores ${healed} Flames to ${sideName(side).toLowerCase()}.`);
  } else if (card.spell === 'decree') {
    const target = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
    if (target) {
      target.atk += 2;
      target.vig += 2;
      target.maxVig += 2;
      events.push({ type: 'buff', lane: lane.index, owner, amount: 2 });
      addLog(state, `Royal Decree grants ${target.name} +2/+2.`);
    }
  } else if (card.spell === 'siphon') {
    // Deal 1 damage to all enemy units.
    for (const l of state.lanes) {
      const target = owner === 'player' ? l.enemyUnit : l.playerUnit;
      if (target) {
        target.vig -= 1;
        events.push({ type: 'spell-damage', lane: l.index, targetOwner: foe.owner, amount: 1, cardName: card.name });
        addLog(state, `Smoke Siphon hits ${target.name} for 1.`);
      }
    }
    // clean up deaths
    for (const l of state.lanes) {
      const target = owner === 'player' ? l.enemyUnit : l.playerUnit;
      if (target && target.vig <= 0) killUnit(state, l, foe.owner, events);
    }
  }
}

function killUnit(state, lane, owner, events) {
  const unit = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
  if (!unit) return;
  if (owner === 'player') {
    lane.playerUnit = null;
    state.player.discard.push(unit);
  } else {
    lane.enemyUnit = null;
    state.enemy.discard.push(unit);
  }
  events.push({ type: 'death', owner, lane: lane.index, card });
  addLog(state, `${unit.name} crumbles to ash.`);
  syncWardBuffs(state, owner);
}

export function resolveCombat(state) {
  const events = [];
  addLog(state, 'Combat erupts across the lanes.');

  // Snapshot attacks for simultaneity.
  const snapshots = state.lanes.map(lane => ({
    laneIndex: lane.index,
    pAtk: lane.playerUnit ? effectiveAtk(state, lane, 'player') : 0,
    eAtk: lane.enemyUnit ? effectiveAtk(state, lane, 'enemy') : 0,
    pName: lane.playerUnit ? lane.playerUnit.name : null,
    eName: lane.enemyUnit ? lane.enemyUnit.name : null,
    pUnit: lane.playerUnit,
    eUnit: lane.enemyUnit,
  }));

  for (const snap of snapshots) {
    const lane = state.lanes[snap.laneIndex];
    const p = lane.playerUnit;
    const e = lane.enemyUnit;

    if (p && snap.pAtk > 0) {
      if (e) {
        e.vig -= snap.pAtk;
        events.push({ type: 'attack', from: 'player', lane: lane.index, to: 'unit', amount: snap.pAtk, attacker: snap.pName, defender: snap.eName });
        addLog(state, `${snap.pName} hits ${snap.eName} for ${snap.pAtk}.`);
      } else {
        state.enemy.flames = Math.max(0, state.enemy.flames - snap.pAtk);
        events.push({ type: 'attack', from: 'player', lane: lane.index, to: 'face', amount: snap.pAtk, attacker: snap.pName });
        addLog(state, `${snap.pName} strikes the Ashen Court for ${snap.pAtk} Flames!`);
      }
    }

    if (e && snap.eAtk > 0) {
      if (p) {
        p.vig -= snap.eAtk;
        events.push({ type: 'attack', from: 'enemy', lane: lane.index, to: 'unit', amount: snap.eAtk, attacker: snap.eName, defender: snap.pName });
        addLog(state, `${snap.eName} hits ${snap.pName} for ${snap.eAtk}.`);
      } else {
        state.player.flames = Math.max(0, state.player.flames - snap.eAtk);
        events.push({ type: 'attack', from: 'enemy', lane: lane.index, to: 'face', amount: snap.eAtk, attacker: snap.eName });
        addLog(state, `${snap.eName} strikes your court for ${snap.eAtk} Flames!`);
      }
    }
  }

  // Deaths after simultaneous damage.
  for (const lane of state.lanes) {
    if (lane.playerUnit && lane.playerUnit.vig <= 0) killUnit(state, lane, 'player', events);
    if (lane.enemyUnit && lane.enemyUnit.vig <= 0) killUnit(state, lane, 'enemy', events);
  }

  checkWinner(state);
  return events;
}

export function checkWinner(state) {
  const playerDead = state.player.flames <= 0;
  const enemyDead = state.enemy.flames <= 0;
  if (playerDead && enemyDead) {
    // Both fell; defender (player) loses in this dramatic tie.
    state.winner = 'enemy';
    state.phase = 'gameover';
  } else if (enemyDead) {
    state.winner = 'player';
    state.phase = 'gameover';
  } else if (playerDead) {
    state.winner = 'enemy';
    state.phase = 'gameover';
  }
}

export function endTurnCleanup(state) {
  state.selectedHandIndex = null;
  state.selectedLane = null;
  for (const lane of state.lanes) {
    if (lane.playerUnit) { lane.playerUnit.justPlayed = false; lane.playerUnit.crownGrew = false; }
    if (lane.enemyUnit) { lane.enemyUnit.justPlayed = false; lane.enemyUnit.crownGrew = false; }
  }
}

export function availableLaneIndexesForCard(state, side, card) {
  const lanes = [];
  for (let i = 0; i < state.lanes.length; i++) {
    if (canPlayCard(state, side, card, i).ok) lanes.push(i);
  }
  return lanes;
}

export function addLog(state, msg) {
  state.log.push(msg);
  if (state.log.length > 80) state.log.shift();
}

export function sideHasLegalPlay(state, side) {
  for (let i = 0; i < side.hand.length; i++) {
    const card = side.hand[i];
    if (availableLaneIndexesForCard(state, side, card).length > 0) return true;
  }
  return false;
}
