import { applyTheme } from './ui/theme.js';
applyTheme();
import { Game } from './core/game.js';
import { BALANCE as B } from './config/balance.js';
import { Input } from './core/input.js';
import { AudioSystem } from './core/audio.js';
import { loadProfile, saveProfile, SKINS } from './core/storage.js';
import { Renderer } from './render/renderer.js';
import { LocalSession } from './network/local-session.js';
import { RemoteSession } from './network/remote-session.js';
import { Interface } from './ui/interface.js';
import { OnlineLobby } from './ui/online-lobby.js';

async function boot() {
  const maps = await Promise.all(['house', 'school', 'warehouse'].map(async name => {
    const response = await fetch(new URL(`../maps/${name}.json`, import.meta.url));
    if (!response.ok) throw new Error(`Não foi possível carregar ${name}: ${response.status}`);
    return response.json();
  }));
  let networkConfig = {};
  try { const response = await fetch(new URL('../network-config.json', import.meta.url)); if (response.ok) networkConfig = await response.json(); } catch { /* O jogo solo continua disponível. */ }
  const profile = loadProfile(), canvas = document.getElementById('world');
  const input = new Input(canvas, profile.bindings), audio = new AudioSystem(), renderer = new Renderer(canvas);
  let game = null, session = null, online = null, paused = false, inMenu = true, lastOptions = null;
  let accumulator = 0, lastTime = performance.now(), resultShown = false, networkRtt = 0, connected = true;
  let fpsTime = 0, fpsFrames = 0, fps = 60;
  let showcase = makeShowcase('house');
  const isRemote = () => session instanceof RemoteSession;
  renderer.camera.x = showcase.map.width / 2; renderer.camera.y = showcase.map.height / 2;

  function makeShowcase(id) {
    const demo = new Game(maps.find(m => m.id === id), { role: 'seeker', bots: 5, mode: 'classic', seed: 421 });
    demo.prepLeft = 0; demo.player.human = false; demo.remaining = 99999; return demo;
  }
  function suspend() {
    if (inMenu) return;
    paused = true; input.clear(); accumulator = 0;
    if (isRemote()) online?.setAfk(true);
  }
  function resume() {
    if (inMenu || !game || game.phase === 'finished') return;
    paused = false; input.clear(); accumulator = 0;
    if (isRemote()) online?.setAfk(false);
  }
  function waiting() {
    session?.close(); session = null; game = null; inMenu = true; paused = false;
    input.active = false; input.clear(); accumulator = 0;
    document.body.classList.remove('online-game'); ui.showMenu();
    document.getElementById('network-badge').hidden = true;
  }
  function prepareGame() {
    inMenu = false; paused = false; resultShown = false; input.active = true;
    input.crouched = false; input.clear(); accumulator = 0;
    ui.showGame(); renderer.camera.x = game.player.x; renderer.camera.y = game.player.y;
    ui.update(game, 0); document.getElementById('play-again').textContent = isRemote() ? 'Voltar à sala' : 'Jogar de novo';
  }
  function start(options) {
    audio.unlock(); lastOptions = { ...options }; session?.close();
    const tutorial = options.tutorial || (!profile.tutorialDone && options.role === 'hider' && options.mode !== 'last');
    game = new Game(maps.find(m => m.id === options.map), { ...options, tutorial, seed: Date.now() });
    session = new LocalSession(game); document.body.classList.remove('online-game'); prepareGame();
  }
  function startRemote(socket, metadata) {
    audio.unlock(); session?.close(); session = new RemoteSession(socket, maps.find(m => m.id === metadata.mapId), metadata);
    game = session.game; document.body.classList.add('online-game'); connected = true; prepareGame();
  }
  async function leaveGame() {
    if (isRemote()) {
      if (online.room?.state === 'PLAYING' && !window.confirm('Sair da sala? Sua participação nesta rodada será encerrada.')) return;
      await online.leave();
    } else waiting();
  }
  const ui = new Interface(maps, profile, input, {
    start, suspend, resume, settings: settings => { audio.enabled = settings.sound; input.setTouchMode(settings.touchControls); input.sensitivity = Number(settings.touchSensitivity || 1); },
    pause: () => { if (inMenu || game.phase === 'finished') return; suspend(); ui.pause(isRemote()); },
    map: id => { showcase = makeShowcase(id); }, skipTutorial: () => game?.skipTutorial(),
    again: () => isRemote() ? online.showRoom() : start({ ...lastOptions, tutorial: false }), menu: leaveGame,
  });
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const serverUrl = local ? (location.port === '4173' ? `${location.protocol}//${location.hostname}:3000` : location.origin) : networkConfig.serverUrl || '';
  online = new OnlineLobby(document.getElementById('online-dialog'), serverUrl, {
    suspend, resume, mapId: () => ui.selection.map, start: startRemote, waiting, left: waiting,
    connection: value => { connected = value; if (!value) input.clear(); },
    latency: value => { networkRtt = value; },
    end: payload => { if (isRemote()) game.result = payload.result; },
  });
  document.getElementById('online-open').addEventListener('click', () => online.open());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !inMenu && !paused && game.phase !== 'finished') { suspend(); ui.pause(isRemote()); }
  });
  window.addEventListener('blur', () => { if (isRemote() && !inMenu) { suspend(); if (game.phase !== 'finished') ui.pause(true); } });
  function events() {
    for (const event of isRemote() ? session.drainEvents() : game.drainEvents()) {
      const mine = event.actorId === game.player.id;
      if (event.type === 'heard') { ui.hear(event, game.player); audio.play('noise', event.intensity, { angle: event.angle - game.player.angle }); }
      if (mine) renderer.event(event, game.player);
      if (mine || ['start', 'objective', 'capture', 'selection'].includes(event.type)) {
        if (event.type !== 'noise') ui.subtitle(event.text, event.type === 'warning' ? 2 : 3);
        if (mine && event.type === 'noise') audio.play(event.text === 'Batimento acelerado' ? 'heartbeat' : event.text.startsWith('Passos') ? 'step' : 'noise', event.intensity);
        if (['warning', 'tag', 'hide', 'objective', 'instinct', 'win', 'lose', 'trap'].includes(event.type)) audio.play(event.type);
      }
      if (event.type === 'tutorialComplete' || event.type === 'tutorialSkipped') { profile.tutorialDone = true; saveProfile(profile); }
    }
  }
  function frame(now) {
    const frameDt = Math.min(B.maxFrameTime, (now - lastTime) / 1000); lastTime = now;
    fpsTime += frameDt; fpsFrames++; if (fpsTime >= 1) { fps = Math.round(fpsFrames / fpsTime); fpsTime = 0; fpsFrames = 0; }
    if (input.take('F3')) renderer.debug = !renderer.debug;
    if (input.take('Escape') && !inMenu && !document.querySelector('dialog[open]')) { suspend(); ui.pause(isRemote()); }
    accumulator += frameDt;
    while (accumulator >= B.step) {
      if (inMenu) { if (showcase.phase === 'finished') showcase = makeShowcase(ui.selection.map); showcase.update(B.step, {}); showcase.drainEvents(); }
      else if (game.phase !== 'finished' && (!paused || isRemote())) {
        const command = paused ? { x: 0, y: 0 } : { ...input.command(), ...ui.takeCommands() };
        if (!paused && input.pointer && !game.player.hiding) { const point = renderer.screenToWorld(input.pointer); command.angle = Math.atan2(point.y - game.player.y, point.x - game.player.x); }
        session.sendCommand(game.player.id, command); session.tick(B.step);
      }
      accumulator -= B.step;
    }
    if (!inMenu) { if (isRemote()) session.render(frameDt); events(); }
    const skin = SKINS.find(s => s.id === profile.skin)?.color || '#9ce9cb';
    renderer.draw(inMenu ? showcase : game, frameDt, inMenu, profile.settings, skin);
    audio.update(inMenu ? null : game, profile.settings);
    if (!inMenu) {
      ui.update(game, paused && !isRemote() ? 0 : frameDt);
      const debug = document.getElementById('debug-info'); debug.hidden = !renderer.debug;
      debug.textContent = `${fps} FPS · simulação 60 Hz` + (isRemote() ? ` · rede 20 Hz\nRTT ${networkRtt} ms · atraso visual ${Math.round(session.interpolationDelay || 150)} ms\nInput ${session.seq} · ack ${session.latest?.ackSeq || 0} · pendentes ${session.pending.length}` : `\n${game.actors.filter(a => !a.human).map(a => `${a.id}: ${a.state}`).join('\n')}`);
      const badge = document.getElementById('network-badge'); badge.hidden = !isRemote();
      if (isRemote()) badge.textContent = `${game.readOnly ? 'Assistindo' : paused ? 'AFK' : connected ? 'Online' : 'Reconectando'} · ${online.room?.id || ''} · ${networkRtt} ms`;
      if (game.result && !resultShown) { resultShown = true; ui.showResult(game.result); input.clear(); }
    }
    requestAnimationFrame(frame);
  }
  document.getElementById('loading').hidden = true; ui.showMenu(); requestAnimationFrame(frame);
}
boot().catch(error => {
  console.error(error); const loading = document.getElementById('loading'); loading.replaceChildren();
  const title = document.createElement('strong'), text = document.createElement('p');
  title.textContent = 'Não conseguimos acender as luzes.';
  text.textContent = 'Não foi possível carregar o cenário. Confira sua conexão e tente novamente.';
  const retry = document.createElement("button"); retry.textContent = "Tentar novamente"; retry.className = "primary-button"; retry.addEventListener("click", () => location.reload());
  loading.append(title, text, retry);
});
