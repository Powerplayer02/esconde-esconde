import { BALANCE as B, HIDE_TYPES } from '../config/balance.js';
import { distance } from '../core/math.js';

export class GameMap {
  constructor(data, compact = false, hideoutCount = 20) {
    this.data = data; this.name = data.name; this.tile = B.tile;
    this.grid = data.tiles.map(row => [...row].map(Number));
    this.rows = this.grid.length; this.cols = this.grid[0].length;
    this.width = this.cols * this.tile; this.height = this.rows * this.tile;
    this.compact = compact;
    // A arena compacta usa uma região central conectada, sem teleportes.
    this.bounds = compact ? data.compactBounds : { x: 1, y: 1, w: this.cols - 2, h: this.rows - 2 };
    const inside = p => this.inBounds(p.x, p.y);
    this.hideouts = data.hideouts.map((h, i) => ({ ...this.toWorld(h), id: i, type: h.type, uses: 0, occupants: new Set(), cooldown: 0, ...HIDE_TYPES[h.type] })).filter(inside).slice(0, hideoutCount);
    this.doors = data.doors.map((p, i) => ({ ...this.toWorld(p), id: i, width: p.width || 40, height: p.height || 40, locked: false, cooldown: 0 })).filter(inside);
    this.furniture = data.furniture.map((p, i) => ({ ...this.toWorld(p), id: i, active: 0, cooldown: 0 })).filter(inside);
    this.objectives = data.objectives.map((p, i) => ({ ...this.toWorld(p), id: i, name: ['Religar gerador', 'Buscar a chave', 'Abrir o portão'][i], progress: 0, complete: false }));
    this.spawns = data.spawns.map(p => this.toWorld(p)).filter(inside);
    this.points = data.patrol.map(p => this.toWorld(p)).filter(inside);
    this.blackouts = [0, 0, 0, 0];
  }
  toWorld(p) { return { x: (p.x + 0.5) * this.tile, y: (p.y + 0.5) * this.tile }; }
  toCell(p) { return { x: Math.floor(p.x / this.tile), y: Math.floor(p.y / this.tile) }; }
  inBounds(x, y) { const b = this.bounds, t = this.tile; return x >= b.x * t && y >= b.y * t && x < (b.x + b.w) * t && y < (b.y + b.h) * t; }
  tileAt(x, y) { return this.grid[y]?.[x] ?? 1; }
  solid(x, y, vault = false) {
    if (!this.inBounds(x, y)) return true;
    const c = this.toCell({ x, y }), tile = this.tileAt(c.x, c.y);
    if (tile === 1 || (tile === 2 && !vault)) return true;
    if (this.doors.some(d => d.locked && this.insideDoor(d, x, y))) return true;
    return this.furniture.some(f => f.active > 0 && Math.abs(f.x - x) < 22 && Math.abs(f.y - y) < 18);
  }
  walkable(x, y) { return !this.solid((x + 0.5) * this.tile, (y + 0.5) * this.tile); }
  circleClear(x, y, radius = B.radius, vault = false) {
    return [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]].every(([dx, dy]) => !this.solid(x + dx, y + dy, vault));
  }
  move(actor, dx, dy) {
    if (this.circleClear(actor.x + dx, actor.y, actor.radius)) actor.x += dx;
    if (this.circleClear(actor.x, actor.y + dy, actor.radius)) actor.y += dy;
  }
  lineOfSight(a, b) {
    const steps = Math.ceil(distance(a, b) / 9);
    for (let i = 1; i < steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
      // Móveis baixos deixam ver por cima; portas trancadas bloqueiam visão.
      const cell = this.toCell({ x, y });
      if (this.tileAt(cell.x, cell.y) === 1 || this.doors.some(d => d.locked && this.insideDoor(d, x, y))) return false;
    }
    return true;
  }
  rayDistance(origin, angle, range) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    for (let d = 8; d < range; d += 8) {
      const x = origin.x + dx * d, y = origin.y + dy * d, cell = this.toCell({ x, y });
      if (!this.inBounds(x, y) || this.tileAt(cell.x, cell.y) === 1 || this.doors.some(door => door.locked && this.insideDoor(door, x, y))) return d;
    }
    return range;
  }
  insideDoor(door, x, y) { return Math.abs(door.x - x) < door.width / 2 - 1 && Math.abs(door.y - y) < door.height / 2 - 1; }
  sector(p) { return (p.x > this.width / 2 ? 1 : 0) + (p.y > this.height / 2 ? 2 : 0); }
  nearestFree(p) {
    const c = this.toCell(p);
    for (let r = 0; r < 12; r++) for (let y = c.y - r; y <= c.y + r; y++) for (let x = c.x - r; x <= c.x + r; x++) {
      if (this.walkable(x, y)) return this.toWorld({ x, y });
    }
    return this.spawns[0];
  }
  update(dt) {
    this.blackouts = this.blackouts.map(t => Math.max(0, t - dt));
    for (const h of this.hideouts) h.cooldown = Math.max(0, h.cooldown - dt);
    for (const d of this.doors) d.cooldown = Math.max(0, d.cooldown - dt);
    for (const f of this.furniture) { f.active = Math.max(0, f.active - dt); f.cooldown = Math.max(0, f.cooldown - dt); }
  }
}

// A* usa apenas o grid público; nenhuma informação de personagens entra no custo.
export function findPath(map, from, to) {
  const start = map.toCell(from), goal = map.toCell(map.nearestFree(to));
  const key = p => p.y * map.cols + p.x, heuristic = p => Math.abs(p.x - goal.x) + Math.abs(p.y - goal.y);
  const open = [{ ...start, g: 0, f: heuristic(start) }], costs = new Map([[key(start), 0]]), parents = new Map();
  let end = null, budget = map.cols * map.rows;
  while (open.length && budget-- > 0) {
    let best = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
    const current = open.splice(best, 1)[0];
    if (current.x === goal.x && current.y === goal.y) { end = current; break; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = { x: current.x + dx, y: current.y + dy }, g = current.g + 1;
      if (!map.walkable(n.x, n.y) || g >= (costs.get(key(n)) ?? Infinity)) continue;
      costs.set(key(n), g); parents.set(key(n), current); open.push({ ...n, g, f: g + heuristic(n) });
    }
  }
  if (!end) return [];
  const path = []; let p = end;
  while (key(p) !== key(start)) { path.push(map.toWorld(p)); p = parents.get(key(p)); if (!p) break; }
  return path.reverse();
}
