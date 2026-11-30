import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Game } from '../src/core/game.js';
import { randomGenerator } from '../src/core/math.js';
import { predictMovement } from '../src/sim/movement.js';
import { BALANCE as B } from '../src/config/balance.js';
import { GameRuntime, TagHistory } from '../server/game-runtime.js';
import { RoomManager } from '../server/rooms.js';
const maps=await Promise.all(['house','school','warehouse'].map(id=>readFile(new URL(`../maps/${id}.json`,import.meta.url),'utf8').then(JSON.parse)));
const humans=[{id:'a',name:'Lucas',role:'hider'},{id:'b',name:'Alice',role:'seeker'}];
const state=g=>({tick:g.tick,phase:g.phase,remaining:g.remaining,actors:g.actors.map(a=>({x:a.x,y:a.y,stamina:a.stamina,fear:a.fear,breath:a.breath,cooldowns:a.cooldowns,hits:a.hits,hiding:a.hiding?.id??null}))});
test('propriedades: 60 sementes de entradas válidas preservam paredes e limites de recursos',()=>{
  for(let seed=1;seed<=60;seed++){
    const g=new Game(maps[seed%3],{seed,players:humans}),random=randomGenerator(seed);
    for(let i=0;i<600;i++){
      const commands=new Map(g.actors.map(a=>[a.id,{x:random()*2-1,y:random()*2-1,sprint:random()>.4,crouch:random()>.8,breath:random()>.7}]));g.update(B.step,{},commands);g.drainEvents();
      for(const a of g.actors){assert.ok(g.map.circleClear(a.x,a.y),`Parede: seed ${seed}, tick ${i}`);assert.ok(a.stamina>=0&&a.stamina<=100);assert.ok(a.breath>=0&&a.breath<=100);assert.ok(a.fear>=0&&a.fear<=100);}
    }
  }
});
test('mesma semente e comandos produzem os mesmos estados em dois motores',()=>{
  const one=new Game(maps[0],{seed:987,players:humans}),two=new Game(maps[0],{seed:987,players:humans}),random=randomGenerator(54);
  for(let i=0;i<1200;i++){const commands=new Map(one.actors.map(a=>[a.id,{x:random()*2-1,y:random()*2-1,sprint:random()>.5,primary:i%130===0,interact:i%90===0}]));one.update(B.step,{},commands);two.update(B.step,{},commands);one.drainEvents();two.drainEvents();}
  assert.deepEqual(state(one),state(two));
});
test('predição compartilha a mesma movimentação, stamina e recargas do servidor',()=>{
  const g=new Game(maps[0],{seed:123,players:humans}),p=g.player,predicted={...p,cooldowns:{...p.cooldowns},charges:{...p.charges}},random=randomGenerator(11);
  for(let i=0;i<900;i++){
    const command={x:random()*2-1,y:random()*2-1,sprint:random()>.3,crouch:random()>.9};g.update(B.step,{},new Map([[p.id,command]]));predictMovement(g.map,predicted,command,B.step,g);g.drainEvents();
    for(const key of ['x','y','stamina','sprintLeft','regenWait','exhaustion'])assert.equal(predicted[key],p[key],`${key} no tick ${i}`);
  }
});
test('uma ação permanece pendente quando a fila precisa descartar movimentos antigos',()=>{
  const manager=new RoomManager(),{room,player}=manager.create('Lucas',{},'a'),other=manager.join(room.id,'Alice','b').player;
  player.role='hider';other.role='seeker';room.seed=1;const runtime=new GameRuntime(room,[player,other],maps[0]);
  for(let first=1;first<=13;first+=3)runtime.acceptInput(player,{frames:[first,first+1,first+2].map(seq=>({seq,command:{x:0,y:0,interact:seq===1}}))},Date.now());
  assert.equal(runtime.inputs.get(player.id).queue.length,12);assert.ok(runtime.inputs.get(player.id).queue[0].command.interact);
  runtime.update(Date.now());assert.equal(runtime.game.actors[player.actorId].action?.kind,'enter');
});
test('compensação de contato usa só 250ms de histórico e não atravessa paredes',()=>{
  const g=new Game(maps[0],{players:humans,seed:1}),h=g.actors[0],s=g.actors[1],history=new TagHistory();g.phase='active';Object.assign(s,{x:180,y:180,angle:0});Object.assign(h,{x:200,y:180,moving:true});history.record(g);
  g.elapsed=.2;h.x=225;assert.equal(history.contact(g,s,h),true);g.elapsed=.5;assert.equal(history.contact(g,s,h),false);
  g.elapsed=.6;s.x=460;h.x=540;history.record(g);assert.equal(history.contact(g,s,h),false);
});
