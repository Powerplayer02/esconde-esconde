export const DEFAULT_BINDINGS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', crouch: 'KeyC', interact: 'KeyE', vault: 'Space', breath: 'KeyB', primary: 'KeyQ', lights: 'KeyF', trap: 'KeyG', context: 'KeyR' };
export const ACTION_NAMES = { up: 'Subir', down: 'Descer', left: 'Esquerda', right: 'Direita', sprint: 'Correr', crouch: 'Agachar', interact: 'Interagir', vault: 'Transpor', breath: 'Prender respiração', primary: 'Distração / Instinto', lights: 'Luzes / Lanterna', trap: 'Armadilha', context: 'Trancar / Empurrar' };
export function keyLabel(code) { return code.replace('Key', '').replace('Digit', '').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'Shift dir.').replace('Space', 'Espaço'); }
export class Input {
  constructor(canvas, bindings = {}) {
    this.bindings = { ...DEFAULT_BINDINGS, ...bindings }; this.keys = new Set(); this.pressed = new Set(); this.touch = new Set(); this.stick = { x: 0, y: 0 }; this.pointer = null; this.active = false; this.crouched = false; this.remapping = null;
    window.addEventListener('keydown', e => {
      if (this.remapping) { e.preventDefault(); const callback = this.remapping; this.remapping = null; callback(e.code); return; }
      if (e.target.matches('input, select, textarea')) return;
      if (this.active && [...Object.values(this.bindings), 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'F3'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code); this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.clear());
    canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') this.pointer = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
    for (const button of document.querySelectorAll('[data-touch]')) {
      button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); const action = button.dataset.touch; this.touch.add(action); this.pressed.add(this.bindings[action]); });
      const release = () => this.touch.delete(button.dataset.touch);
      button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release);
    }
    const joystick = document.querySelector('#joystick');
    const move = e => { const rect = joystick.getBoundingClientRect(), radius = rect.width * 0.34; let x = (e.clientX - rect.left - rect.width / 2) / radius, y = (e.clientY - rect.top - rect.height / 2) / radius; const length = Math.max(1, Math.hypot(x, y)); this.stick = { x: x / length, y: y / length }; joystick.style.setProperty('--jx', `${this.stick.x * radius}px`); joystick.style.setProperty('--jy', `${this.stick.y * radius}px`); };
    joystick.addEventListener('pointerdown', e => { joystick.setPointerCapture(e.pointerId); move(e); });
    joystick.addEventListener('pointermove', e => { if (joystick.hasPointerCapture(e.pointerId)) move(e); });
    const stop = () => { this.stick = { x: 0, y: 0 }; joystick.style.setProperty('--jx', '0px'); joystick.style.setProperty('--jy', '0px'); };
    joystick.addEventListener('pointerup', stop); joystick.addEventListener('pointercancel', stop);
  }
  down(action) { return this.keys.has(this.bindings[action]) || this.touch.has(action); }
  take(code) { const exists = this.pressed.has(code); this.pressed.delete(code); return exists; }
  command() {
    if (this.take(this.bindings.crouch)) this.crouched = !this.crouched;
    let x = (this.down('right') || this.keys.has('ArrowRight') ? 1 : 0) - (this.down('left') || this.keys.has('ArrowLeft') ? 1 : 0) + this.stick.x;
    let y = (this.down('down') || this.keys.has('ArrowDown') ? 1 : 0) - (this.down('up') || this.keys.has('ArrowUp') ? 1 : 0) + this.stick.y;
    const length = Math.max(1, Math.hypot(x, y));
    const command = { x: x / length, y: y / length, sprint: this.down('sprint'), crouch: this.crouched, breath: this.down('breath') };
    for (const action of ['interact', 'vault', 'primary', 'lights', 'trap', 'context']) command[action] = this.take(this.bindings[action]);
    return command;
  }
  clear() { this.keys.clear(); this.pressed.clear(); this.touch.clear(); this.stick = { x: 0, y: 0 }; this.pointer = null; }
}
