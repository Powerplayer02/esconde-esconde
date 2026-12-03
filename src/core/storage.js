import { DEFAULT_CUSTOM } from '../config/balance.js';
const KEY = 'esconde-esconde-v1';
const defaults = () => ({ xp: 0, rounds: 0, wins: 0, tutorialDone: false, skin: 'mint', custom: { ...DEFAULT_CUSTOM }, settings: { sound: true, subtitles: true, reduceMotion: false, colorblind: false, touchControls: 'auto', uiScale: 100, touchSensitivity: 1, effects: true }, bindings: {} });
export function loadProfile() {
  try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'), d = defaults(); return { ...d, ...p, settings: { ...d.settings, ...p.settings }, custom: { ...d.custom, ...p.custom }, bindings: p.bindings || {} }; } catch { return defaults(); }
}
export function saveProfile(profile) { try { localStorage.setItem(KEY, JSON.stringify(profile)); return true; } catch { return false; } }
export const SKINS = [
  { id: 'mint', name: 'Menta', color: '#9ce9cb', xp: 0 },
  { id: 'coral', name: 'Coral', color: '#ff9a87', xp: 150 },
  { id: 'lilac', name: 'Lilás', color: '#c5afff', xp: 400 },
  { id: 'sun', name: 'Solar', color: '#f4cd79', xp: 800 },
];
