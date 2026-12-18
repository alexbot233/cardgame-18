/**
 * main.js - Boot, game flow, AI turn sequencing, and shot modes.
 * Glue between rules, rendering, input, and effects.
 */

import { createRng, seedFromString } from './random.js';
import {
  createGame, startMatch, canPlayCard, playCard, resolveCombat, endTurnCleanup, beginTurn,
  availableLaneIndexesForCard, sideHasLegalPlay, totalEmberAvailable, drawCard
} from './rules.js';
import { chooseAiAction, describeAiIntent } from './ai.js';
import { renderAll, showToast } from './render.js';
import { bindInput } from './input.js';
import {
  floatText, burstAsh, burstSparks, victorySparks, pulseElement, screenShake, delay,
  getElementCenter, getLaneElement, getLaneSideElement, getCardInLaneElement
} from './effects.js';
import { getDef, makeCardInstance } from './cards.js';

const appState = {
  game: null,
  busy: false,
  shotMode: null,
};

function $(id) { return document.getElementById(id); }

function parseQuery() {
  const p = new URLSearchParams(window.location.search);
  const shot = p.get('shot');
  const seedRaw = p.get('seed');
  const seed = seedRaw ? (Number(seedRaw) || seedFromString(seedRaw)) : 1;
  return { shot, seed };
}

function newGame(seed) {
  const rng = createRng(seed);
  const game = createGame(rng);
  game.enemyTelegraphIndex = null;
  return game;
}

function showScreen(name) {
  $('screen-title').classList.toggle('active', name === 'title');
  $('screen-end').classList.toggle('active', name === 'end');
  document.body.classList.toggle('title-active', name === 'title');
  document.body.classList.toggle('end-active', name === 'end');
}

function hideOverlays() {
  $('screen-title').classList.remove('active');
  $('screen-end').classList.remove('active');
  document.body.classList.remove('title-active', 'end-active');
}

function startNewGame() {
  appState.busy = false;
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  appState.game = newGame(seed);
  startMatch(appState.game);
  hideOverlays();
  appState.game.phase = 'player';
  appState.game.active = 'player';
  renderAll(appState.game);
  showToast('Your turn. Play cards, then end your turn.');
}

function startNewGameDeterministic(seed) {
  appState.busy = false;
  appState.game = newGame(seed);
  startMatch(appState.game);
  hideOverlays();
  appState.game.phase = 'player';
  appState.game.active = 'player';
  renderAll(appState.game);
  return appState.game;
}

async function handleSelectHand(index) {
  const g = appState.game;
  if (!g || appState.busy || g.shotMode) return;
  if (g.phase !== 'player' || g.active !== 'player') return;
  if (index < 0 || index >= g.player.hand.length) return;
  if (g.selectedHandIndex === index) {
    g.selectedHandIndex = null;
    g.selectedLane = null;
  } else {
    g.selectedHandIndex = index;
    const card = g.player.hand[index];
    if (g.selectedLane !== null) {
      const check = canPlayCard(g, g.player, card, g.selectedLane);
      if (!check.ok) g.selectedLane = null;
    }
  }
  renderAll(g);
}

async function handleSelectLane(laneIndex) {
  const g = appState.game;
  if (!g || appState.busy || g.shotMode) return;
  if (g.phase !== 'player' || g.active !== 'player') return;
  if (g.selectedHandIndex === null) {
    showToast('Select a card first (click or press 1-5).');
    return;
  }
  const card = g.player.hand[g.selectedHandIndex];
  if (!card) return;
  const check = canPlayCard(g, g.player, card, laneIndex);
  if (!check.ok) {
    showToast(check.reason);
    g.selectedLane = laneIndex; // show which lane was attempted
    renderAll(g);
    return;
  }
  g.selectedLane = laneIndex;
  renderAll(g);
  // auto-play on lane click for snappy feel
  await handleConfirmPlay();
}

