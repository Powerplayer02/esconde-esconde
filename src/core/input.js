export const DEFAULT_BINDINGS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', crouch: 'KeyC', interact: 'KeyE', vault: 'Space', breath: 'KeyB', primary: 'KeyQ', lights: 'KeyF', trap: 'KeyG', context: 'KeyR' };
export const ACTION_NAMES = { up: 'Subir', down: 'Descer', left: 'Esquerda', right: 'Direita', sprint: 'Correr', crouch: 'Agachar', interact: 'Interagir', vault: 'Transpor', breath: 'Prender respiração', primary: 'Distração / Instinto', lights: 'Luzes / Lanterna', trap: 'Armadilha', context: 'Trancar / Empurrar' };
export function keyLabel(code) { return code.replace('Key', '').replace('Digit', '').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'Shift dir.').replace('Space', 'Espaço'); }
export class Input {
  constructor(canvas, bindings = {}) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings };
    this.keys = new Set(); this.pressed = new Set(); this.touch = new Set(); this.touchPointers = new Map();
    this.stick = { x: 0, y: 0 }; this.aim = null; this.pointer = null;
    this.active = false; this.crouched = false; this.remapping = null;
    this.touchMode = 'auto'; this.touchDetected = false;
    this.coarsePointer = window.matchMedia('(any-pointer: coarse)');
    this.coarsePointer.addEventListener('change', () => this.refreshTouchMode());
    window.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' && this.touchMode === 'auto' && !this.touchDetected) {
        this.touchDetected = true; this.refreshTouchMode();
      }
    }, { passive: true });
    window.addEventListener('keydown', event => {
      if (this.remapping) { event.preventDefault(); const callback = this.remapping; this.remapping = null; callback(event.code); return; }
      if (event.target.matches('input, select, textarea')) return;
      if (this.active && [...Object.values(this.bindings), 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F3'].includes(event.code)) event.preventDefault();
      if (!this.keys.has(event.code)) this.pressed.add(event.code);
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.clear());
    canvas.addEventListener('pointermove', event => {
      if (event.pointerType !== 'touch') this.pointer = { x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
    for (const button of document.querySelectorAll('[data-touch]')) {
      button.addEventListener('pointerdown', event => {
        if (!this.active || button.disabled) return;
        event.preventDefault(); button.setPointerCapture(event.pointerId);
        const action = button.dataset.touch;
        if (!this.touch.has(action)) this.pressed.add(this.bindings[action]);
        this.touchPointers.set(event.pointerId, action); this.touch.add(action); button.classList.add('is-down');
      });
      const release = event => {
        const action = this.touchPointers.get(event.pointerId); this.touchPointers.delete(event.pointerId);
        if (![...this.touchPointers.values()].includes(action)) this.touch.delete(action);
        if (!this.touch.has(button.dataset.touch)) button.classList.remove('is-down');
      };
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(event, release);
    }
    this.bindStick(document.querySelector('#joystick'), false);
    this.bindStick(document.querySelector('#aim-pad'), true);
    this.refreshTouchMode();
  }
  setTouchMode(mode = 'auto') {
    this.touchMode = ['auto', 'touch', 'keyboard'].includes(mode) ? mode : 'auto';
    this.refreshTouchMode();
  }
  refreshTouchMode() {
    this.touchEnabled = this.touchMode === 'touch' || this.touchMode === 'auto' && (this.coarsePointer.matches || this.touchDetected);
    document.body.classList.toggle('touch-mode', this.touchEnabled);
  }
  bindStick(element, aiming) {
    if (!element) return;
    let pointerId = null;
    const reset = () => {
      pointerId = null; element.style.setProperty('--jx', '0px'); element.style.setProperty('--jy', '0px');
      element.classList.remove('is-down');
      if (aiming) this.aim = null; else this.stick = { x: 0, y: 0 };
    };
    const move = event => {
      const rect = element.getBoundingClientRect(), radius = rect.width * .32;
      let x = (event.clientX - rect.left - rect.width / 2) / radius * (this.sensitivity || 1);
      let y = (event.clientY - rect.top - rect.height / 2) / radius * (this.sensitivity || 1);
      const length = Math.max(1, Math.hypot(x, y)); x /= length; y /= length;
      if (Math.hypot(x, y) < .12) { x = 0; y = 0; }
      element.style.setProperty('--jx', x * radius + 'px'); element.style.setProperty('--jy', y * radius + 'px');
      if (aiming) { this.aim = x || y ? Math.atan2(y, x) : null; this.pointer = null; }
      else this.stick = { x, y };
    };
    element.addEventListener('pointerdown', event => {
      if (!this.active || pointerId !== null) return;
      event.preventDefault(); pointerId = event.pointerId; element.setPointerCapture(pointerId);
      element.classList.add('is-down'); move(event);
    });
    element.addEventListener('pointermove', event => { if (event.pointerId === pointerId) move(event); });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(event, e => { if (e.pointerId === pointerId) reset(); });
    (this.resetSticks ||= []).push(reset);
  }
  down(action) { return this.keys.has(this.bindings[action]) || this.touch.has(action); }
  take(code) { const exists = this.pressed.has(code); this.pressed.delete(code); return exists; }
  command() {
    if (this.take(this.bindings.crouch)) {
      this.crouched = !this.crouched;
      const button = document.querySelector('[data-touch="crouch"]');
      button.classList.toggle('is-active', this.crouched); button.setAttribute('aria-pressed', String(this.crouched));
    }
    const x = (this.down('right') || this.keys.has('ArrowRight') ? 1 : 0) - (this.down('left') || this.keys.has('ArrowLeft') ? 1 : 0) + this.stick.x;
    const y = (this.down('down') || this.keys.has('ArrowDown') ? 1 : 0) - (this.down('up') || this.keys.has('ArrowUp') ? 1 : 0) + this.stick.y;
    const length = Math.max(1, Math.hypot(x, y));
    const command = { x: x / length, y: y / length, sprint: this.down('sprint'), crouch: this.crouched, breath: this.down('breath') };
    if (this.aim !== null) command.angle = this.aim;
    for (const action of ['interact', 'vault', 'primary', 'lights', 'trap', 'context']) command[action] = this.take(this.bindings[action]);
    return command;
  }
  clear() {
    this.keys.clear(); this.pressed.clear(); this.touch.clear(); this.touchPointers.clear(); this.pointer = null;
    for (const reset of this.resetSticks || []) reset();
    for (const button of document.querySelectorAll('[data-touch]')) button.classList.remove('is-down');
    const crouch = document.querySelector('[data-touch="crouch"]');
    crouch.classList.toggle('is-active', this.crouched); crouch.setAttribute('aria-pressed', String(this.crouched));
  }
}
