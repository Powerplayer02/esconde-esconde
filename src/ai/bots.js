import { BALANCE as B } from '../config/balance.js';
import { distance, choose, angleDelta } from '../core/math.js';
import { findPath } from '../world/map.js';

const still = () => ({ x: 0, y: 0 });
function navigate(game, actor, goal, sprint = false) {
  if (!goal) return still();
  if (!actor.goal || distance(actor.goal, goal) > 45 || actor.path.length === 0 || actor.repath <= 0) {
    actor.goal = { x: goal.x, y: goal.y }; actor.path = findPath(game.map, actor, goal); actor.repath = 1.2;
  }
  while (actor.path.length && distance(actor, actor.path[0]) < 7) actor.path.shift();
  const point = actor.path[0] || goal, d = distance(actor, point);
  if (d < 6) return still();
  return { x: (point.x - actor.x) / d, y: (point.y - actor.y) / d, sprint };
}
export function botCommand(game, actor, dt) {
  actor.decision -= dt; actor.repath = (actor.repath || 0) - dt;
  if (actor.captured || actor.stunned > 0) return still();
  if (actor.role === 'seeker' && game.phase === 'preparation') return still();
  if (actor.action) {
    // Um escondido só foge de uma revista se percebeu a aproximação ou o aviso da revista.
    if (actor.role === 'hider' && actor.hiding && actor.action.kind === 'exit') return { ...still(), breath: true };
    return still();
  }
  return actor.role === 'hider' ? hiderCommand(game, actor, dt) : seekerCommand(game, actor, dt);
}
function hiderCommand(game, actor, dt) {
  const visible = game.seekers().filter(s => game.visible(actor, s)).sort((a, b) => distance(actor, a) - distance(actor, b));
  const threat = visible[0];
  if (threat) actor.threatMemory = { x: threat.x, y: threat.y, until: game.elapsed + 4 };
  const memory = actor.threatMemory?.until > game.elapsed ? actor.threatMemory : null;
  if (actor.hiding) {
    const searching = game.seekers().find(s => s.action?.kind === 'search' && s.action.target.id === actor.hiding.id);
    // Armários perfeitos protegem do instinto, mas nunca de uma revista física.
    if (searching) {
      // A IA também precisa reconhecer o aviso antes de iniciar a animação de saída.
      actor.searchReaction ??= game.difficulty.reaction * (0.65 + game.random() * 0.5);
      actor.state = 'Fugir';
      return { ...still(), interact: searching.action.duration - searching.action.left >= actor.searchReaction, breath: true };
    }
    actor.searchReaction = null;
    const objective = game.activeObjective(), assigned = objective ? game.hiders()[objective.id % game.hiders().length] : null;
    const needsObjective = game.options.mode === 'hunt' && game.phase === 'active' && assigned?.id === actor.id;
    if ((!memory && actor.hideTime > (needsObjective ? 3 : 14 + actor.id * 1.8)) || (actor.hiding.uses >= 3 && !memory && actor.hideTime > 4)) {
      actor.state = needsObjective ? 'Objetivo' : 'Reposicionar'; actor.avoidHideUntil = game.elapsed + 4; return { ...still(), interact: true };
    }
    actor.state = 'Esconder'; return { ...still(), breath: !!memory && actor.breath > 30, crouch: true };
  }
  if (memory && distance(actor, memory) < B.tile * 5) {
    actor.state = 'Fugir';
    if (actor.decision <= 0 || !actor.fleeTarget) {
      const candidates = [...game.map.points, ...game.map.hideouts];
      // Foge da última posição percebida; a posição real fora da visão não é consultada.
      actor.fleeTarget = [...candidates].sort((a, b) => (distance(b, memory) - distance(actor, b) * 0.45) - (distance(a, memory) - distance(actor, a) * 0.45))[0];
      actor.decision = 1.4;
    }
    const command = navigate(game, actor, actor.fleeTarget, actor.stamina > 24);
    command.primary = game.random() < dt * game.difficulty.ability * 0.35;
    command.trap = game.random() < dt * game.difficulty.ability * 0.25;
    command.lights = threat && distance(actor, threat) < 150 && game.random() < dt * 0.15;
    return command;
  }
  const objective = game.activeObjective(), assigned = objective ? game.hiders()[objective.id % game.hiders().length] : null;
  if (game.options.mode === 'hunt' && game.phase === 'active' && assigned?.id === actor.id) {
    actor.state = 'Objetivo'; const obj = game.activeObjective();
    if (obj) { if (distance(actor, obj) < 48) return { ...still(), interact: true }; return navigate(game, actor, obj, false); }
  }
  actor.state = actor.avoidHideUntil > game.elapsed ? 'Reposicionar' : 'Esconder';
  if (actor.decision <= 0 || !actor.hideTarget || actor.hideTarget.occupants.size) {
    const available = game.map.hideouts.filter(h => !h.occupants.size && h.cooldown <= 0 && (h.id !== actor.lastHiddenId || actor.avoidHideUntil < game.elapsed));
    const scored = available.map(h => ({ h, score: distance(actor, h) + h.uses * 30 + game.random() * 110 + (memory ? Math.max(0, 250 - distance(h, memory)) : 0) }));
    scored.sort((a, b) => a.score - b.score); actor.hideTarget = scored[0]?.h; actor.decision = 2;
  }
  if (actor.hideTarget) {
    if (distance(actor, actor.hideTarget) < 45 && actor.avoidHideUntil <= game.elapsed || distance(actor, actor.hideTarget) < 45 && !actor.avoidHideUntil) return { ...still(), interact: true };
    return { ...navigate(game, actor, actor.hideTarget), crouch: game.phase === 'active' && actor.stamina < 40 };
  }
  return navigate(game, actor, choose(game.map.points, game.random));
}
function seekerCommand(game, actor, dt) {
  const visible = game.hiders().filter(h => game.visible(actor, h)).sort((a, b) => distance(actor, a) - distance(actor, b));
  const target = visible[0];
  if (target) {
    actor.seenFor += dt;
    if (actor.seenFor >= game.difficulty.reaction) {
      actor.memory = { x: target.x, y: target.y, until: game.elapsed + 6, source: 'vision' };
      actor.state = 'Perseguir';
      if (distance(actor, target) < B.tagRange - 2) return { ...still(), angle: Math.atan2(target.y - actor.y, target.x - actor.x) };
      const move = game.map.lineOfSight(actor, target) && distance(actor, target) < 90 ? { x: (target.x - actor.x) / distance(actor, target), y: (target.y - actor.y) / distance(actor, target) } : navigate(game, actor, target);
      return { ...move, sprint: distance(actor, target) > 70 && actor.stamina > 35, lights: !actor.flashlight };
    }
  } else actor.seenFor = Math.max(0, actor.seenFor - dt * 2);
  const revealed = game.hiders().find(h => game.canReveal(actor, h));
  if (revealed) actor.memory = { x: revealed.x, y: revealed.y, until: game.elapsed + 2, source: 'instinct' };
  const door = game.map.doors.find(d => d.locked && distance(actor, d) < 63);
  if (door && actor.memory) return { ...still(), interact: true };
  const memory = actor.memory?.until > game.elapsed ? actor.memory : null;
  const footprints = game.footprints.filter(f => distance(actor, f) < 110 && game.map.lineOfSight(actor, f) && (distance(actor, f) < B.peripheralRange * B.tile || Math.abs(angleDelta(Math.atan2(f.y - actor.y, f.x - actor.x), actor.angle)) < (actor.flashlight ? B.flashlightAngle : B.visionAngle) / 2));
  if (!memory && footprints.length && actor.decision <= 0) {
    const f = footprints[footprints.length - 1]; actor.memory = { x: f.x + Math.cos(f.angle) * 40, y: f.y + Math.sin(f.angle) * 40, until: game.elapsed + 3, source: 'footprint' };
  }
  const near = game.map.hideouts.filter(h => distance(actor, h) < 50 && h.cooldown <= 0 && game.map.lineOfSight(actor, h));
  if (near.length && actor.decision <= 0) {
    // A ocupação não participa da decisão de revistar. Marcas e sons são pistas públicas.
    const marked = near.find(h => h.uses >= B.markedUses);
    actor.decision = 1.2;
    const patrolSearch = near.some(h => h.id === actor.patrolTarget?.id);
    if (marked || patrolSearch || game.random() < game.difficulty.searchChance || (memory && distance(actor, memory) < 95)) { actor.state = 'Revistar'; return { ...still(), interact: true }; }
  }
  if (memory && distance(actor, memory) > 35) {
    actor.state = memory.source === 'noise' ? 'Investigar som' : 'Seguir pista';
    const move = navigate(game, actor, memory);
    if (!actor.path.length && door) move.interact = true;
    return move;
  }
  if (memory && distance(actor, memory) <= 35) { actor.memory = null; actor.decision = 0; actor.patrolTarget = null; }
  actor.state = 'Patrulhar';
  if (!actor.patrolTarget || distance(actor, actor.patrolTarget) < 35 || actor.patrolUntil < game.elapsed) {
    // Alternar esconderijos e cruzamentos evita patrulhar somente os cantos.
    const points = game.random() > 0.4 ? game.map.hideouts.filter(h => game.elapsed - (actor.searchHistory?.[h.id] ?? -100) > 20) : game.map.points;
    const guardObjective = game.options.mode === 'hunt' && game.random() < 0.45;
    actor.patrolTarget = guardObjective ? game.activeObjective() : choose(points.length ? points : game.map.points, game.random); actor.patrolUntil = game.elapsed + 15;
  }
  const command = navigate(game, actor, actor.patrolTarget);
  command.primary = game.remaining < game.duration * 0.55 && game.random() < dt * game.difficulty.ability * 0.15;
  command.lights = !actor.flashlight && game.random() < dt * 0.2;
  if (actor.path.length === 0 && actor.decision <= 0) actor.angle += dt * 1.6;
  return command;
}