async function handleConfirmPlay() {
  const g = appState.game;
  if (!g || appState.busy || g.shotMode) return;
  if (g.phase !== 'player' || g.active !== 'player') return;
  const hi = g.selectedHandIndex;
  const li = g.selectedLane;
  if (hi === null) { showToast('Select a card first.'); return; }
  if (li === null) { showToast('Choose a lane for this card.'); return; }
  const card = g.player.hand[hi];
  if (!card) { g.selectedHandIndex = null; g.selectedLane = null; renderAll(g); return; }

  const result = playCard(g, g.player, hi, li);
  if (!result.ok) {
    showToast(result.reason);
    renderAll(g);
    return;
  }

  g.selectedHandIndex = null;
  g.selectedLane = null;
  renderAll(g);
  await animateEvents(g, result.events);
  renderAll(g);

  if (g.phase === 'gameover') {
    await handleGameOver(g);
    return;
  }

  if (!sideHasLegalPlay(g, g.player) && totalEmberAvailable(g, g.player) <= 0) {
    showToast('No more plays. End your turn to attack.');
  }
}

async function handleCancel() {
  const g = appState.game;
  if (!g || appState.busy || g.shotMode) return;
  if (g.phase !== 'player') return;
  g.selectedHandIndex = null;
  g.selectedLane = null;
  renderAll(g);
}

async function handleEndTurn() {
  const g = appState.game;
  if (!g || appState.busy || g.shotMode) return;
  if (g.phase !== 'player' || g.active !== 'player') return;

  appState.busy = true;
  g.selectedHandIndex = null;
  g.selectedLane = null;
  renderAll(g);

  // Player attacks at end of player turn.
  showToast('Combat!');
  await delay(250);
  const combatEvents = resolveCombat(g);
  await animateCombat(g, combatEvents);
  renderAll(g);

  if (g.phase === 'gameover') {
    appState.busy = false;
    await handleGameOver(g);
    return;
  }

  endTurnCleanup(g);

  // Enemy turn
  g.active = 'enemy';
  g.phase = 'enemy';
  beginTurn(g, g.enemy);
  renderAll(g);
  await delay(400);

  await runEnemyTurn(g);

  if (g.phase === 'gameover') {
    appState.busy = false;
    await handleGameOver(g);
    return;
  }

  // Enemy attacks
  showToast('The Ashen Court attacks!');
  await delay(250);
  const combatEvents2 = resolveCombat(g);
  await animateCombat(g, combatEvents2);
  renderAll(g);

  if (g.phase === 'gameover') {
    appState.busy = false;
    await handleGameOver(g);
    return;
  }

  endTurnCleanup(g);

  // Back to player
  g.turn += 1;
  g.active = 'player';
  g.phase = 'player';
  beginTurn(g, g.player);
  renderAll(g);
  showToast(`Turn ${g.turn}. Your move.`);
  appState.busy = false;
}

async function runEnemyTurn(g) {
  let safety = 12;
  while (safety-- > 0) {
    if (g.phase === 'gameover') break;
    const action = chooseAiAction(g);
    if (!action) break;

    // Telegraph: highlight the card back
    g.enemyTelegraphIndex = action.handIndex;
    renderAll(g);
    showToast(describeAiIntent(action), 900);
    await delay(950);

    // Re-validate (hand index still valid)
    const card = g.enemy.hand[action.handIndex];
    if (!card || card.uid !== action.card.uid) {
      const newIndex = g.enemy.hand.findIndex(c => c.uid === action.card.uid);
      if (newIndex === -1) { g.enemyTelegraphIndex = null; renderAll(g); break; }
      action.handIndex = newIndex;
    }

    const result = playCard(g, g.enemy, action.handIndex, action.laneIndex);
    g.enemyTelegraphIndex = null;
    renderAll(g);

    if (result.ok) {
      await animateEvents(g, result.events);
      renderAll(g);
      await delay(350);
    } else {
      break;
    }

    if (g.phase === 'gameover') break;
    if (!sideHasLegalPlay(g, g.enemy)) break;
    await delay(250);
  }
  g.enemyTelegraphIndex = null;
  renderAll(g);
}

