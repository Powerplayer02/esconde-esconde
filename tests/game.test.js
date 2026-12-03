import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Game } from '../src/core/game.js';
import { GameMap, findPath } from '../src/world/map.js';
import { BALANCE as B } from '../src/config/balance.js';
import { botCommand } from '../src/ai/bots.js';
import { LocalSession } from '../src/network/local-session.js';
const maps=await Promise.all(['house','school','warehouse'].map(id=>readFile(new URL(`../maps/${id}.json`,import.meta.url),'utf8').then(JSON.parse)));
const make=options=>new Game(maps[0],{seed:123,bots:3,...options});
const advance=(game,seconds,command={})=>{for(let i=0;i<Math.round(seconds/B.step);i++)game.update(B.step,command);};

test('tutorial de três ações libera a busca depois de mover, esconder e prender o fôlego',()=>{
  const g=make({tutorial:true}),p=g.player;
  p.x+=45;g.update(B.step,{});assert.equal(g.tutorial.step,1);
  g.interact(p);advance(g,1.1);assert.ok(p.hiding);assert.equal(g.tutorial.step,2);
  advance(g,.2,{breath:true});assert.equal(g.tutorial.completed,true);assert.equal(g.tutorial.step,3);
  advance(g,5.2);assert.equal(g.phase,'active');
});
test('pular o onboarding não deixa a preparação travada',()=>{
  const g=make({tutorial:true});g.skipTutorial();advance(g,5.2);
  assert.equal(g.tutorial.completed,true);assert.equal(g.phase,'active');
});
test('os três mapas têm esconderijos, objetivos e spawns alcançáveis',()=>{
  for(const data of maps)for(const compact of [false,true]){
    const map=new GameMap(data,compact);
    assert.equal(map.grid.length,26);assert.ok(map.grid.every(r=>r.length===36));assert.ok(map.hideouts.length>=8);
    for(const point of [...map.spawns,...map.hideouts,...map.points,...(compact?[]:map.objectives)]){
      assert.ok(map.circleClear(point.x,point.y),`${data.id}: local bloqueado ${JSON.stringify(point)}`);
      assert.ok(findPath(map,map.spawns[0],point).length>0||Math.hypot(map.spawns[0].x-point.x,map.spawns[0].y-point.y)<10,`${data.id}: local desconectado`);
    }
  }
});
test('o procurador não anda nem vê durante os 30 segundos do clássico',()=>{
  const g=make({role:'seeker'}),p=g.player,start={x:p.x,y:p.y};advance(g,2,{x:1,y:0});
  assert.equal(p.x,start.x);assert.equal(p.y,start.y);assert.equal(g.visible(p,g.hiders()[0]),false);assert.ok(g.prepLeft<29);
  g.prepLeft=.01;g.update(B.step);assert.equal(g.phase,'active');assert.ok(g.remaining<240);
});
test('corrida consome 22 de stamina por segundo e respeita o atraso de regeneração',()=>{
  const g=make(),p=g.player;g.actors=g.actors.slice(0,1);Object.assign(p,g.map.toWorld({x:3,y:3}));
  advance(g,1,{x:1,y:0,sprint:true});assert.ok(Math.abs(p.stamina-78)<.1);
  advance(g,.5);assert.ok(Math.abs(p.stamina-78)<.1);advance(g,1);assert.ok(p.stamina>87&&p.stamina<90);
});
test('um toque sempre exige 0,8s de aviso e o segundo respeita a invulnerabilidade',()=>{
  const g=make({role:'seeker'}),s=g.player,h=g.hiders()[0];g.actors=[s,h];h.human=true;
  Object.assign(s,g.map.toWorld({x:4,y:4}));Object.assign(h,{x:s.x+20,y:s.y});s.angle=0;g.phase='active';
  advance(g,.7);assert.equal(h.hits,0);advance(g,.15);assert.equal(h.hits,1);assert.ok(h.invulnerable>1.4);
  advance(g,1);assert.equal(h.hits,1);assert.equal(h.captured,false);
});
test('esconderijo perfeito bloqueia instinto, mas permite revista com aviso',()=>{
  const g=make({role:'seeker'}),s=g.player,h=g.hiders()[0],hide=g.map.hideouts.find(h=>h.perfect);
  g.phase='active';Object.assign(s,{x:hide.x+24,y:hide.y});Object.assign(h,{x:hide.x,y:hide.y,hiding:hide});hide.occupants.add(h.id);
  g.ability(s,'primary');assert.equal(h.revealed,0);g.interact(s);assert.equal(s.action.kind,'search');assert.ok(g.events.some(e=>e.type==='warning'&&e.actorId===h.id));
  g.completeAction(s);assert.equal(h.captured,true);
});
test('sair de um esconderijo demora e deixa o personagem exposto',()=>{
  const g=make(),p=g.player,h=g.map.hideouts[0];Object.assign(p,{x:h.x,y:h.y});g.interact(p);assert.equal(p.hiding,null);
  advance(g,h.enter+.05);assert.equal(p.hiding?.id,h.id);g.interact(p);assert.equal(p.hiding?.id,h.id);advance(g,h.exit+.05);assert.equal(p.hiding,null);
});
test('infecção converte o capturado em procurador sem remover o personagem',()=>{
  const g=make({mode:'infection'}),h=g.hiders().find(a=>!a.human),s=g.seekers()[0];g.capture(h,s);assert.equal(h.role,'seeker');assert.equal(h.captured,false);assert.equal(h.stunned,2);assert.equal(g.result,null);
});

