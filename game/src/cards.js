/**
 * cards.js - Card definitions and helpers.
 * Suits: torch (aggressive), ward (defensive), flask (tricks/heal), crown (scaling).
 * Kinds: unit, spell.
 */

export const SUITS = ['torch', 'ward', 'flask', 'crown'];

export const SUIT_INFO = {
  torch: { name: 'Torch', color: '#e86a3a', icon: 'flame', label: 'Aggressive' },
  ward:  { name: 'Ward',  color: '#6fb07a', icon: 'shield', label: 'Defensive' },
  flask: { name: 'Flask', color: '#6ab8d8', icon: 'drop',   label: 'Tricks/Heal' },
  crown: { name: 'Crown', color: '#e8c45a', icon: 'crown',  label: 'Scaling' },
};

// Card definitions. "id" is stable. "kind" is unit|spell.
// Units: cost, atk, vig, suit, text
// Spells: cost, suit, text, effect
export const CARD_DEFS = [
  // TORCH (aggressive)
  { id: 'torch_spark',   kind: 'unit',  suit: 'torch', cost: 1, atk: 2, vig: 1, name: 'Ember Spark',    text: 'Quick flame. Cheap pressure.' },
  { id: 'torch_runner',  kind: 'unit',  suit: 'torch', cost: 2, atk: 3, vig: 2, name: 'Blazewind Runner', text: 'Fast striker for open lanes.' },
  { id: 'torch_blade',   kind: 'unit',  suit: 'torch', cost: 3, atk: 4, vig: 2, name: 'Cinder Blade',   text: 'Hits hard, but fragile.' },
  { id: 'torch_ogre',    kind: 'unit',  suit: 'torch', cost: 4, atk: 5, vig: 4, name: 'Ashen Ogre',     text: 'Heavy hitter that threats court.' },
  { id: 'torch_surge',   kind: 'spell', suit: 'torch', cost: 2, atk: 0, vig: 0, name: 'Flare Surge',    text: 'Deal 2 damage to a unit or court.', spell: 'flare' },

  // WARD (defensive)
  { id: 'ward_acolyte',  kind: 'unit',  suit: 'ward',  cost: 1, atk: 1, vig: 3, name: 'Temple Acolyte', text: 'Sturdy blocker for early turns.' },
  { id: 'ward_sentinel', kind: 'unit',  suit: 'ward',  cost: 2, atk: 2, vig: 4, name: 'Gate Sentinel',  text: 'Reliable wall that holds a lane.' },
  { id: 'ward_bulwark',  kind: 'unit',  suit: 'ward',  cost: 3, atk: 2, vig: 6, name: 'Stone Bulwark',  text: 'Hard to burn down.' },
  { id: 'ward_guardian', kind: 'unit',  suit: 'ward',  cost: 4, atk: 3, vig: 7, name: 'Sanctum Guardian', text: 'A towering defender.' },
  { id: 'ward_mend',     kind: 'spell', suit: 'ward',  cost: 2, atk: 0, vig: 0, name: 'Mending Ash',    text: 'Restore 3 vigour to a friendly unit.', spell: 'mend' },

  // FLASK (tricks/heal)
  { id: 'flask_imp',     kind: 'unit',  suit: 'flask', cost: 1, atk: 1, vig: 2, name: 'Cinder Imp',     text: 'Small body, handy with brews.' },
  { id: 'flask_brewer',  kind: 'unit',  suit: 'flask', cost: 2, atk: 2, vig: 3, name: 'Vial Brewer',    text: 'Balanced unit with grit.' },
  { id: 'flask_alch',    kind: 'unit',  suit: 'flask', cost: 3, atk: 3, vig: 4, name: 'Flame Alchemist',text: 'Solid midrange with utility.' },
  { id: 'flask_draught', kind: 'spell', suit: 'flask', cost: 1, atk: 0, vig: 0, name: 'Healing Draught',text: 'Restore 3 Flames to your court.', spell: 'draught' },
  { id: 'flask_siphon',  kind: 'spell', suit: 'flask', cost: 3, atk: 0, vig: 0, name: 'Smoke Siphon',   text: 'Deal 1 damage to all enemy units.', spell: 'siphon' },

  // CROWN (scaling)
  { id: 'crown_page',    kind: 'unit',  suit: 'crown', cost: 1, atk: 1, vig: 1, name: 'Court Page',     text: 'Humble start. Grows with Crown.' },
  { id: 'crown_knight',  kind: 'unit',  suit: 'crown', cost: 2, atk: 2, vig: 2, name: 'Ember Knight',   text: 'Loyal fighter that scales well.' },
  { id: 'crown_duchess', kind: 'unit',  suit: 'crown', cost: 3, atk: 3, vig: 3, name: 'Dusk Duchess',   text: 'Elegant force that snowballs.' },
  { id: 'crown_monarch', kind: 'unit',  suit: 'crown', cost: 5, atk: 5, vig: 5, name: 'Cinder Monarch', text: 'Royal finisher. Dominates late.' },
  { id: 'crown_decree',  kind: 'spell', suit: 'crown', cost: 2, atk: 0, vig: 0, name: 'Royal Decree',   text: 'Give a friendly unit +2/+2.', spell: 'decree' },
];

// Build a full deck (20 cards) as a list of def IDs. Balanced mix.
export const DECK_RECIPE = [
  'torch_spark', 'torch_spark',
  'torch_runner', 'torch_runner',
  'torch_blade',
  'torch_ogre',
  'torch_surge',
  'ward_acolyte', 'ward_acolyte',
  'ward_sentinel',
  'ward_bulwark',
  'ward_guardian',
  'ward_mend',
  'flask_imp',
  'flask_brewer',
  'flask_alch',
  'flask_draught',
  'crown_page',
  'crown_knight',
  'crown_duchess',
];

export function getDef(id) {
  return CARD_DEFS.find(c => c.id === id);
}

export function makeCardInstance(defId, instanceId) {
  const def = getDef(defId);
  if (!def) throw new Error(`Unknown card def: ${defId}`);
  return {
    uid: instanceId,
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
  };
}

export function buildDeck(owner) {
  return DECK_RECIPE.map((id, i) => makeCardInstance(id, `${owner}-${id}-${i}`));
}

export function cardLabel(card) {
  if (card.kind === 'spell') return `${card.name} (${card.cost} Ember, ${SUIT_INFO[card.suit].name} Spell)`;
  return `${card.name} (${card.cost} Ember, ${card.atk}/${card.vig} ${SUIT_INFO[card.suit].name})`;
}