async function animateEvents(g, events) {
  for (const ev of events) {
    if (ev.type === 'play-unit') {
      const laneEl = getLaneSideElement(ev.lane, ev.owner);
      if (laneEl) {
        pulseElement(laneEl.closest('.lane'), ev.owner === 'player' ? 'lane-flash-heal' : 'lane-flash-hit', 400);
      }
      const el = getCardInLaneElement(ev.lane, ev.owner) || laneEl;
      if (el) {
        const c = getElementCenter(el);
        burstSparks(c.x, c.y, 8, ev.owner === 'player' ? '#ffcc6a' : '#8ec8f0');
      }
      await delay(220);
    } else if (ev.type === 'play-spell') {
      const laneEl = getLaneElement(ev.lane);
      if (laneEl) {
        const c = getElementCenter(laneEl);
        burstSparks(c.x, c.y, 14, '#c8a0ff');
      }
      await delay(200);
    } else if (ev.type === 'spell-damage') {
      const targetEl = getCardInLaneElement(ev.lane, ev.targetOwner);
      if (targetEl) {
        const c = getElementCenter(targetEl);
        floatText(`-${ev.amount}`, c.x, c.y - 10, 'damage');
        pulseElement(targetEl, 'hit', 300);
        burstSparks(c.x, c.y, 8, '#ff8860');
      }
      await delay(300);
    } else if (ev.type === 'face-damage') {
      const bar = document.getElementById(ev.targetOwner === 'player' ? 'player-flames-bar' : 'enemy-flames-bar');
      if (bar) {
        const c = getElementCenter(bar.parentElement);
        floatText(`-${ev.amount}`, c.x, c.y, 'damage');
        burstSparks(c.x, c.y, 10, '#ff7a50');
        screenShake(5, 220);
      }
      await delay(300);
    } else if (ev.type === 'heal') {
      const bar = document.getElementById(ev.owner === 'player' ? 'player-flames-bar' : 'enemy-flames-bar');
      if (bar) {
        const c = getElementCenter(bar.parentElement);
        floatText(`+${ev.amount}`, c.x, c.y, 'heal');
        burstSparks(c.x, c.y, 8, '#80e8a0');
        pulseElement(bar.parentElement, 'lane-flash-heal', 400);
      }
      await delay(260);
    } else if (ev.type === 'unit-heal') {
      const el = getCardInLaneElement(ev.lane, ev.owner);
      if (el) {
        const c = getElementCenter(el);
        floatText(`+${ev.amount}`, c.x, c.y - 10, 'heal');
        burstSparks(c.x, c.y, 6, '#80e8a0');
      }
      await delay(260);
    } else if (ev.type === 'buff') {
      const el = getCardInLaneElement(ev.lane, ev.owner);
      if (el) {
        const c = getElementCenter(el);
        floatText(`+${ev.amount}/+${ev.amount}`, c.x, c.y - 10, 'buff');
        burstSparks(c.x, c.y, 8, '#ffe08a');
      }
      await delay(260);
    } else if (ev.type === 'death') {
      const laneEl = getLaneSideElement(ev.lane, ev.owner);
      const c = getElementCenter(laneEl);
      burstAsh(c.x, c.y, 14);
      screenShake(3, 180);
      await delay(250);
    }
  }
}

async function animateCombat(g, events) {
  // Group events by lane for a readable sequence.
  for (const ev of events) {
    if (ev.type === 'attack') {
      const attackerEl = getCardInLaneElement(ev.lane, ev.from);
      const defenderEl = ev.to === 'unit'
        ? getCardInLaneElement(ev.lane, ev.from === 'player' ? 'enemy' : 'player')
        : null;

      if (attackerEl) {
        attackerEl.style.setProperty('--lunge-y', ev.from === 'player' ? '-28px' : '28px');
        pulseElement(attackerEl, 'attacking', 320);
      }
      await delay(140);

      if (ev.to === 'face') {
        const targetOwner = ev.from === 'player' ? 'enemy' : 'player';
        const bar = document.getElementById(targetOwner === 'player' ? 'player-flames-bar' : 'enemy-flames-bar');
        const c = getElementCenter(bar ? bar.parentElement : getLaneElement(ev.lane));
        floatText(`-${ev.amount}`, c.x, c.y, 'damage');
        burstSparks(c.x, c.y, 10, '#ff7a50');
        screenShake(5, 220);
      } else if (defenderEl) {
        const c = getElementCenter(defenderEl);
        floatText(`-${ev.amount}`, c.x, c.y - 10, 'damage');
        pulseElement(defenderEl, 'hit', 280);
        burstSparks(c.x, c.y, 6, '#ff8860');
      }
      await delay(260);
    } else if (ev.type === 'death') {
      // death events come after attacks; show ash burst at lane side
      const laneEl = getLaneSideElement(ev.lane, ev.owner);
      const c = getElementCenter(laneEl);
      burstAsh(c.x, c.y, 16);
      screenShake(3, 180);
      await delay(220);
    } else if (ev.type === 'face-damage') {
      const bar = document.getElementById(ev.targetOwner === 'player' ? 'player-flames-bar' : 'enemy-flames-bar');
      const c = getElementCenter(bar ? bar.parentElement : getLaneElement(ev.lane));
      floatText(`-${ev.amount}`, c.x, c.y, 'damage');
      burstSparks(c.x, c.y, 10, '#ff7a50');
      await delay(200);
    }
  }
  // Final render to show deaths/stats
  renderAll(g);
}