test('a revista do jogador encerra o solo imediatamente mesmo com outros escondidos',()=>{
  const g=make(),p=g.player,s=g.seekers()[0],hide=g.map.hideouts[0];g.phase='active';
  Object.assign(p,{x:hide.x,y:hide.y,hiding:hide});hide.occupants.add(p.id);Object.assign(s,{x:hide.x+24,y:hide.y});
  g.interact(s);assert.equal(s.action.kind,'search');g.completeAction(s);
  assert.ok(g.hiders().length>0);assert.equal(p.captured,true);assert.equal(g.phase,'finished');assert.equal(g.result.won,false);
  const tick=g.tick,time=g.remaining,result=g.result;advance(g,2);
  assert.equal(g.tick,tick);assert.equal(g.remaining,time);assert.equal(g.result,result);
});

test('o primeiro toque permite fugir e a captura por segundo toque encerra o solo',()=>{
  const g=make(),p=g.player,s=g.seekers()[0];g.phase='active';g.actors.forEach(a=>a.human=true);
  const commands=new Map(g.actors.map(a=>[a.id,{}]));
  const step=seconds=>{for(let i=0;i<Math.round(seconds/B.step);i++)g.update(B.step,{},commands);};
  Object.assign(s,g.map.toWorld({x:4,y:4}));Object.assign(p,{x:s.x+20,y:s.y});s.angle=0;
  step(.85);assert.equal(p.hits,1);assert.equal(g.result,null);
  Object.assign(p,{x:s.x+20,y:s.y});step(1);assert.equal(p.hits,1);assert.equal(g.result,null);
  step(2);assert.equal(p.captured,true);assert.equal(g.phase,'finished');assert.equal(g.result.won,false);
});

test('capturar um bot não encerra a partida enquanto outro escondido continua',()=>{
  const g=make({role:'seeker'});g.phase='active';g.capture(g.hiders()[0],g.player);
  assert.ok(g.hiders().length>0);assert.equal(g.result,null);assert.equal(g.phase,'active');
});

test('no multiplayer a captura de um participante mantém os demais na rodada',()=>{
  const g=make({players:[{id:'a',role:'hider'},{id:'b',role:'seeker'},{id:'c',role:'hider'}]});g.phase='active';
  g.capture(g.player,g.seekers()[0]);g.update(B.step);
  assert.equal(g.player.captured,true);assert.equal(g.phase,'active');assert.equal(g.result,null);
});

