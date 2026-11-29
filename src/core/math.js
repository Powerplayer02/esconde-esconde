export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export function randomGenerator(seed = 1) {
  let state = seed >>> 0;
  return () => { state += 0x6D2B79F5; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const choose = (items, random) => items[Math.floor(random() * items.length)];
export function makeActor(id, role, spawn, human = false) {
  return { id, role, originalRole: role, human, ...spawn, angle: 0, radius: 11,
    stamina: 100, breath: 100, fear: 0, noise: 0, hits: 0, captured: false,
    hiding: null, action: null, invulnerable: 0, warning: 0, warningTarget: null,
    exhaustion: 0, gasp: 0, stunned: 0, regenWait: 0, sprintLeft: 0,
    cooldowns: { sprint: 0, instinct: 0, distraction: 0, lights: 0, trap: 0, vault: 0 },
    charges: { distraction: 3, trap: 2 }, moving: false, sprinting: false, crouched: false,
    holdingBreath: false, flashlight: false, revealed: 0, footTimer: 0, breathTimer: 0,
    state: 'Patrulhar', path: [], goal: null, memory: null, decision: 0, seenFor: 0,
    survived: 0, score: 0, escapes: 0, objectives: 0, distractions: 0, tags: 0,
    lastThreat: 0, lastNoiseId: 0, hideTime: 0, lockTarget: null, lastHiddenId: null,
  };
}