async function handleGameOver(g) {
  g.phase = 'gameover';
  renderAll(g);
  await delay(450);
  showEndScreen(g);
}

function showEndScreen(g) {
  const endPanel = $('end-panel');
  const banner = $('end-banner');
  const sub = $('end-sub');
  const pFlames = $('end-player-flames');
  const eFlames = $('end-enemy-flames');
  const stats = $('end-stats');
  const sparks = $('sparks-layer');

  const win = g.winner === 'player';
  endPanel.classList.toggle('victory', win);
  endPanel.classList.toggle('defeat', !win);
  banner.textContent = win ? 'VICTORY' : 'DEFEAT';
  banner.className = `end-banner ${win ? 'victory' : 'defeat'}`;
  sub.textContent = win
    ? 'The Ashen Court crumbles to embers. Your flame endures.'
    : 'Your court burns out. The Ashen Court claims the dusk.';
  pFlames.textContent = String(g.player.flames);
  eFlames.textContent = String(g.enemy.flames);

  const playerUnits = g.lanes.filter(l => l.playerUnit).length;
  const enemyUnits = g.lanes.filter(l => l.enemyUnit).length;
  stats.textContent = `Turn ${g.turn} • Units on board: You ${playerUnits}, Rival ${enemyUnits} • Cards left in deck: ${g.player.deck.length}`;

  showScreen('end');
  if (win) {
    victorySparks(sparks);
  } else {
    sparks.innerHTML = '';
  }
}

/* -------------------- SHOT MODES -------------------- */

function setupShotStart(seed) {
  // Title screen only; keep a deterministic board behind it (dimmed).
  const g = startNewGameDeterministic(seed);
  g.shotMode = 'start';
  g.phase = 'title';
  renderAll(g);
  showScreen('title');
  // No toast
  hideOverlaysExceptTitle();
}

function hideOverlaysExceptTitle() {
  $('screen-end').classList.remove('active');
  document.body.classList.remove('end-active');
  $('screen-title').classList.add('active');
  document.body.classList.add('title-active');
}