test('ser encontrado também encerra o solo no modo Infecção',()=>{
  const g=make({mode:'infection'});g.capture(g.player,g.seekers()[0]);
  assert.equal(g.phase,'finished');assert.equal(g.result.won,false);assert.ok(g.hiders().length>0);
});
test('Caçada exige três tarefas em sequência e conclui a rodada',()=>{
  const g=make({mode:'hunt'});g.phase='active';
  for(let i=0;i<3;i++){const o=g.activeObjective();assert.equal(o.id,i);Object.assign(g.player,{x:o.x,y:o.y});g.interact(g.player);assert.equal(g.player.action.kind,'objective');g.completeAction(g.player);}
  g.update(B.step);assert.equal(g.result.team,'hiders');assert.equal(g.player.objectives,3);
});
test('último sobrevivente sorteia procurador somente depois da preparação',()=>{
  const g=make({mode:'last'});assert.equal(g.seekers().length,0);g.prepLeft=.01;g.update(B.step);assert.equal(g.seekers().length,1);assert.equal(g.phase,'active');
});
test('Relâmpago usa arena menor, um toque e recargas menores',()=>{
  const g=make({mode:'lightning'});assert.equal(g.duration,90);assert.equal(g.mode.hits,1);assert.ok(g.map.bounds.w<g.map.cols-2);g.ability(g.player,'primary');assert.ok(Math.abs(g.player.cooldowns.distraction-7.8)<1e-10);
});
test('preset personalizado altera regras e desliga habilidades',()=>{
  const g=make({mode:'custom',custom:{seekers:2,speed:125,stamina:150,duration:60,hideouts:8,abilities:false}});
  assert.equal(g.seekers().length,2);assert.equal(g.player.stamina,150);assert.equal(g.map.hideouts.length,8);assert.equal(g.duration,60);g.ability(g.player,'primary');assert.equal(g.noises.length,0);
});
test('o ruído guarda uma estimativa e a visão não atravessa paredes',()=>{
  const g=make({role:'seeker'}),s=g.player,h=g.hiders()[0];g.phase='active';Object.assign(s,{x:11*40+20,y:6*40+20});Object.assign(h,{x:13*40+20,y:6*40+20});s.angle=0;
  assert.equal(g.visible(s,h),false);g.noise(h,1,'Teste');assert.equal(s.memory.source,'noise');assert.notDeepEqual({x:s.memory.x,y:s.memory.y},{x:h.x,y:h.y});
});
test('pathfinding contorna uma porta trancada ou informa rota indisponível',()=>{
  const map=new GameMap(maps[0]),door=map.doors[0];door.locked=true;const route=findPath(map,map.spawns[0],map.spawns[1]);
  assert.ok(route.every(p=>!map.solid(p.x,p.y)));
});
test('a sessão local produz snapshots a partir de comandos, sem mutar a cópia',()=>{
  const g=make(),session=new LocalSession(g);session.sendCommand(g.player.id,{x:1,y:0});session.tick(B.step);const snapshot=session.snapshot();assert.equal(snapshot.tick,1);snapshot.actors[0].x=-1;assert.notEqual(g.player.x,-1);
});
test('não permite entrar durante uma revista nem ignorar a recarga do esconderijo',()=>{
  const g=make(),p=g.player,s=g.seekers()[0],h=g.map.hideouts[0];g.phase='active';Object.assign(p,{x:h.x,y:h.y});Object.assign(s,{x:h.x+25,y:h.y});
  g.interact(s);g.interact(p);assert.equal(p.action,null);g.completeAction(s);g.interact(p);assert.equal(p.action,null);assert.equal(h.cooldown,B.hideSearchCooldown);
});
test('uma estação não pode ser acelerada por interações simultâneas',()=>{
  const g=make({mode:'hunt'}),p=g.player,other=g.hiders()[1],o=g.activeObjective();Object.assign(p,{x:o.x,y:o.y});Object.assign(other,{x:o.x,y:o.y});g.interact(p);g.interact(other);assert.equal(p.action.kind,'objective');assert.equal(other.action,null);
});
test('trancar bloqueia toda a passagem sem prender quem trancou dentro da colisão',()=>{
  const g=make(),p=g.player,door=g.map.doors[0];Object.assign(p,{x:door.x,y:door.y});g.contextAction(p);assert.equal(p.action.kind,'lock');g.completeAction(p);
  assert.equal(door.locked,true);assert.equal(g.map.solid(door.x,door.y+door.height/2-5),true);assert.ok(g.map.circleClear(p.x,p.y));
});
test('armadilhas atordoam por 1,5s e são consumidas',()=>{
  const g=make(),p=g.player,s=g.seekers()[0];g.phase='active';g.ability(p,'trap');Object.assign(s,{x:p.x,y:p.y});s.human=true;advance(g,.8);assert.equal(g.traps.length,0);assert.ok(s.stunned>1.3);
});
test('o fôlego esgotado causa dois segundos de ruído alto',()=>{
  const g=make(),p=g.player,h=g.map.hideouts[0];Object.assign(p,{x:h.x,y:h.y,hiding:h,breath:1});h.occupants.add(p.id);advance(g,.1,{breath:true});assert.ok(p.gasp>1.9);assert.ok(g.noises.some(n=>n.label==='Ofegando!'));
});
test('todos os modos encerram partidas completas com bots e números finitos',()=>{
  for(const mode of ['classic','infection','hunt','last','lightning','custom']){
    const g=make({mode,custom:{duration:60}});g.player.human=false;
    for(let i=0;i<20000&&g.phase!=='finished';i++){g.update(1/30,botCommand(g,g.player,1/30));g.drainEvents();}
    assert.equal(g.phase,'finished',mode);assert.ok(g.actors.every(a=>Number.isFinite(a.x)&&Number.isFinite(a.stamina)),mode);
  }
});
