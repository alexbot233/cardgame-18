/**
 * ai.js - Opponent decision making.
 * The AI evaluates plays by a simple heuristic score: damage, board control,
 * synergy, and survival. It telegraphs its chosen card before playing.
 */

import { availableLaneIndexesForCard, getBoardSuitCounts } from './rules.js';

export function chooseAiAction(state) {
  const side = state.enemy;
  const legal = [];
  for (let hi = 0; hi < side.hand.length; hi++) {
    const card = side.hand[hi];
    const lanes = availableLaneIndexesForCard(state, side, card);
    for (const laneIndex of lanes) {
      legal.push({ handIndex: hi, laneIndex, card, score: scorePlay(state, hi, laneIndex) });
    }
  }
  if (legal.length === 0) return null;
  legal.sort((a, b) => b.score - a.score || a.card.cost - b.card.cost);
  // Pick among near-top choices with slight randomness for variety.
  const topScore = legal[0].score;
  const top = legal.filter(m => m.score >= topScore - 2);
  return top[Math.floor(state.rng() * top.length)];
}

function scorePlay(state, handIndex, laneIndex) {
  const side = state.enemy;
  const card = side.hand[handIndex];
  const lane = state.lanes[laneIndex];
  const playerUnit = lane.playerUnit;
  const enemyUnit = lane.enemyUnit;
  let score = 0;

  // prefer spending mana efficiently
  score += card.cost * 1.2;

  if (card.kind === 'unit') {
    score += card.atk * 2 + card.vig * 1.2;

    if (!playerUnit) {
      // open lane: pressure face
      score += card.atk * 2.5;
      if (card.suit === 'torch') score += 2;
    } else {
      const kills = card.atk >= playerUnit.vig;
      const survives = card.vig > playerUnit.atk;
      const tradeFavorable = kills && survives;
      if (kills) score += 4 + playerUnit.atk;
      if (survives) score += 2;
      if (tradeFavorable) score += 3;
      // block big threats
      if (playerUnit.atk >= 4 && !enemyUnit) score += playerUnit.atk * 1.5;
      if (card.suit === 'ward' && playerUnit.atk >= 3) score += 3;
    }

    // synergy considerations
    const counts = getBoardSuitCounts(state, 'enemy');
    const newCount = (counts[card.suit] || 0) + 1;
    if (newCount >= 2) {
      score += 3;
      if (card.suit === 'flask' && state.enemy.flames < 20) score += 2;
      if (card.suit === 'torch') score += 2;
      if (card.suit === 'crown') score += 2.5;
      if (card.suit === 'ward') score += 1.5;
    } else if (counts[card.suit] === 0) {
      score += 0.4; // starting a pair
    }

    if (card.cost >= 4 && state.enemy.hand.length <= 2) score -= 1;
  }

  if (card.kind === 'spell') {
    if (card.spell === 'flare') {
      if (playerUnit) {
        score += 3;
        if (playerUnit.vig <= 2) score += 4 + playerUnit.atk; // kill
        if (playerUnit.atk >= 4) score += 2;
        if (playerUnit.suit === 'crown') score += 2; // stop scaling
      } else {
        score += 4;
        if (state.player.flames <= 5) score += 5; // lethal push
      }
    } else if (card.spell === 'mend') {
      if (enemyUnit) {
        const missing = enemyUnit.maxVig - enemyUnit.vig;
        score += Math.min(3, missing) * 1.5;
        if (playerUnit && playerUnit.atk >= 2 && enemyUnit.vig <= playerUnit.atk) score += 5; // save unit
        if (enemyUnit.atk >= 3) score += 2;
      } else {
        score -= 100;
      }
    } else if (card.spell === 'draught') {
      const missing = state.enemy.maxFlames - state.enemy.flames;
      score += Math.min(3, missing) * 2;
      if (state.enemy.flames <= 8) score += 4;
      if (missing <= 0) score -= 10;
    } else if (card.spell === 'siphon') {
      const enemyUnits = state.lanes.map(l => l.playerUnit).filter(Boolean);
      if (enemyUnits.length === 0) score -= 20;
      else {
        score += enemyUnits.length * 2;
        for (const u of enemyUnits) {
          if (u.vig <= 1) score += 3 + u.atk;
        }
      }
    } else if (card.spell === 'decree') {
      if (enemyUnit) {
        score += 5 + enemyUnit.atk;
        if (!playerUnit) score += 3;
        else score += 2;
        if (enemyUnit.suit === 'crown') score += 1;
      } else {
        score -= 100;
      }
    }
  }

  // slight center preference when board empty
  if (card.kind === 'unit') {
    const emptyLanes = state.lanes.filter(l => !l.enemyUnit).length;
    if (emptyLanes === 3 && laneIndex === 1) score += 0.5;
  }

  return score;
}

export function describeAiIntent(action) {
  if (!action) return 'The Ashen Court hesitates...';
  const { card, laneIndex } = action;
  if (card.kind === 'spell') return `The Ashen Court prepares ${card.name}...`;
  return `The Ashen Court prepares ${card.name} for Lane ${laneIndex + 1}...`;
}
