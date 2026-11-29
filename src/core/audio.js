export class AudioSystem {
  constructor() { this.enabled = true; this.context = null; this.last = new Map(); }
  unlock() { try { this.context ||= new (window.AudioContext || window.webkitAudioContext)(); this.context.resume(); } catch { /* Navegadores sem áudio ainda permitem jogar. */ } }
  play(kind, intensity = 1) {
    if (!this.enabled || !this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (now - (this.last.get(kind) ?? -100) < 0.09) return;
    this.last.set(kind, now);
    const presets = { step: [110, 0.045, 'triangle'], noise: [270, 0.18, 'sine'], heartbeat: [65, 0.14, 'sine'], warning: [660, 0.16, 'square'], tag: [170, 0.3, 'sawtooth'], hide: [340, 0.12, 'sine'], objective: [880, 0.25, 'triangle'], win: [740, 0.45, 'sine'], lose: [145, 0.5, 'triangle'], instinct: [400, 0.35, 'sine'], trap: [210, 0.2, 'square'] };
    const [freq, length, wave] = presets[kind] || presets.noise;
    const oscillator = this.context.createOscillator(), gain = this.context.createGain();
    oscillator.type = wave; oscillator.frequency.setValueAtTime(freq, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.55), now + length);
    gain.gain.setValueAtTime(0.045 * Math.min(1, intensity), now); gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    oscillator.connect(gain); gain.connect(this.context.destination); oscillator.start(now); oscillator.stop(now + length);
  }
}