function setupShotPlay(seed) {
  const g = startNewGameDeterministic(seed);
  g.shotMode = 'play';
  hideOverlays();

  // Script a mid-game board state with readable values and a visible situation.
  // Clear opening hands/board then place a composed scene.
  g.turn = 4;
  g.phase = 'player';
  g.active = 'player';
  g.player.maxEmber = 4;
  g.player.ember = 4;
  g.enemy.maxEmber = 4;
  g.enemy.ember = 4;
  g.player.flames = 14;
  g.enemy.flames = 11;
  g.cindersThisTurn = 1;
  g.player.cinders = 1;

  // Lanes: show mixed suits, a contested lane, an open lane, and synergy hints.
  g.lanes[0].playerUnit = makeUnit('ward_sentinel', 'p-shot-0', 'player');
  g.lanes[0].enemyUnit = makeUnit('torch_runner', 'e-shot-0', 'enemy');
  g.lanes[0].enemyUnit.vig = 1; // damaged

  g.lanes[1].playerUnit = makeUnit('flask_brewer', 'p-shot-1', 'player');
  g.lanes[1].enemyUnit = makeUnit('ward_bulwark', 'e-shot-1', 'enemy');

  g.lanes[2].playerUnit = makeUnit('crown_knight', 'p-shot-2', 'player');
  g.lanes[2].enemyUnit = null; // open lane -> player can hit face

  // Give player a second ward in hand? No, synergy is board-based; we want visible synergy.
  // Add a second Torch on enemy side? only 3 lanes. Instead make torch synergy not active but show mixed suits.
  // We'll create a board where player has Flask synergy potential via hand? No, board-only.
  // Better: put a Flask unit in lane 0 for player? can't (occupied). 
  // Adjust: lane 1 player flask, lane 0 player ward, lane 2 player crown. No same-suit pair on board.
  // To show synergy, make two wards for player: lane 0 and lane 2.
  g.lanes[2].playerUnit = makeUnit('ward_acolyte', 'p-shot-2b', 'player');
  // Now player has 2 wards (lane 0 sentinel, lane 2 acolyte) => ward synergy active.
  // Also give the acolyte its ward buff manually consistent with rules by reusing sync logic through a play simulation.
  // Easier: apply buff directly.
  g.lanes[0].playerUnit.wardBuffed = true;
  g.lanes[0].playerUnit.vig += 1;
  g.lanes[0].playerUnit.maxVig += 1;
  g.lanes[2].playerUnit.wardBuffed = true;
  g.lanes[2].playerUnit.vig += 1;
  g.lanes[2].playerUnit.maxVig += 1;

  // Enemy has a crown and torch; no synergy. That's fine.

  // Hands: player has 5 cards with readable costs/suits.
  g.player.hand = [
    makeCard('torch_blade', 'p-hand-0', 'player'),
    makeCard('flask_draught', 'p-hand-1', 'player'),
    makeCard('crown_duchess', 'p-hand-2', 'player'),
    makeCard('ward_mend', 'p-hand-3', 'player'),
    makeCard('torch_spark', 'p-hand-4', 'player'),
  ];
  // Enemy has 5 cards (backs shown) and a telegraph on card 2.
  g.enemy.hand = [
    makeCard('crown_page', 'e-hand-0', 'enemy'),
    makeCard('torch_surge', 'e-hand-1', 'enemy'),
    makeCard('flask_alch', 'e-hand-2', 'enemy'),
    makeCard('ward_guardian', 'e-hand-3', 'enemy'),
    makeCard('crown_knight', 'e-hand-4', 'enemy'),
  ];
  g.enemyTelegraphIndex = 2; // telegraphed card

  // Select a card and a targetable lane to show decision state.
  g.selectedHandIndex = 0; // Cinder Blade (cost 3)
  g.selectedLane = 2; // open lane (player has ward acolyte there? no wait lane 2 has player unit now)
  // Oops - lane 2 now has player ward_acolyte. Need to pick a lane that is valid for the selected card.
  // Cinder Blade is a unit; lane 2 occupied by player. Lane 0 occupied, lane 1 occupied.
  // That means no valid lane for a unit. Bad for screenshot.
  // Fix: make lane 2 empty for player and put ward synergy via lanes 0 and 1? lane 1 has flask_brewer.
  // Better: lane 0 = ward sentinel (player), lane 1 = ward acolyte (player), lane 2 = empty (player).
  g.lanes[1].playerUnit = makeUnit('ward_acolyte', 'p-shot-1b', 'player');
  g.lanes[1].playerUnit.wardBuffed = true;
  g.lanes[1].playerUnit.vig += 1;
  g.lanes[1].playerUnit.maxVig += 1;
  g.lanes[0].playerUnit.wardBuffed = true; // ensure
  g.lanes[0].playerUnit.vig = 5; // 4+1
  g.lanes[0].playerUnit.maxVig = 5;
  g.lanes[1].playerUnit.vig = 4; // 3+1
  g.lanes[1].playerUnit.maxVig = 4;
  g.lanes[2].playerUnit = null; // open for play

  // Make lane 1 enemy also something interesting
  g.lanes[1].enemyUnit = makeUnit('crown_knight', 'e-shot-1b', 'enemy');
  // lane 2 enemy empty so placing there threatens face.

  g.selectedHandIndex = 0; // Cinder Blade, cost 3, fits ember 4
  g.selectedLane = 2;

  // Trim decks for realism
  g.player.deck = g.player.deck.slice(0, 8);
  g.enemy.deck = g.enemy.deck.slice(0, 9);

  // Mark some as just played? no, keep clean.
  renderAll(g);

  // Add a floating damage number mid-flight for the screenshot.
  // Place it near lane 1 enemy unit area.
  requestAnimationFrame(() => {
    const target = getCardInLaneElement(0, 'enemy') || getLaneSideElement(0, 'enemy');
    if (target) {
      const c = getElementCenter(target);
      floatText('-3', c.x + 10, c.y - 10, 'damage', { sticky: true });
    }
    // Also a small spark to sell the "mid action" feel.
    const lane2 = getLaneElement(2);
    if (lane2) {
      const c = getElementCenter(lane2);
      burstSparks(c.x, c.y + 40, 6, '#ffcc6a');
    }
  });

  // No toast in shot mode; keep the board clean for screenshots.
}

