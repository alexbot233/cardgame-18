/**
 * input.js - Mouse and keyboard input wiring.
 * Emits intent callbacks; does not mutate game rules directly.
 */

export function bindInput(handlers) {
  // Mouse: hand cards and lanes
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn) {
      // buttons handled by explicit listeners below
      return;
    }
    const cardEl = e.target.closest('.card.in-hand[data-owner="player"]');
    if (cardEl) {
      const idx = Number(cardEl.dataset.handIndex);
      if (!Number.isNaN(idx)) handlers.onSelectHand(idx);
      return;
    }
    const laneEl = e.target.closest('.lane');
    if (laneEl) {
      // Allow clicking any lane when a card is selected; handler will validate.
      const lane = Number(laneEl.dataset.lane);
      if (!Number.isNaN(lane)) handlers.onSelectLane(lane);
      return;
    }
  });

  // Buttons
  const bindBtn = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };
  bindBtn('btn-start', () => handlers.onStart());
  bindBtn('btn-play', () => handlers.onConfirmPlay());
  bindBtn('btn-end', () => handlers.onEndTurn());
  bindBtn('btn-cancel', () => handlers.onCancel());
  bindBtn('btn-again', () => handlers.onRestart());
  bindBtn('btn-restart', () => handlers.onRestart());

  // Keyboard
  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;

    if (e.key >= '1' && e.key <= '5') {
      e.preventDefault();
      handlers.onSelectHand(Number(e.key) - 1);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      // Avoid double-triggering when a button is focused.
      if (tag === 'button') return;
      e.preventDefault();
      handlers.onConfirmPlay();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      handlers.onCancel();
      return;
    }
    if (e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      handlers.onEndTurn();
      return;
    }
  });
}
