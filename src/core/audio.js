export class AudioSystem {
  constructor() { this.enabled = true; this.context = null; this.last = new Map(); this.voices = 0; }
  unlock() {
    try {
      this.context ||= new (window.AudioContext || window.webkitAudioContext)(); this.context.resume();
      if (!this.master) {
        this.master = this.context.createGain(); this.master.gain.value = .6; this.master.connect(this.context.destination);
        this.ambient = this.context.createGain(); this.ambient.gain.value = 0; this.ambient.connect(this.master);
        this.tension = this.context.createGain(); this.tension.gain.value = 0; this.tension.connect(this.master);
        for (const [frequency, output] of [[48, this.ambient], [72, this.tension]]) { const oscillator = this.context.createOscillator(); oscillator.frequency.value = frequency; oscillator.type = 'sine'; oscillator.connect(output); oscillator.start(); }
      }
    } catch { /* Navegadores sem áudio ainda permitem jogar. */ }
  }
  update(game) {
    if (!this.master) return;
    const now = this.context.currentTime, p = game?.player;
    this.master.gain.setTargetAtTime(this.enabled ? .6 : 0, now, .08);
    const danger = p && game.seekers().some(a => a.id !== p.id && Math.hypot(a.x - p.x, a.y - p.y) < 320 && game.map.lineOfSight(p, a));
    this.ambient.gain.setTargetAtTime(p && !p.hiding ? .025 : 0, now, .13);
    this.tension.gain.setTargetAtTime(danger ? .045 : 0, now, .2);
  }
  play(kind, intensity = 1, spatial = null) {
    if (!this.enabled || !this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (this.voices >= 12 || now - (this.last.get(kind) ?? -100) < 0.09) return;
    this.last.set(kind, now);
    const presets = { step: [110, 0.045, 'triangle'], noise: [270, 0.18, 'sine'], heartbeat: [65, 0.14, 'sine'], warning: [660, 0.16, 'square'], tag: [170, 0.3, 'sawtooth'], hide: [340, 0.12, 'sine'], objective: [880, 0.25, 'triangle'], win: [740, 0.45, 'sine'], lose: [145, 0.5, 'triangle'], instinct: [400, 0.35, 'sine'], trap: [210, 0.2, 'square'] };
    const [freq, length, wave] = presets[kind] || presets.noise;
    const oscillator = this.context.createOscillator(), gain = this.context.createGain();
    oscillator.type = wave; oscillator.frequency.setValueAtTime(freq, now); oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.55), now + length);
    gain.gain.setValueAtTime(0.045 * Math.min(1, intensity), now); gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
    oscillator.connect(gain);
    let panner;
    if (spatial && Number.isFinite(spatial.angle)) {
      panner = this.context.createPanner(); panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse'; panner.refDistance = 1; panner.maxDistance = 16;
      panner.positionX.value = Math.sin(spatial.angle) * 2; panner.positionZ.value = -Math.cos(spatial.angle) * 2;
      gain.connect(panner); panner.connect(this.master || this.context.destination);
    } else gain.connect(this.master || this.context.destination);
    this.voices++; oscillator.onended = () => { this.voices--; oscillator.disconnect(); gain.disconnect(); panner?.disconnect(); };
    oscillator.start(now); oscillator.stop(now + length);
  }
}
