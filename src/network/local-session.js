// Fronteira para a fase 2: o cliente envia comandos, a sessão produz snapshots.
// Um adaptador Socket.io poderá implementar esta interface, com autoridade no servidor.
export class LocalSession {
  constructor(game) { this.game = game; this.commands = new Map(); }
  sendCommand(playerId, command) { this.commands.set(playerId, command); }
  tick(dt) { this.game.update(dt, this.commands.get(this.game.player.id) || {}); this.commands.clear(); }
  snapshot() { return { tick: this.game.tick, phase: this.game.phase, remaining: this.game.remaining, actors: this.game.actors.map(a => ({ id: a.id, x: a.x, y: a.y, role: a.role, captured: a.captured, hiding: a.hiding?.id ?? null, hits: a.hits })) }; }
  close() { this.commands.clear(); }
}
