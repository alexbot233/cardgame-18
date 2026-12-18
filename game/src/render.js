/**
 * render.js - DOM rendering for the board, hands, lanes, and HUD.
 * All card visuals are built from DOM + inline SVG (no external assets).
 */

import { SUIT_INFO } from './cards.js';
import { effectiveAtk, getBoardSuitCounts, suitSynergyActive, canPlayCard, totalEmberAvailable } from './rules.js';

export function renderAll(state) {
  renderHud(state);
  renderLanes(state);
  renderHands(state);
  renderActionBar(state);
}

export function showToast(message, ms = 1600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}

export function hideToast() {
  const el = document.getElementById('toast');
  if (!el) return;
  el.classList.remove('show');
  clearTimeout(showToast._t);
}

export function renderHud(state) {
  const p = state.player;
  const e = state.enemy;

  setText('player-flames-num', p.flames);
  setText('enemy-flames-num', e.flames);
  setText('player-ember', `${totalEmberAvailable(state, p)}/${p.maxEmber}`);
  setText('enemy-ember', `${totalEmberAvailable(state, e)}/${e.maxEmber}`);
  setText('player-deck', p.deck.length);
  setText('enemy-deck', e.deck.length);
  setText('player-hand-count', `(${p.hand.length})`);
  setText('enemy-hand-count', `(${e.hand.length})`);
  setText('cinder-count', state.cindersThisTurn);

  setBar('player-flames-bar', p.flames, p.maxFlames);
  setBar('enemy-flames-bar', e.flames, e.maxFlames);

  renderPips('player-flames-pips', p.flames, p.maxFlames, 'warm');
  renderPips('enemy-flames-pips', e.flames, e.maxFlames, 'cold');

  const badge = document.getElementById('turn-badge');
  const turnNum = document.getElementById('turn-number');
  const hint = document.getElementById('phase-hint');
  turnNum.textContent = `Turn ${state.turn}`;

  if (state.phase === 'gameover') {
    badge.textContent = state.winner === 'player' ? 'Victory' : 'Defeat';
    badge.className = 'turn-badge ' + (state.winner === 'player' ? '' : 'enemy-turn');
    hint.textContent = state.winner === 'player' ? 'The Ashen Court has fallen.' : 'Your court has burned out.';
  } else if (state.active === 'enemy') {
    badge.textContent = "Rival's turn";
    badge.className = 'turn-badge enemy-turn';
    hint.textContent = 'The Ashen Court is making its move...';
  } else {
    badge.textContent = 'Your turn';
    badge.className = 'turn-badge';
    hint.textContent = 'Play cards, then end your turn to attack.';
  }
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(value);
}

function setBar(id, value, max) {
  const el = document.getElementById(id);
  if (!el) return;
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  el.style.width = `${pct}%`;
  el.classList.toggle('low', value <= 6);
}

function renderPips(containerId, value, max, tone) {
  const el = document.getElementById(containerId);
  if (!el) return;
  // 10 pips representing 2 flames each for readability.
  const pipCount = 10;
  const perPip = max / pipCount;
  let html = '';
  for (let i = 0; i < pipCount; i++) {
    const threshold = (i + 1) * perPip;
    const lit = value >= threshold - 0.001;
    const partial = !lit && value > i * perPip;
    const cls = lit || partial ? `pip lit-${tone}` : 'pip lost';
    html += `<span class="${cls}"></span>`;
  }
  el.innerHTML = html;
}

