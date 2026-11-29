import { BALANCE as B, DIFFICULTIES, MODES, MODE_BOTS, DEFAULT_CUSTOM } from '../config/balance.js';
import { GameMap } from '../world/map.js';
import { clamp, distance, angleDelta, randomGenerator, choose, makeActor } from './math.js';
import { botCommand } from '../ai/bots.js';

export class Game {
  constructor(mapData, options = {}) {
    this.options = { mode: 'classic', role: 'hider', difficulty: 'normal', seed: Date.now(), ...options };
    this.options.bots ??= MODE_BOTS[this.options.mode];
    this.mode = MODES[this.options.mode]; this.custom = { ...DEFAULT_CUSTOM, ...options.custom };
    this.random = randomGenerator(this.options.seed); this.difficulty = DIFFICULTIES[this.options.difficulty];
    this.map = new GameMap(mapData, this.options.mode === 'lightning', this.options.mode === 'custom' ? this.custom.hideouts : 30);
    this.phase = 'preparation'; this.prepLeft = this.mode.preparation;
    this.duration = this.options.mode === 'custom' ? this.custom.duration : this.mode.duration;
    this.remaining = this.duration; this.elapsed = 0; this.tick = 0; this.events = []; this.noises = []; this.footprints = []; this.traps = []; this.particles = [];
    this.result = null; this.noiseId = 0; this.nextTrapId = 0;
    this.abilities = this.options.mode !== 'custom' || this.custom.abilities;
    this.speedScale = this.options.mode === 'custom' ? this.custom.speed / 100 : 1;
    this.staminaMax = this.options.mode === 'custom' ? this.custom.stamina : B.stamina;
    this.cooldownScale = this.options.mode === 'lightning' ? 0.65 : 1;
    const count = clamp(Number(this.options.bots) + 1, 3, 10), seekCount = this.options.mode === 'custom' ? Math.min(this.custom.seekers, count - 1) : 1;
    const isLast = this.options.mode === 'last', roles = [];
    roles.push(isLast ? 'hider' : this.options.role);
    let seekersLeft = seekCount - (roles[0] === 'seeker' ? 1 : 0);
    for (let i = 1; i < count; i++) { roles.push(!isLast && seekersLeft-- > 0 ? 'seeker' : 'hider'); }
    // O procurador nasce longe da maioria dos esconderijos, com saídas em ambos os lados.
    let hiderIndex = 0;
    this.actors = roles.map((role, i) => {
      const spawn = role === 'seeker' ? this.map.spawns[0] : this.map.spawns[1 + hiderIndex++ % (this.map.spawns.length - 1)];
      const actor = makeActor(i, role, this.map.nearestFree(spawn), i === 0);
      actor.stamina = this.staminaMax; return actor;
    });
    this.player = this.actors[0]; this.initialHiders = this.actors.filter(a => a.role === 'hider').length;
    this.tutorial = options.tutorial ? { step: 0, start: { x: this.player.x, y: this.player.y }, completed: false } : null;
  }
  emit(type, text, actor = null, extra = {}) { this.events.push({ type, text, actorId: actor?.id, ...extra }); }
  drainEvents() { const events = this.events; this.events = []; return events; }
  hiders() { return this.actors.filter(a => a.role === 'hider' && !a.captured); }
  seekers() { return this.actors.filter(a => a.role === 'seeker' && !a.captured); }
  activeObjective() { return this.map.objectives.find(o => !o.complete); }
  visible(observer, target) {
    if (target.captured || observer.id === target.id || (observer.role === 'seeker' && this.phase === 'preparation') || !this.map.lineOfSight(observer, target)) return false;
    const d = distance(observer, target);
    if (observer.role === 'hider') return d < B.tile * (target.flashlight ? 15 : 10);
    if (target.hiding) return false;
    const blackedOut = this.map.blackouts[this.map.sector(target)] > 0;
    const range = B.tile * (observer.flashlight ? B.flashlightRange : B.visionRange) * (blackedOut && !observer.flashlight ? 0.5 : 1);
    const cone = observer.flashlight ? B.flashlightAngle : B.visionAngle;
    return (d < B.tile * B.peripheralRange && target.moving) || (d < range && Math.abs(angleDelta(Math.atan2(target.y - observer.y, target.x - observer.x), observer.angle)) < cone / 2);
  }
  canReveal(observer, target) { return target.revealed > 0 && !target.hiding?.perfect && distance(observer, target) < B.instinctRange * B.tile; }
  noise(actor, intensity, label, position = actor) {
    const event = { id: ++this.noiseId, x: position.x, y: position.y, intensity, radius: intensity * B.tile * 11, life: B.noiseDuration, actorId: actor.id, label };
    this.noises.push(event); actor.noise = Math.max(actor.noise, intensity);
    if (actor.human) this.emit('noise', label, actor, { intensity });
    if (actor.role === 'seeker' && this.player.role === 'hider' && distance(this.player, event) < event.radius) this.emit('heard', label, this.player, { angle: Math.atan2(event.y - this.player.y, event.x - this.player.x), intensity });
    for (const seeker of this.seekers()) {
      if (seeker.id !== actor.id && distance(seeker, event) <= event.radius) {
        // O erro cresce com a distância. Guardamos uma estimativa, nunca a entidade oculta.
        const error = this.difficulty.noiseError + distance(seeker, event) * 0.12;
        const angle = this.random() * Math.PI * 2, offset = this.random() * error;
        seeker.memory = { x: event.x + Math.cos(angle) * offset, y: event.y + Math.sin(angle) * offset, until: this.elapsed + 8, source: 'noise' };
        seeker.lastNoiseId = event.id;
        if (seeker.human) this.emit('heard', label, seeker, { angle: Math.atan2(event.y - seeker.y, event.x - seeker.x), intensity });
      }
    }
  }
  startAction(actor, kind, target, duration, label) {
    if (actor.action || actor.stunned > 0) return false;
    actor.action = { kind, target, duration, left: duration, label };
    if (kind === 'search') for (const id of target.occupants) {
      const hidden = this.actors[id]; this.emit('warning', 'Estão revistando seu esconderijo! Saia agora.', hidden);
    }
    return true;
  }
  interact(actor) {
    if (actor.action?.kind === 'search') return;
    if (actor.hiding) { this.startAction(actor, 'exit', actor.hiding, actor.hiding.exit, 'Saindo do esconderijo'); return; }
    const door = this.map.doors.find(d => d.locked && distance(actor, d) < 72);
    if (door && actor.role === 'seeker') { this.startAction(actor, 'break', door, B.breakDoorTime, 'Arrombando a porta'); this.noise(actor, 0.8, 'Porta sendo arrombada'); return; }
    const obj = this.activeObjective();
    if (actor.role === 'hider' && this.options.mode === 'hunt' && obj && distance(actor, obj) < 57) {
      const busy = this.actors.some(a => a.id !== actor.id && a.action?.kind === 'objective' && a.action.target.id === obj.id);
      if (!busy) { this.startAction(actor, 'objective', obj, B.objectiveTime - obj.progress, obj.name); this.noise(actor, 0.85, 'Estação em uso'); }
      return;
    }
    const hideout = this.map.hideouts.filter(h => distance(actor, h) < 58 && this.map.lineOfSight(actor, h)).sort((a, b) => distance(actor, a) - distance(actor, b))[0];
    if (!hideout) return;
    const beingSearched = this.seekers().some(s => s.action?.kind === 'search' && s.action.target.id === hideout.id);
    if (actor.role === 'hider' && hideout.occupants.size === 0 && hideout.cooldown <= 0 && !beingSearched) this.startAction(actor, 'enter', hideout, hideout.enter, `Entrando: ${hideout.name}`);
    if (actor.role === 'seeker' && hideout.cooldown <= 0) this.startAction(actor, 'search', hideout, B.searchTime, `Revistando: ${hideout.name}`);
  }
  contextAction(actor) {
    if (actor.role !== 'hider' || actor.hiding) return;
    const door = this.map.doors.find(d => !d.locked && d.cooldown <= 0 && distance(actor, d) < 68);
    if (door) { this.startAction(actor, 'lock', door, B.lockDoorTime, 'Trancando a porta'); return; }
    const furniture = this.map.furniture.find(f => f.active <= 0 && f.cooldown <= 0 && distance(actor, f) < 76);
    if (furniture) this.startAction(actor, 'push', furniture, B.pushTime, 'Empurrando o móvel');
  }
  ability(actor, kind) {
    if (!this.abilities || actor.action || actor.stunned > 0) return;
    if (kind === 'lights' && actor.role === 'seeker') { actor.flashlight = !actor.flashlight; return; }
    if (actor.role === 'seeker' && kind === 'primary') {
      if (actor.cooldowns.instinct > 0 || this.phase !== 'active') return;
      actor.cooldowns.instinct = B.instinctCooldown * this.cooldownScale;
      for (const h of this.hiders()) if (!h.hiding?.perfect && distance(actor, h) < B.instinctRange * B.tile) h.revealed = B.instinctDuration;
      this.emit('instinct', 'O instinto varreu a área', actor); return;
    }
    if (actor.role !== 'hider') return;
    if (kind === 'primary' && actor.cooldowns.distraction <= 0 && actor.charges.distraction > 0) {
      actor.charges.distraction--; actor.cooldowns.distraction = B.distractionCooldown * this.cooldownScale;
      // O lançamento para em uma parede, sem atravessar setores inteiros.
      let target = { x: actor.x, y: actor.y };
      for (let i = 1; i <= 12; i++) { const p = { x: actor.x + Math.cos(actor.angle) * i * 16, y: actor.y + Math.sin(actor.angle) * i * 16 }; if (!this.map.lineOfSight(actor, p) || !this.map.inBounds(p.x, p.y)) break; target = p; }
      this.noise(actor, 1, 'Objeto arremessado', target); actor.distractions++; actor.score += 20;
      this.particles.push({ ...target, kind: 'noise', life: 1, maxLife: 1 });
    }
    if (kind === 'lights' && actor.cooldowns.lights <= 0) {
      actor.cooldowns.lights = B.lightsCooldown * this.cooldownScale; this.map.blackouts[this.map.sector(actor)] = B.blackoutDuration;
      this.noise(actor, 0.35, 'As luzes se apagaram'); this.emit('lights', 'Setor sem luz por 10 segundos', actor);
    }
    if (kind === 'trap' && actor.cooldowns.trap <= 0 && actor.charges.trap > 0 && !actor.hiding) {
      actor.charges.trap--; actor.cooldowns.trap = B.trapCooldown * this.cooldownScale;
      this.traps.push({ x: actor.x, y: actor.y, id: ++this.nextTrapId, owner: actor.id, armed: 0.7, life: 45, type: actor.charges.trap % 2 ? 'tripwire' : 'bucket' });
      this.emit('trap', 'Armadilha instalada', actor);
    }
  }
  vault(actor, command) {
    if (actor.cooldowns.vault > 0 || actor.hiding || actor.action) return;
    const angle = Math.hypot(command.x || 0, command.y || 0) > 0.1 ? Math.atan2(command.y, command.x) : actor.angle;
    let crossed = false, destination = null;
    for (let i = 15; i <= 96; i += 6) {
      const p = { x: actor.x + Math.cos(angle) * i, y: actor.y + Math.sin(angle) * i };
      const cell = this.map.toCell(p); if (this.map.tileAt(cell.x, cell.y) === 1) break;
      if (this.map.tileAt(cell.x, cell.y) === 2) crossed = true;
      if (crossed && this.map.circleClear(p.x, p.y)) { destination = p; break; }
    }
    if (destination && actor.stamina >= 12) {
      actor.x = destination.x; actor.y = destination.y; actor.stamina -= 12; actor.cooldowns.vault = B.vaultCooldown;
      this.noise(actor, 0.55, 'Obstáculo transposto'); this.emit('vault', 'Obstáculo transposto', actor);
    }
  }
  completeAction(actor) {
    const action = actor.action; actor.action = null; const target = action.target;
    if (action.kind === 'enter' && target.occupants.size === 0 && target.cooldown <= 0 && !this.seekers().some(s => s.action?.kind === 'search' && s.action.target.id === target.id)) {
      actor.hiding = target; target.occupants.add(actor.id); target.uses++; actor.x = target.x; actor.y = target.y; actor.lastHiddenId = target.id;
      this.noise(actor, target.noise, `Entrou: ${target.name}`); this.emit('hide', `Você se escondeu: ${target.name}`, actor);
    }
    if (action.kind === 'exit') { actor.hiding = null; target.occupants.delete(actor.id); actor.hideTime = 0; this.noise(actor, target.noise, 'Saiu do esconderijo'); this.emit('exit', 'Você está exposto', actor); }
    if (action.kind === 'search') {
      target.cooldown = B.hideSearchCooldown;
      actor.searchHistory ||= {}; actor.searchHistory[target.id] = this.elapsed;
      const occupants = [...target.occupants].map(id => this.actors[id]).filter(a => !a.captured && a.invulnerable <= 0);
      for (const hidden of occupants) this.capture(hidden, actor);
      if (!occupants.length) { actor.stunned = B.emptySearchPenalty; this.emit('empty', 'Esconderijo vazio. Recuperando o fôlego…', actor); }
    }
    if (action.kind === 'lock') { target.locked = true; target.cooldown = 12; if (!this.map.circleClear(actor.x, actor.y)) Object.assign(actor, this.map.nearestFree(actor)); this.noise(actor, 0.4, 'Porta trancada'); }
    if (action.kind === 'break') { target.locked = false; target.cooldown = 12; this.noise(actor, 1, 'Porta arrombada'); }
    if (action.kind === 'push') {
      // A peça ocupa o corredor por oito segundos; o próprio escondido também precisa contorná-la.
      target.active = B.blockDuration; target.cooldown = 22; this.noise(actor, 0.7, 'Móvel arrastado');
      if (!this.map.circleClear(actor.x, actor.y)) Object.assign(actor, this.map.nearestFree(actor));
    }
    if (action.kind === 'objective' && !target.complete) {
      target.complete = true; target.progress = B.objectiveTime; actor.objectives++; actor.score += 100;
      this.emit('objective', `${target.name}: concluído`, actor); this.noise(actor, 1, 'Objetivo concluído');
    }
  }
  capture(hider, seeker) {
    if (hider.captured || hider.role !== 'hider') return;
    hider.hiding?.occupants.delete(hider.id); hider.hiding = null; hider.action = null; seeker.tags++; seeker.score += 100;
    this.emit('capture', hider.human ? 'Você foi encontrado!' : `Escondido ${hider.id} encontrado`, hider);
    if (this.options.mode === 'infection') {
      hider.role = 'seeker'; hider.hits = 0; hider.stunned = 2; hider.invulnerable = 2; hider.path = []; hider.goal = null; hider.memory = null;
      this.emit('infection', 'A infecção se espalhou. Agora você procura!', hider);
    } else { hider.captured = true; hider.score += Math.floor(hider.survived); }
  }
  tag(seeker, hider) {
    hider.hits++; hider.invulnerable = B.invulnerability; hider.escapes++;
    this.emit('tag', `Toque ${hider.hits} de ${this.mode.hits}. Corra!`, hider); this.noise(hider, 1, 'Escondido atingido');
    if (hider.hits >= this.mode.hits) { this.capture(hider, seeker); return; }
    const angle = Math.atan2(hider.y - seeker.y, hider.x - seeker.x);
    for (let i = 0; i < 7; i++) this.map.move(hider, Math.cos(angle) * 6, Math.sin(angle) * 6);
    seeker.stunned = 0.35; hider.score += 25;
  }
  updateActor(actor, dt, command = {}) {
    if (actor.captured) return;
    for (const key of Object.keys(actor.cooldowns)) actor.cooldowns[key] = Math.max(0, actor.cooldowns[key] - dt);
    for (const key of ['invulnerable', 'exhaustion', 'gasp', 'stunned', 'revealed', 'regenWait']) actor[key] = Math.max(0, actor[key] - dt);
    actor.noise = Math.max(0, actor.noise - dt * 0.5);
    actor.moving = false; actor.sprinting = false;
    if (actor.role === 'hider' && this.phase === 'active') { actor.survived += dt; actor.score += dt * 0.15; }
    if (actor.role === 'seeker' && this.phase === 'preparation') return;
    if (actor.stunned > 0) return;
    if (Number.isFinite(command.angle)) actor.angle = command.angle;
    actor.crouched = actor.role === 'hider' && !!command.crouch;
    actor.holdingBreath = actor.role === 'hider' && actor.hiding && command.breath && actor.breath > 0 && actor.gasp <= 0;
    if (actor.holdingBreath) {
      actor.breath = Math.max(0, actor.breath - B.breathDrain * dt);
      if (actor.breath <= 0) { actor.gasp = B.gaspDuration; this.noise(actor, 1, 'Ofegando!'); }
    } else actor.breath = Math.min(B.breath, actor.breath + B.breathRegen * dt);
    if (command.interact) this.interact(actor);
    if (command.context) this.contextAction(actor);
    if (command.vault) this.vault(actor, command);
    if (command.primary) this.ability(actor, 'primary');
    if (command.lights) this.ability(actor, 'lights');
    if (command.trap) this.ability(actor, 'trap');
    const movingInput = Math.hypot(command.x || 0, command.y || 0) > 0.1;
    if (actor.action && movingInput && ['objective', 'enter', 'lock', 'push', 'break'].includes(actor.action.kind)) actor.action = null;
    if (actor.action) {
      if (actor.action.kind === 'objective') {
        if (actor.action.target.complete) actor.action = null;
        else {
          actor.action.target.progress = clamp(actor.action.target.progress + dt, 0, B.objectiveTime);
          actor.action.noiseTick = (actor.action.noiseTick || 0) + dt;
          if (actor.action.noiseTick >= 2) { actor.action.noiseTick = 0; this.noise(actor, 0.85, 'Estação em uso'); }
        }
      }
      if (actor.action) { actor.action.left -= dt; if (actor.action.left <= 0) this.completeAction(actor); }
    }
    if (movingInput && !actor.hiding && !actor.action) {
      actor.moving = true;
      if (!Number.isFinite(command.angle)) actor.angle = Math.atan2(command.y, command.x);
      const seeker = actor.role === 'seeker';
      if (seeker && command.sprint && actor.cooldowns.sprint <= 0 && actor.sprintLeft <= 0 && actor.stamina > 30) { actor.sprintLeft = B.seekerSprintDuration; actor.cooldowns.sprint = B.seekerSprintCooldown + B.seekerSprintDuration; }
      const sprint = !actor.crouched && actor.exhaustion <= 0 && actor.stamina > 0 && (seeker ? actor.sprintLeft > 0 : command.sprint);
      actor.sprinting = !!sprint; let speed = (seeker ? B.seekerSpeed : B.hiderSpeed) * this.speedScale;
      if (sprint) { speed *= seeker ? B.seekerSprintMultiplier : B.sprintMultiplier; actor.stamina -= (seeker ? B.seekerDrain : B.sprintDrain) * dt; actor.regenWait = B.regenDelay; }
      if (actor.crouched) speed *= B.crouchMultiplier;
      if (actor.invulnerable > 0 && !seeker) speed *= 1.22;
      this.map.move(actor, (command.x || 0) * speed * dt, (command.y || 0) * speed * dt);
      actor.footTimer -= dt;
      if (actor.footTimer <= 0) {
        actor.footTimer = sprint ? 0.3 : 0.5;
        if (!seeker && !actor.crouched) this.footprints.push({ x: actor.x, y: actor.y, angle: actor.angle, actorId: actor.id, life: B.footprintDuration });
        if (sprint || actor.exhaustion > 0) this.noise(actor, sprint ? 0.75 : 0.65, sprint ? 'Passos correndo' : 'Passos pesados');
        else if (!actor.crouched) this.noise(actor, 0.12, 'Passos leves');
      }
    }
    actor.sprintLeft = Math.max(0, actor.sprintLeft - dt);
    if (actor.stamina <= 0 && actor.sprinting) { actor.stamina = 0; actor.exhaustion = B.exhaustionDuration; actor.gasp = B.gaspDuration; actor.sprintLeft = 0; this.noise(actor, 1, 'Stamina esgotada!'); }
    if (!actor.sprinting && actor.regenWait <= 0) actor.stamina = Math.min(this.staminaMax, actor.stamina + B.staminaRegen * dt);
    if (actor.role === 'hider') {
      const threats = this.seekers().filter(s => distance(actor, s) < B.tile * 5 && this.map.lineOfSight(actor, s));
      const watched = threats.some(s => this.visible(s, actor));
      actor.fear = clamp(actor.fear + dt * (actor.hiding ? -B.fearHiddenFall : threats.length ? (watched ? B.fearRise : 7) : -B.fearFall), 0, 100);
      actor.breathTimer -= dt;
      if (actor.breathTimer <= 0) {
        actor.breathTimer = actor.gasp > 0 ? 0.55 : actor.fear > 70 ? 0.8 : 2.2;
        if (actor.gasp > 0) this.noise(actor, 0.95, 'Respiração ofegante');
        else if (actor.fear > 70 && !actor.holdingBreath) this.noise(actor, 0.3 + actor.fear / 200, 'Batimento acelerado');
        else if (actor.hiding && !actor.holdingBreath) this.noise(actor, actor.hiding.noise, 'Respiração');
      }
      if (actor.hiding) actor.hideTime += dt;
    }
  }
  updateTutorial(command) {
    const t = this.tutorial, p = this.player; if (!t || t.completed) return;
    const checks = [distance(p, t.start) > 55, p.crouched && p.moving, !!p.hiding, !!p.holdingBreath, p.distractions > 0];
    if (checks[t.step]) { t.step++; this.emit('tutorial', 'Etapa concluída', p); }
    if (t.step >= 5) { t.completed = true; this.prepLeft = 5; this.emit('tutorialComplete', 'Pronto! A busca começa em 5 segundos.', p); }
  }
  skipTutorial() { if (this.tutorial && !this.tutorial.completed) { this.tutorial.completed = true; this.prepLeft = 5; this.emit('tutorialSkipped', 'Tutorial encerrado. A busca vai começar.', this.player); } }
  update(dt, command = {}) {
    if (this.phase === 'finished') return;
    this.tick++; this.elapsed += dt; this.map.update(dt);
    if (this.phase === 'preparation') {
      if (!this.tutorial || this.tutorial.completed) this.prepLeft -= dt;
      this.remaining = Math.max(0, this.duration - (this.mode.preparation - this.prepLeft));
      if (this.prepLeft <= 0) {
        this.phase = 'active';
        if (this.options.mode === 'last') {
          const selected = choose(this.hiders(), this.random); selected.hiding?.occupants.delete(selected.id); selected.hiding = null; selected.action = null; selected.role = 'seeker'; selected.originalRole = 'seeker'; selected.invulnerable = 2; selected.path = []; selected.goal = null;
          this.initialHiders = this.hiders().length; this.emit('selection', `${selected.human ? 'Você é' : `O participante ${selected.id} é`} o procurador!`, selected);
        }
        this.emit('start', 'Prontos ou não, lá vou eu!');
      }
    } else this.remaining = Math.max(0, this.remaining - dt);
    this.updateActor(this.player, dt, command);
    for (const actor of this.actors) if (!actor.human) this.updateActor(actor, dt, botCommand(this, actor, dt));
    this.updateTutorial(command);
    for (const seeker of this.seekers()) {
      if (this.phase !== 'active' || seeker.stunned > 0 || seeker.action) { seeker.warning = 0; continue; }
      const target = this.hiders().find(h => !h.hiding && h.invulnerable <= 0 && this.visible(seeker, h) && distance(seeker, h) < B.tagRange);
      if (target) {
        if (seeker.warningTarget !== target.id) { seeker.warningTarget = target.id; seeker.warning = 0; this.emit('warning', 'O procurador está prestes a tocar você!', target); }
        seeker.warning += dt;
        if (seeker.warning >= B.reactionWindow) { this.tag(seeker, target); seeker.warning = 0; seeker.warningTarget = null; }
      } else { seeker.warning = 0; seeker.warningTarget = null; }
    }
    for (const trap of this.traps) {
      trap.armed -= dt; trap.life -= dt;
      if (trap.armed > 0) continue;
      const seeker = this.seekers().find(s => distance(s, trap) < 25);
      if (seeker) { seeker.stunned = B.stunDuration; trap.life = 0; this.emit('trap', 'Armadilha ativada: procurador atordoado', seeker); this.noise(this.actors[trap.owner], 0.8, 'Armadilha disparou', trap); }
    }
    this.traps = this.traps.filter(t => t.life > 0);
    this.noises = this.noises.filter(n => (n.life -= dt) > 0); this.footprints = this.footprints.filter(f => (f.life -= dt) > 0); this.particles = this.particles.filter(p => (p.life -= dt) > 0);
    if (this.phase === 'active') {
      const alive = this.hiders();
      if (this.options.mode === 'hunt' && this.map.objectives.every(o => o.complete)) this.finish('hiders', 'As três tarefas foram concluídas. O portão está aberto!');
      else if (alive.length === 0) this.finish('seekers', 'Todos os escondidos foram encontrados.');
      else if (this.options.mode === 'last' && alive.length === 1) this.finish('last', 'Só resta um escondido.', alive[0].id);
      else if (this.remaining <= 0) {
        if (this.options.mode === 'last') { const winner = [...alive].sort((a, b) => b.survived - a.survived || b.score - a.score)[0]; this.finish('last', alive.length > 1 ? 'Tempo encerrado. Sobrevivência empatada; pontos decidem.' : 'Tempo encerrado.', winner.id); }
        else this.finish(this.options.mode === 'hunt' ? 'seekers' : 'hiders', this.options.mode === 'hunt' ? 'O tempo acabou antes da abertura do portão.' : 'O tempo acabou. Os escondidos resistiram!');
      }
    }
  }
  finish(team, reason, winnerId = null) {
    if (this.result) return;
    this.phase = 'finished';
    const p = this.player, won = team === 'last' ? p.id === winnerId : team === 'hiders' ? p.originalRole === 'hider' && !p.captured && p.role === 'hider' : p.originalRole === 'seeker';
    const xp = Math.floor(25 + p.survived * 0.5 + p.objectives * 50 + p.distractions * 8 + p.tags * 35 + (won ? 100 : 0));
    this.result = { team, reason, winnerId, won, xp, role: p.originalRole, survived: p.survived, score: Math.round(p.score), captures: p.tags, objectives: p.objectives, distractions: p.distractions };
    this.emit(won ? 'win' : 'lose', reason, p);
  }
  prompt(actor = this.player) {
    if (actor.captured) return 'Você foi encontrado. Acompanhe a rodada ou volte ao menu.';
    if (actor.action) return actor.action.label;
    if (actor.hiding) return `${actor.hiding.name} · Interagir para sair · Prenda a respiração ao ouvir passos`;
    const door = this.map.doors.find(d => distance(d, actor) < 68);
    if (door) return actor.role === 'seeker' && door.locked ? 'Interagir: arrombar porta (2,5s)' : actor.role === 'hider' && !door.locked ? 'Contexto: trancar porta' : '';
    const obj = this.activeObjective();
    if (this.options.mode === 'hunt' && actor.role === 'hider' && obj && distance(obj, actor) < 57) return `Interagir: ${obj.name}`;
    const h = this.map.hideouts.find(h => distance(h, actor) < 58);
    if (h) return h.cooldown > 0 ? `Esconderijo revistado · disponível em ${Math.ceil(h.cooldown)}s` : actor.role === 'hider' ? `Interagir: esconder em ${h.name.toLowerCase()}` : `Interagir: revistar ${h.name.toLowerCase()}`;
    if (this.map.furniture.some(f => distance(actor, f) < 76 && f.active <= 0)) return 'Contexto: empurrar móvel e bloquear passagem';
    return actor.role === 'hider' ? 'Encontre um esconderijo. Correr deixa pistas.' : 'Siga os sons. Reviste os esconderijos.';
  }
}