function setupShotEnd(seed) {
  const g = startNewGameDeterministic(seed);
  g.shotMode = 'end';
  hideOverlays();

  // Compose a victory end state.
  g.turn = 7;
  g.phase = 'gameover';
  g.active = 'player';
  g.winner = 'player';
  g.player.flames = 9;
  g.enemy.flames = 0;
  g.player.maxEmber = 7;
  g.player.ember = 2;
  g.enemy.maxEmber = 6;
  g.enemy.ember = 0;
  g.player.deck = g.player.deck.slice(0, 4);
  g.enemy.deck = g.enemy.deck.slice(0, 3);

  // Leave a final board
  g.lanes[0].playerUnit = makeUnit('ward_guardian', 'p-end-0', 'player');
  g.lanes[0].enemyUnit = null;
  g.lanes[1].playerUnit = makeUnit('crown_duchess', 'p-end-1', 'player');
  g.lanes[1].enemyUnit = null;
  g.lanes[2].playerUnit = null;
  g.lanes[2].enemyUnit = makeUnit('torch_spark', 'e-end-2', 'enemy');
  g.lanes[2].enemyUnit.vig = 1;

  g.player.hand = [makeCard('flask_draught', 'p-end-h1', 'player'), makeCard('torch_runner', 'p-end-h2', 'player')];
  g.enemy.hand = [makeCard('ward_mend', 'e-end-h1', 'enemy')];
  g.enemyTelegraphIndex = null;
  g.selectedHandIndex = null;
  g.selectedLane = null;

  renderAll(g);
  showEndScreen(g);
}

function makeCard(defId, uid, owner) {
  const def = getDef(defId);
  return {
    uid,
    defId: def.id,
    name: def.name,
    kind: def.kind,
    suit: def.suit,
    cost: def.cost,
    atk: def.atk,
    vig: def.vig,
    maxVig: def.vig,
    text: def.text,
    spell: def.spell || null,
    justPlayed: false,
    wardBuffed: false,
    crownGrew: false,
    owner,
  };
}

function makeUnit(defId, uid, owner) {
  return makeCard(defId, uid, owner);
}

/* -------------------- BOOT -------------------- */

function boot() {
  bindInput({
    onStart: () => {
      if (appState.game && appState.game.shotMode) return;
      startNewGame();
    },
    onRestart: () => {
      if (appState.game && appState.game.shotMode) return;
      startNewGame();
    },
    onSelectHand: handleSelectHand,
    onSelectLane: handleSelectLane,
    onConfirmPlay: handleConfirmPlay,
    onEndTurn: handleEndTurn,
    onCancel: handleCancel,
  });

  const { shot, seed } = parseQuery();
  if (shot === 'start') {
    setupShotStart(seed);
    return;
  }
  if (shot === 'play') {
    setupShotPlay(seed);
    return;
  }
  if (shot === 'end') {
    setupShotEnd(seed);
    return;
  }

  // Normal mode: show title screen with a prepared board behind it.
  const g = newGame(seed);
  startMatch(g);
  g.phase = 'title';
  appState.game = g;
  renderAll(g);
  showScreen('title');
}

boot();