export function renderLanes(state) {
  const container = document.getElementById('lanes');
  if (!container) return;
  container.innerHTML = '';

  state.lanes.forEach((lane, index) => {
    const laneEl = document.createElement('div');
    laneEl.className = 'lane';
    laneEl.dataset.lane = String(index);

    const pBonus = laneBonusLabel(state, lane, 'player');
    const eBonus = laneBonusLabel(state, lane, 'enemy');

    // Determine if this lane is a valid target for the selected player card.
    let isTargetable = false;
    let isSelectedTarget = false;
    if (state.phase === 'player' && state.active === 'player' && state.selectedHandIndex !== null) {
      const card = state.player.hand[state.selectedHandIndex];
      if (card) {
        const check = canPlayCard(state, state.player, card, index);
        isTargetable = check.ok;
        isSelectedTarget = state.selectedLane === index;
      }
    }
    if (isTargetable) laneEl.classList.add('targetable');
    if (isSelectedTarget) laneEl.classList.add('target-hover');

    // The key fix: do NOT show the clash divider when a place prompt is shown.
    // The place prompt appears when lane is targetable (a card is selected and lane is valid).
    const selectedCard = (state.phase === 'player' && state.active === 'player' && state.selectedHandIndex !== null)
      ? state.player.hand[state.selectedHandIndex]
      : null;
    const showPlacePrompt = !!(selectedCard && selectedCard.kind === 'unit' && isTargetable && !lane.playerUnit);
    // For spells that target a lane (even occupied), show a softer prompt only on empty unit slots? 
    // We only show "Place here" for unit placement into empty friendly slot.
    // Also hide clash divider when prompt is shown to avoid overlap.
    const showClash = !showPlacePrompt;

    laneEl.innerHTML = `
      <div class="lane-header">
        <span class="lane-name">Lane ${index + 1}</span>
        <span class="lane-score">${escapeHtml(laneThreatLabel(state, lane))}</span>
      </div>
      <div class="lane-side enemy-side" data-lane="${index}" data-side="enemy">
        ${eBonus ? `<div class="lane-bonus ${eBonus.cls}">${escapeHtml(eBonus.text)}</div>` : ''}
        ${lane.enemyUnit ? '' : '<span class="lane-slot-empty">Empty slot</span>'}
      </div>
      <div class="lane-divider ${showClash ? '' : 'lane-divider-hidden'}" aria-hidden="${showClash ? 'false' : 'true'}">
        <span class="lane-divider-line"></span>
        <span class="lane-clash">&#9876; clash &#9876;</span>
        <span class="lane-divider-line"></span>
      </div>
      <div class="lane-side player-side" data-lane="${index}" data-side="player">
        ${pBonus ? `<div class="lane-bonus ${pBonus.cls}">${escapeHtml(pBonus.text)}</div>` : ''}
        ${lane.playerUnit ? '' : '<span class="lane-slot-empty">Your slot</span>'}
      </div>
      <div class="lane-choose-hint ${showPlacePrompt ? 'show' : ''}">Place here</div>
    `;

    // add units
    const enemySide = laneEl.querySelector('.enemy-side');
    const playerSide = laneEl.querySelector('.player-side');
    if (lane.enemyUnit) {
      enemySide.appendChild(renderCard(lane.enemyUnit, { inLane: true, owner: 'enemy', state, laneIndex: index }));
    }
    if (lane.playerUnit) {
      playerSide.appendChild(renderCard(lane.playerUnit, { inLane: true, owner: 'player', state, laneIndex: index }));
    }

    container.appendChild(laneEl);
  });
}

function laneThreatLabel(state, lane) {
  const pAtk = lane.playerUnit ? effectiveAtk(state, lane, 'player') : 0;
  const eAtk = lane.enemyUnit ? effectiveAtk(state, lane, 'enemy') : 0;
  if (!lane.playerUnit && !lane.enemyUnit) return 'open';
  if (lane.playerUnit && !lane.enemyUnit) return `you hit court for ${pAtk}`;
  if (!lane.playerUnit && lane.enemyUnit) return `rival hits court for ${eAtk}`;
  return `${pAtk} atk vs ${eAtk} atk`;
}

function laneBonusLabel(state, lane, owner) {
  const unit = owner === 'player' ? lane.playerUnit : lane.enemyUnit;
  if (!unit) return null;
  const suit = unit.suit;
  if (!suitSynergyActive(state, owner, suit)) return null;
  const textMap = {
    torch: 'Torch synergy: +1 atk',
    ward: 'Ward synergy: +1 vigour',
    flask: 'Flask synergy: heal on play',
    crown: 'Crown synergy: +1/+1 per turn',
  };
  return { text: textMap[suit], cls: `active-${suit}` };
}

export function renderHands(state) {
  renderEnemyHand(state);
  renderPlayerHand(state);
}

