/**
 * effects.js - Visual effects: floating numbers, ash particles, sparks, screen shake.
 * Uses DOM elements and CSS animations (no external assets).
 */

export function floatText(text, x, y, kind = 'damage', opts = {}) {
  const el = document.createElement('div');
  el.className = `float-num ${kind}${opts.sticky ? ' sticky' : ''}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  if (opts.sticky) {
    el.style.animation = 'none';
    el.style.opacity = '1';
    el.style.transform = 'translate(-50%, -80%) scale(1.1)';
  }
  document.body.appendChild(el);
  if (!opts.sticky) setTimeout(() => el.remove(), 1000);
  return el;
}

export function burstAsh(x, y, count = 10) {
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'ash-particle';
    const size = 4 + Math.random() * 6;
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.left = `${x + (Math.random() - 0.5) * 30}px`;
    p.style.top = `${y + (Math.random() - 0.5) * 20}px`;
    const gray = 60 + Math.floor(Math.random() * 60);
    const warm = Math.random() > 0.5;
    p.style.background = warm
      ? `rgb(${gray + 40}, ${Math.max(20, gray - 10)}, ${Math.max(10, gray - 30)})`
      : `rgb(${gray}, ${gray}, ${gray})`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    p.style.setProperty('--dy', `${20 + Math.random() * 80}px`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 180}deg`);
    p.style.animationDuration = `${600 + Math.random() * 500}ms`;
    document.body.appendChild(p);
    setTimeout(() => p.remove(), 1200);
  }
}

export function burstSparks(x, y, count = 12, color = null) {
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.style.left = `${x}px`;
    s.style.top = `${y}px`;
    if (color) {
      s.style.background = color;
      s.style.boxShadow = `0 0 6px ${color}`;
    }
    const angle = Math.random() * Math.PI * 2;
    const dist = 20 + Math.random() * 70;
    s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    s.style.setProperty('--dy', `${Math.sin(angle) * dist - 20}px`);
    s.style.animationDuration = `${500 + Math.random() * 600}ms`;
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1200);
  }
}

export function victorySparks(container) {
  container.innerHTML = '';
  const colors = ['#ffcc6a', '#ff9a3a', '#ffe08a', '#ff6a2a', '#ffd090'];
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('div');
    s.className = 'victory-spark';
    s.style.left = `${5 + Math.random() * 90}%`;
    s.style.bottom = `${-10 + Math.random() * 20}px`;
    s.style.setProperty('--rise', `${200 + Math.random() * 420}px`);
    s.style.setProperty('--drift', `${(Math.random() - 0.5) * 140}px`);
    s.style.setProperty('--dur', `${1400 + Math.random() * 1600}ms`);
    s.style.animationDelay = `${Math.random() * 1200}ms`;
    const c = colors[Math.floor(Math.random() * colors.length)];
    s.style.background = c;
    s.style.boxShadow = `0 0 8px ${c}, 0 0 16px ${c}`;
    const size = 4 + Math.random() * 6;
    s.style.width = `${size}px`;
    s.style.height = `${size}px`;
    container.appendChild(s);
  }
}

export function pulseElement(el, className, duration = 500) {
  if (!el) return;
  el.classList.remove(className);
  // force reflow
  void el.offsetWidth;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), duration);
}

export function screenShake(intensity = 4, duration = 250) {
  const app = document.getElementById('app');
  if (!app) return;
  const start = performance.now();
  function step(now) {
    const t = now - start;
    if (t >= duration) {
      app.style.transform = '';
      return;
    }
    const decay = 1 - t / duration;
    const x = (Math.random() - 0.5) * intensity * decay;
    const y = (Math.random() - 0.5) * intensity * decay;
    app.style.transform = `translate(${x}px, ${y}px)`;
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

export function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function getElementCenter(el) {
  if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function getLaneElement(laneIndex) {
  return document.querySelector(`.lane[data-lane="${laneIndex}"]`);
}

export function getLaneSideElement(laneIndex, owner) {
  return document.querySelector(`.lane[data-lane="${laneIndex}"] .lane-side.${owner === 'player' ? 'player-side' : 'enemy-side'}`);
}

export function getCardInLaneElement(laneIndex, owner) {
  return document.querySelector(`.lane[data-lane="${laneIndex}"] .card.in-lane[data-owner="${owner}"]`);
}