function renderEnemyHand(state) {
  const el = document.getElementById('enemy-hand');
  if (!el) return;
  el.innerHTML = '';
  const count = state.enemy.hand.length;
  for (let i = 0; i < count; i++) {
    const back = document.createElement('div');
    back.className = 'card-back';
    back.dataset.index = String(i);
    if (state.enemyTelegraphIndex === i) back.classList.add('telegraphed');
    back.innerHTML = `
      <div class="back-sigil">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M12 2 L20 6 L20 13 C20 18 16 21 12 23 C8 21 4 18 4 13 L4 6 Z" />
          <path d="M12 7 L12 17 M8 12 L16 12" />
        </svg>
      </div>
    `;
    back.title = state.enemyTelegraphIndex === i ? 'The rival is ready to play this card' : 'Hidden rival card';
    el.appendChild(back);
  }
  if (count === 0) {
    el.innerHTML = '<span class="lane-slot-empty">No cards</span>';
  }
}

function renderPlayerHand(state) {
  const el = document.getElementById('player-hand');
  if (!el) return;
  el.innerHTML = '';
  state.player.hand.forEach((card, index) => {
    const affordable = card.cost <= totalEmberAvailable(state, state.player);
    const playable = state.phase === 'player' && state.active === 'player' && affordable;
    const selected = state.selectedHandIndex === index;
    const cardEl = renderCard(card, {
      inLane: false,
      owner: 'player',
      state,
      handIndex: index,
      playable,
      affordable,
      selected,
    });
    el.appendChild(cardEl);
  });
  if (state.player.hand.length === 0) {
    el.innerHTML = '<span class="lane-slot-empty">No cards in hand</span>';
  }
}

function renderCard(card, opts) {
  const { inLane, owner, state, handIndex, playable, affordable, selected, laneIndex } = opts;
  const el = document.createElement('div');
  el.className = [
    'card',
    `suit-${card.suit}`,
    owner === 'enemy' ? 'enemy-card' : 'player-card',
    inLane ? 'in-lane' : 'in-hand',
    playable ? 'playable' : '',
    (!inLane && owner === 'player' && !affordable) ? 'unplayable' : '',
    selected ? 'selected' : '',
    card.justPlayed ? 'just-played' : '',
  ].filter(Boolean).join(' ');

  el.dataset.uid = card.uid;
  el.dataset.owner = owner;
  if (handIndex !== undefined) el.dataset.handIndex = String(handIndex);
  if (laneIndex !== undefined) el.dataset.laneIndex = String(laneIndex);

  const atk = inLane ? effectiveAtk(state, state.lanes[laneIndex], owner) : card.atk;
  const vig = card.vig;
  const suitInfo = SUIT_INFO[card.suit];

  const typeLabel = card.kind === 'spell' ? `${suitInfo.name} Spell` : `${suitInfo.name} Unit`;
  const art = cardArtSvg(card);
  const suitIcon = suitIconSvg(card.suit, 24);

  el.innerHTML = `
    <div class="card-face">
      <div class="card-cost ${(!inLane && owner === 'player' && !affordable) ? 'unaffordable' : ''}">${card.cost}</div>
      <div class="card-suit-badge" title="${suitInfo.name}">${suitIcon}</div>
      <div class="card-art">${art}</div>
      <div class="card-name">${escapeHtml(card.name)}</div>
      <div class="card-type-line">${escapeHtml(typeLabel)}</div>
      <div class="card-text">${escapeHtml(card.text)}</div>
      <div class="card-stats">
        ${card.kind === 'unit'
          ? `<span class="stat stat-atk" title="Attack">${swordIcon()}${atk}</span>
             <span class="stat stat-vig" title="Vigour">${shieldIcon()}${vig}</span>`
          : `<span class="stat stat-spell" title="Spell">SPELL</span>`}
      </div>
    </div>
  `;

  // Helpful title
  if (inLane) {
    el.title = `${card.name} — Atk ${atk}, Vigour ${vig}/${card.maxVig}. ${card.text}`;
  } else {
    el.title = `${card.name} (${card.cost} Ember). ${card.text}`;
  }

  return el;
}

export function renderActionBar(state) {
  const info = document.getElementById('selection-info');
  const playBtn = document.getElementById('btn-play');
  const endBtn = document.getElementById('btn-end');
  const cancelBtn = document.getElementById('btn-cancel');

  if (!info || !playBtn || !endBtn || !cancelBtn) return;

  const isPlayerTurn = state.phase === 'player' && state.active === 'player';
  endBtn.disabled = !isPlayerTurn;
  cancelBtn.disabled = !isPlayerTurn || state.selectedHandIndex === null;

  if (state.phase === 'gameover') {
    info.textContent = state.winner === 'player' ? 'Victory! The Ashen Court has fallen.' : 'Defeat. Your court burned out.';
    playBtn.disabled = true;
    return;
  }
  if (state.phase === 'enemy' || state.active === 'enemy') {
    info.textContent = "The Ashen Court is acting...";
    playBtn.disabled = true;
    return;
  }
  if (state.debugFreeze) {
    info.textContent = 'Screenshot mode — board is frozen for capture.';
    playBtn.disabled = true;
    endBtn.disabled = true;
    cancelBtn.disabled = true;
    return;
  }

  if (state.selectedHandIndex === null) {
    info.textContent = 'Select a card from your hand (click or press 1-5).';
    playBtn.disabled = true;
    return;
  }
  const card = state.player.hand[state.selectedHandIndex];
  if (!card) {
    info.textContent = 'Select a card from your hand.';
    playBtn.disabled = true;
    return;
  }
  if (state.selectedLane === null) {
    info.textContent = `Selected: ${card.name}. Now choose a lane.`;
    playBtn.disabled = true;
    return;
  }
  const check = canPlayCard(state, state.player, card, state.selectedLane);
  if (check.ok) {
    info.textContent = `Ready: play ${card.name} into Lane ${state.selectedLane + 1}.`;
    playBtn.disabled = false;
  } else {
    info.textContent = `${card.name}: ${check.reason}`;
    playBtn.disabled = true;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function suitIconSvg(suit, size = 24) {
  const colorMap = { torch: '#e86a3a', ward: '#5fa86a', flask: '#5aaed8', crown: '#e0b84a' };
  const c = colorMap[suit] || '#ccc';
  const shapes = {
    torch: `<path d="M12 3 C16 8 18 11 18 14.5 C18 18.5 15.5 21 12 22 C8.5 21 6 18.5 6 14.5 C6 11 8 8 12 3 Z" fill="${c}" stroke="#7a3018" stroke-width="0.8"/>
            <path d="M12 9 C14 12 15 13.5 15 15.5 C15 17.5 13.7 19 12 19.5 C10.3 19 9 17.5 9 15.5 C9 13.5 10 12 12 9 Z" fill="#ffd89a"/>`,
    ward: `<path d="M12 2 L20 6 L20 12.5 C20 17.5 16.5 20.5 12 22.5 C7.5 20.5 4 17.5 4 12.5 L4 6 Z" fill="${c}" stroke="#2f5a38" stroke-width="0.8"/>
           <path d="M12 7 L12 16 M8.5 11.5 L15.5 11.5" stroke="#eef8ee" stroke-width="1.4" stroke-linecap="round"/>`,
    flask: `<path d="M12 2 C12 2 5.5 10.5 5.5 14.5 A6.5 6.5 0 0 0 18.5 14.5 C18.5 10.5 12 2 12 2 Z" fill="${c}" stroke="#2a5a78" stroke-width="0.8"/>
            <ellipse cx="10" cy="13" rx="1.8" ry="2.4" fill="#d8f4ff" opacity="0.8"/>`,
    crown: `<path d="M3 18 L3 7 L8 12 L12 3 L16 12 L21 7 L21 18 Z" fill="${c}" stroke="#7a5a18" stroke-width="0.8" stroke-linejoin="round"/>
            <rect x="3" y="17" width="18" height="2.5" rx="1" fill="#b88828"/>
            <circle cx="12" cy="10" r="1.2" fill="#fff3c0"/>`,
  };
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${shapes[suit] || ''}</svg>`;
}

function swordIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4 L20 4 L20 10 L18 10 L13 15 L14 16 L12 18 L10 16 L8 18 L6 16 L7 15 L12 10 L12 8 Z" fill="#7a1a10" opacity="0.8"/><path d="M13.5 5.5 L18.5 5.5 L18.5 9.5 L13 15 L9 11 Z" fill="#ffd0c8"/></svg>`;
}
function shieldIcon() {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L19 6 L19 12 C19 16.5 15.8 19.5 12 21.5 C8.2 19.5 5 16.5 5 12 L5 6 Z" fill="#1f6a2a" opacity="0.8"/><path d="M12 5 L17 7.2 L17 12 C17 15.3 14.7 17.7 12 19.2 C9.3 17.7 7 15.3 7 12 L7 7.2 Z" fill="#c8f0c8"/></svg>`;
}

function cardArtSvg(card) {
  // Original inline SVG "portraits" per card id.
  const artMap = {
    torch_spark: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <defs><radialGradient id="gts" cx="50%" cy="40%"><stop offset="0%" stop-color="#fff0a0"/><stop offset="100%" stop-color="#f06020"/></radialGradient></defs>
        <circle cx="32" cy="36" r="18" fill="#f4b888" opacity="0.4"/>
        <path d="M32 10 L40 28 L54 30 L43 42 L46 56 L32 47 L18 56 L21 42 L10 30 L24 28 Z" fill="url(#gts)" stroke="#a03010" stroke-width="1.5"/>
        <path d="M32 24 L36 32 L44 33 L38 39 L39 47 L32 42 L25 47 L26 39 L20 33 L28 32 Z" fill="#fff4c0"/>
      </svg>`,
    torch_runner: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M18 48 L26 30 L22 18 L32 10 L42 18 L38 30 L46 48" fill="none" stroke="#a03818" stroke-width="2"/>
        <ellipse cx="32" cy="20" rx="7" ry="8" fill="#f0c8a0" stroke="#8a4020" stroke-width="1.2"/>
        <path d="M26 30 L32 26 L38 30 L40 44 L32 48 L24 44 Z" fill="#d86030" stroke="#8a3018" stroke-width="1.2"/>
        <path d="M40 28 L52 20 L56 24 L44 36" fill="#f0a060" stroke="#a04018" stroke-width="1"/>
        <path d="M50 14 L56 10 L58 16 L54 22 Z" fill="#ffcc60" stroke="#d06020" stroke-width="1"/>
      </svg>`,
    torch_blade: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6 L38 24 L50 22 L40 34 L46 52 L32 42 L18 52 L24 34 L14 22 L26 24 Z" fill="#e86838" stroke="#8a2a10" stroke-width="1.2"/>
        <path d="M32 14 L32 44" stroke="#fff0c0" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M24 30 L40 30" stroke="#ffd8a0" stroke-width="2" stroke-linecap="round"/>
        <path d="M32 14 L28 24 L32 22 L36 24 Z" fill="#ffe8a0"/>
      </svg>`,
    torch_ogre: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <ellipse cx="32" cy="40" rx="20" ry="16" fill="#b05028" stroke="#6a2810" stroke-width="1.5"/>
        <ellipse cx="32" cy="24" rx="14" ry="13" fill="#d07040" stroke="#7a3018" stroke-width="1.5"/>
        <circle cx="27" cy="22" r="3" fill="#fff0d0"/><circle cx="27" cy="23" r="1.5" fill="#4a1808"/>
        <circle cx="37" cy="22" r="3" fill="#fff0d0"/><circle cx="37" cy="23" r="1.5" fill="#4a1808"/>
        <path d="M26 30 Q32 34 38 30" fill="none" stroke="#5a1a0a" stroke-width="1.5"/>
        <path d="M16 14 L22 20 L14 22 Z" fill="#a04020"/><path d="M48 14 L42 20 L50 22 Z" fill="#a04020"/>
        <rect x="22" y="44" width="8" height="12" rx="2" fill="#8a4020"/>
        <rect x="34" y="44" width="8" height="12" rx="2" fill="#8a4020"/>
      </svg>`,
    torch_surge: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M36 6 L18 34 L30 34 L24 58 L48 26 L34 26 Z" fill="#ffb040" stroke="#c04810" stroke-width="1.5"/>
        <path d="M34 14 L24 34 L32 34 L28 48 L42 30 L34 30 Z" fill="#fff0a0"/>
        <circle cx="16" cy="18" r="3" fill="#ffcc60" opacity="0.8"/>
        <circle cx="50" cy="46" r="4" fill="#ff9840" opacity="0.7"/>
        <circle cx="48" cy="16" r="2" fill="#ffe080" opacity="0.8"/>
      </svg>`,
    ward_acolyte: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 50 L20 44 L20 24 L32 18 L44 24 L44 44 Z" fill="#98c890" stroke="#3a6840" stroke-width="1.5"/>
        <ellipse cx="32" cy="20" rx="7" ry="8" fill="#ecdcc8" stroke="#6a6858" stroke-width="1.2"/>
        <path d="M32 28 L32 42 M26 34 L38 34" stroke="#f0f8e8" stroke-width="2" stroke-linecap="round"/>
        <path d="M20 44 L14 54 M44 44 L50 54" stroke="#7a9868" stroke-width="2" stroke-linecap="round"/>
      </svg>`,
    ward_sentinel: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 8 L48 14 L48 34 C48 44 41 50 32 56 C23 50 16 44 16 34 L16 14 Z" fill="#7ab078" stroke="#2e5a34" stroke-width="1.5"/>
        <path d="M32 16 L42 20 L42 34 C42 41 37 45 32 49 C27 45 22 41 22 34 L22 20 Z" fill="#a8d8a0"/>
        <rect x="29" y="24" width="6" height="16" rx="1" fill="#4a7850"/>
        <rect x="25" y="29" width="14" height="5" rx="1" fill="#4a7850"/>
      </svg>`,
    ward_bulwark: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect x="12" y="18" width="40" height="36" rx="4" fill="#8aaa84" stroke="#3a5a3a" stroke-width="1.5"/>
        <rect x="18" y="12" width="28" height="10" rx="3" fill="#a0be98" stroke="#4a6a4a" stroke-width="1.2"/>
        <path d="M20 54 L20 28 L28 28 L28 54 M36 54 L36 28 L44 28 L44 54" fill="#708e6a" stroke="#4a6048" stroke-width="1"/>
        <path d="M10 24 L32 10 L54 24" fill="#9ab894" stroke="#4a6a4a" stroke-width="1.5"/>
        <rect x="29" y="36" width="6" height="18" rx="1" fill="#5a7858"/>
      </svg>`,
    ward_guardian: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6 L52 14 L52 34 C52 46 43 54 32 60 C21 54 12 46 12 34 L12 14 Z" fill="#6a9e70" stroke="#2a5030" stroke-width="1.5"/>
        <ellipse cx="32" cy="28" rx="9" ry="10" fill="#d8e8d0" stroke="#5a7a5a" stroke-width="1"/>
        <path d="M23 36 L32 32 L41 36 L41 48 L32 52 L23 48 Z" fill="#88b888" stroke="#3a6840" stroke-width="1"/>
        <path d="M32 18 L32 48" stroke="#f0f8ee" stroke-width="2"/>
        <path d="M22 28 L42 28" stroke="#f0f8ee" stroke-width="2"/>
        <circle cx="32" cy="28" r="3" fill="#f0f8d0" stroke="#7a8a60" stroke-width="1"/>
      </svg>`,
    ward_mend: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 10 L50 18 L50 34 C50 44 42 50 32 56 C22 50 14 44 14 34 L14 18 Z" fill="#90c898" stroke="#3a7850" stroke-width="1.5" opacity="0.9"/>
        <path d="M32 20 L32 44 M20 32 L44 32" stroke="#f4fff4" stroke-width="4" stroke-linecap="round"/>
        <path d="M22 16 L18 10 M42 16 L46 10 M16 42 L10 46 M48 42 L54 46" stroke="#b8e8b8" stroke-width="2" stroke-linecap="round"/>
      </svg>`,
    flask_imp: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <ellipse cx="32" cy="36" rx="14" ry="16" fill="#7ab8d8" stroke="#2a5a78" stroke-width="1.5"/>
        <circle cx="27" cy="30" r="3" fill="#f0f8ff"/><circle cx="28" cy="31" r="1.5" fill="#1a3050"/>
        <circle cx="37" cy="30" r="3" fill="#f0f8ff"/><circle cx="36" cy="31" r="1.5" fill="#1a3050"/>
        <path d="M28 40 Q32 43 36 40" fill="none" stroke="#1a3858" stroke-width="1.3"/>
        <path d="M20 22 L14 14 M44 22 L50 14" stroke="#5a98b8" stroke-width="2" stroke-linecap="round"/>
        <path d="M12 12 L16 10 L16 16 Z" fill="#90d0f0"/><path d="M52 12 L48 10 L48 16 Z" fill="#90d0f0"/>
        <ellipse cx="32" cy="52" rx="8" ry="4" fill="#5a98b8"/>
      </svg>`,
    flask_brewer: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M26 10 L26 24 L16 44 C14 48 16 54 22 54 L42 54 C48 54 50 48 48 44 L38 24 L38 10 Z" fill="#8ac0de" stroke="#2a5a78" stroke-width="1.5"/>
        <rect x="24" y="8" width="16" height="5" rx="2" fill="#a8d4ea" stroke="#3a6a88" stroke-width="1"/>
        <path d="M20 44 L26 30 L38 30 L44 44 C45 47 44 50 40 50 L24 50 C20 50 19 47 20 44 Z" fill="#5ab0d8"/>
        <circle cx="28" cy="42" r="2.5" fill="#c8ecff" opacity="0.8"/>
        <circle cx="35" cy="38" r="1.8" fill="#c8ecff" opacity="0.7"/>
        <path d="M44 28 L52 22" stroke="#7ab0c8" stroke-width="2"/>
      </svg>`,
    flask_alch: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <ellipse cx="32" cy="22" rx="9" ry="10" fill="#ecdcc8" stroke="#6a6858" stroke-width="1.2"/>
        <path d="M22 30 L18 52 L46 52 L42 30 Z" fill="#6aaace" stroke="#2a5a78" stroke-width="1.5"/>
        <path d="M28 10 L36 10 L38 18 L26 18 Z" fill="#8a7a9a" stroke="#5a4a6a" stroke-width="1"/>
        <circle cx="28" cy="40" r="4" fill="#a8dcf8" opacity="0.8"/>
        <circle cx="36" cy="44" r="3" fill="#78c8f0" opacity="0.8"/>
        <path d="M50 18 L56 12 L58 18 L52 24 Z" fill="#90d8a0" stroke="#4a8860" stroke-width="1"/>
      </svg>`,
    flask_draught: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M24 10 L40 10 L38 18 L42 46 C43 52 39 56 32 56 C25 56 21 52 22 46 L26 18 Z" fill="#8fd0e8" stroke="#2e6888" stroke-width="1.5"/>
        <rect x="23" y="7" width="18" height="5" rx="2" fill="#b8e4f4" stroke="#4a88a8" stroke-width="1"/>
        <path d="M25 42 L27 24 L37 24 L39 42 C40 47 37 51 32 51 C27 51 24 47 25 42 Z" fill="#5ac0a0"/>
        <path d="M29 30 L31 34 L29 38 L33 38 L31 44" fill="none" stroke="#d8fff0" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`,
    flask_siphon: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="24" cy="36" r="10" fill="#8ac8e8" stroke="#2e6888" stroke-width="1.5"/>
        <circle cx="44" cy="28" r="8" fill="#a0d8f0" stroke="#3a78a0" stroke-width="1.5"/>
        <path d="M32 32 C38 20 46 18 52 14" fill="none" stroke="#7ab8d8" stroke-width="3" stroke-linecap="round"/>
        <path d="M34 38 C40 44 48 46 54 50" fill="none" stroke="#6aaac8" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M16 24 L20 18 L24 24" fill="#9ad8f0"/>
        <circle cx="24" cy="36" r="4" fill="#c8ecff" opacity="0.7"/>
      </svg>`,
    crown_page: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <ellipse cx="32" cy="22" rx="8" ry="9" fill="#ecdcc8" stroke="#8a7050" stroke-width="1.2"/>
        <path d="M24 30 L20 52 L44 52 L40 30 Z" fill="#d8b060" stroke="#8a6820" stroke-width="1.5"/>
        <path d="M24 14 L28 8 L32 14 L36 8 L40 14 L38 20 L26 20 Z" fill="#f0cc60" stroke="#a08028" stroke-width="1"/>
        <path d="M28 38 L32 34 L36 38 L32 46 Z" fill="#fff0c0"/>
      </svg>`,
    crown_knight: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M20 52 L20 28 L32 18 L44 28 L44 52 Z" fill="#d4a848" stroke="#7a5a18" stroke-width="1.5"/>
        <path d="M32 10 L38 18 L32 16 L26 18 Z" fill="#f0d070" stroke="#8a6820" stroke-width="1"/>
        <ellipse cx="32" cy="28" rx="6" ry="7" fill="#ecdcc8" stroke="#8a7050" stroke-width="1"/>
        <path d="M32 34 L32 48 M26 42 L38 42" stroke="#fff0c0" stroke-width="2" stroke-linecap="round"/>
        <path d="M44 30 L54 24 L56 28 L46 38" fill="#b89030" stroke="#7a5a18" stroke-width="1"/>
      </svg>`,
    crown_duchess: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M18 52 C18 40 22 32 32 28 C42 32 46 40 46 52 Z" fill="#dcb858" stroke="#8a6820" stroke-width="1.5"/>
        <ellipse cx="32" cy="22" rx="8" ry="9" fill="#ecdcc8" stroke="#8a7050" stroke-width="1.2"/>
        <path d="M22 16 L26 6 L32 14 L38 6 L42 16 L40 22 L24 22 Z" fill="#f0cc60" stroke="#a08028" stroke-width="1"/>
        <circle cx="32" cy="10" r="2" fill="#fff4c0"/>
        <path d="M26 36 Q32 42 38 36" fill="none" stroke="#fff0c0" stroke-width="1.5"/>
        <path d="M32 40 L32 50" stroke="#fff0c0" stroke-width="1.5"/>
      </svg>`,
    crown_monarch: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M16 54 L16 30 L32 20 L48 30 L48 54 Z" fill="#d4a030" stroke="#7a5810" stroke-width="1.5"/>
        <path d="M20 24 L24 10 L32 20 L40 10 L44 24" fill="#f4d060" stroke="#a07820" stroke-width="1.2"/>
        <circle cx="24" cy="12" r="2" fill="#ff6a4a"/><circle cx="32" cy="18" r="2" fill="#ff6a4a"/><circle cx="40" cy="12" r="2" fill="#ff6a4a"/>
        <path d="M26 36 L32 30 L38 36 L38 48 L26 48 Z" fill="#ffe8a0" stroke="#a08028" stroke-width="1"/>
        <path d="M32 24 L32 54" stroke="#fff4c8" stroke-width="1.5"/>
        <path d="M12 34 L52 34" stroke="#b08828" stroke-width="1" opacity="0.5"/>
      </svg>`,
    crown_decree: `
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M18 14 L46 14 L46 50 L18 50 Z" fill="#f0dea8" stroke="#8a7030" stroke-width="1.5"/>
        <path d="M18 14 L24 8 L52 8 L52 44 L46 50 L46 14 Z" fill="#e8d090" stroke="#8a7030" stroke-width="1"/>
        <path d="M24 24 L40 24 M24 30 L40 30 M24 36 L34 36" stroke="#8a6830" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M36 38 L44 34 L48 42 L40 46 Z" fill="#d4a848" stroke="#8a6020" stroke-width="1"/>
        <circle cx="32" cy="10" r="4" fill="#f4cc60" stroke="#a08020" stroke-width="1"/>
      </svg>`,
  };

  return artMap[card.defId] || artMap[card.id] || fallbackArt(card);
}

function fallbackArt(card) {
  const suitInfo = SUIT_INFO[card.suit] || { color: '#999' };
  return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="20" fill="${suitInfo.color}" opacity="0.4" />
    <text x="32" y="38" font-size="20" text-anchor="middle" fill="#4a2a10" font-family="Georgia,serif">${escapeHtml((card.name || '?')[0])}</text>
  </svg>`;
}
