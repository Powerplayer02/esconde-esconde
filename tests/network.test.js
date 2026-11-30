import test from 'node:test';
import assert from 'node:assert/strict';
import { io as client } from 'socket.io-client';
import { createGameServer } from '../server/index.js';
import { RoomManager, publicRoom, sanitizeName, validateSettings, computeCanStart } from '../server/rooms.js';
import { C2S, S2C, CODE_ALPHABET, validateCommand } from '../shared/protocol.js';
import { RateLimiter } from '../server/rate-limiter.js';

const waitEvent=(socket,event,predicate=()=>true,timeout=2500)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>{socket.off(event,listener);reject(new Error(`Tempo esgotado: ${event}`));},timeout);function listener(data){if(!predicate(data))return;clearTimeout(timer);socket.off(event,listener);resolve(data);}socket.on(event,listener);});
const rpc=(socket,event,payload={})=>new Promise((resolve,reject)=>socket.timeout(2500).emit(event,payload,(error,response)=>error?reject(error):resolve(response)));
async function setup(t,limits={}){
  const app=await createGameServer({disableIpLimits:true,limits:{countdownMs:40,resultMs:80,graceMs:300,...limits}}),address=await app.listen(0,'127.0.0.1');
  const url=`http://127.0.0.1:${address.port}`,sockets=[];
  t.after(async()=>{for(const s of sockets)s.disconnect();await app.close();});
  async function connect(version=1){const socket=client(url,{auth:{version},transports:['websocket'],reconnection:false,forceNew:true,autoConnect:false});sockets.push(socket);const ready=waitEvent(socket,version===1?'connect':'connect_error');socket.connect();const result=await ready;return version===1?socket:result;}
  return {app,url,connect};
}
async function pair(t,limits={}){const env=await setup(t,limits),a=await env.connect(),b=await env.connect();const created=await rpc(a,C2S.CREATE,{name:'Lucas'}),joined=await rpc(b,C2S.JOIN,{code:created.room.id.toLowerCase(),name:'Alice'});return {...env,a,b,created,joined};}
async function startPair(env){await rpc(env.a,C2S.ROLE,{playerId:env.created.you.playerId,role:'seeker'});await rpc(env.b,C2S.READY,{ready:true});const first=waitEvent(env.a,S2C.START),second=waitEvent(env.b,S2C.START);assert.equal((await rpc(env.a,C2S.START)).ok,true);const starts=await Promise.all([first,second]);return starts;}

test('códigos únicos na gerência, capacidade limitada e nomes normalizados',()=>{
  const manager=new RoomManager(),codes=[];for(let i=0;i<50;i++)codes.push(manager.create('Pessoa '+i,{},'s'+i).room.id);
  assert.equal(new Set(codes).size,50);assert.ok(codes.every(code=>code.length===4&&[...code].every(c=>CODE_ALPHABET.includes(c))));
  assert.throws(()=>manager.create('Pessoa extra',{},'extra'),{code:'SERVER_FULL'});
  assert.equal(sanitizeName('  Lucas\u0000  '),'Lucas');for(const name of ['ab','admin','😀😀😀'])assert.throws(()=>sanitizeName(name),{code:'NAME_INVALID'});
});
test('schema rejeita números fracionários, modos não lançados e campos desconhecidos',()=>{
  assert.throws(()=>validateSettings({maxPlayers:2.5}));assert.throws(()=>validateSettings({mode:'infection'}),{code:'UNSUPPORTED_MODE'});assert.throws(()=>validateSettings({x:500}));
  assert.equal(validateCommand({x:NaN,y:0}),null);assert.equal(validateCommand({x:0,y:0,position:{x:500}}),null);const diagonal=validateCommand({x:1,y:1,sprint:true});assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<1e-10);
});
test('tokens e hashes nunca entram no estado público, inclusive após expiração',()=>{
  let now=1000;const manager=new RoomManager({now:()=>now,limits:{graceMs:100}}),created=manager.create('Lucas',{},'a');const joined=manager.join(created.room.id,'Alice','b');
  assert.ok(!JSON.stringify(publicRoom(created.room)).includes(created.token));assert.ok(!JSON.stringify(publicRoom(created.room)).includes('tokenHash'));
  manager.disconnect(created.room,created.player);assert.equal(created.room.hostId,joined.player.id);now+=101;manager.sweep();assert.equal(created.room.players.has(created.player.id),false);
  assert.throws(()=>manager.resume(created.room.id,created.player.id,created.token,'c'),{code:'SESSION_INVALID'});
});
test('host único mantém reserva por 30s, sem apontar para um host desconectado',()=>{
  let now=100;const manager=new RoomManager({now:()=>now}),created=manager.create('Lucas',{},'a');manager.disconnect(created.room,created.player);assert.equal(created.room.hostId,null);
  now+=20000;const resumed=manager.resume(created.room.id,created.player.id,created.token,'b');assert.equal(resumed.player.id,created.player.id);assert.equal(created.room.hostId,created.player.id);
});
test('início exige pessoas conectadas, ready e ao menos um candidato a procurador',()=>{
  const manager=new RoomManager(),{room,player}=manager.create('Lucas',{},'a'),other=manager.join(room.id,'Alice','b').player;
  assert.equal(computeCanStart(room).canStart,false);manager.ready(room,other,true);assert.equal(computeCanStart(room).canStart,true);
  manager.assignRole(room,player,player.id,'hider');manager.assignRole(room,player,other.id,'hider');manager.ready(room,other,true);assert.ok(computeCanStart(room).startBlockers.includes('NEED_ONE_SEEKER'));
});
test('rate limiter limpa janelas e IDs de conexões encerradas',()=>{
  let now=100;const limiter=new RateLimiter(()=>now);assert.equal(limiter.allow('a:input',2,100),true);assert.equal(limiter.allow('a:input',2,100),true);assert.equal(limiter.allow('a:input',2,100),false);now+=101;assert.equal(limiter.allow('a:input',2,100),true);limiter.deletePrefix('a:');assert.equal(limiter.buckets.size,0);
});
test('dois sockets criam, entram, ficam prontos e recebem a mesma rodada',async t=>{
  const env=await pair(t);assert.equal(env.created.protocolVersion,1);assert.equal(env.joined.room.players.length,2);assert.ok(env.created.you.sessionToken);assert.equal(JSON.stringify(env.joined.room).includes(env.created.you.sessionToken),false);
  const [a,b]=await startPair(env);assert.equal(a.seed,b.seed);assert.deepEqual(a.players,b.players);assert.equal(a.players.filter(p=>p.role==='seeker').length,1);assert.notEqual(a.actorId,b.actorId);
});
test('erros distintos: código inexistente, nome repetido, sala cheia e troca sem sair',async t=>{
  const {a,b,connect,created}=await pair(t),c=await connect();
  assert.equal((await rpc(c,C2S.JOIN,{code:'----',name:'Carol'})).code,'ROOM_NOT_FOUND');
  assert.equal((await rpc(c,C2S.JOIN,{code:created.room.id,name:'lucas'})).code,'NAME_TAKEN');
  await rpc(a,C2S.SETTINGS,{patch:{maxPlayers:2}});assert.equal((await rpc(c,C2S.JOIN,{code:created.room.id,name:'Carol'})).code,'ROOM_FULL');
  assert.equal((await rpc(b,C2S.CREATE,{name:'Alice'})).code,'ALREADY_IN_ROOM');
});
test('membro não altera settings, não expulsa e não inicia',async t=>{
  const {b,created}=await pair(t);
  for(const [event,payload]of [[C2S.SETTINGS,{patch:{mapId:'school'}}],[C2S.KICK,{playerId:created.you.playerId}],[C2S.START,{}]])assert.equal((await rpc(b,event,payload)).code,'NOT_HOST');
});
test('desconexão transfere anfitrião e retomada preserva ID sem recuperar host',async t=>{
  const env=await pair(t,{graceMs:1500}),changed=waitEvent(env.b,S2C.STATE,({room})=>room.hostId===env.joined.you.playerId);
  env.a.disconnect();await changed;const restored=await env.connect();const response=await rpc(restored,C2S.RESUME,{roomCode:env.created.room.id,...env.created.you});
  assert.equal(response.ok,true);assert.equal(response.resumed,true);assert.equal(response.you.playerId,env.created.you.playerId);assert.equal(response.room.hostId,env.joined.you.playerId);
});
test('token errado, reutilização simultânea e sessão expirada falham sem vazar dados',async t=>{
  const env=await pair(t,{graceMs:150}),c=await env.connect();
  assert.equal((await rpc(c,C2S.RESUME,{roomCode:env.created.room.id,playerId:env.created.you.playerId,sessionToken:env.created.you.sessionToken})).ok,false);
  const disconnected=waitEvent(env.b,S2C.DISCONNECTED);env.a.disconnect();await disconnected;
  const bad=await rpc(c,C2S.RESUME,{roomCode:env.created.room.id,playerId:env.created.you.playerId,sessionToken:'incorreto'});assert.equal(bad.code,'SESSION_INVALID');assert.equal(bad.room,undefined);
  env.app.manager.rooms.get(env.created.room.id).players.get(env.created.you.playerId).disconnectedAt-=200;
  assert.equal((await rpc(c,C2S.RESUME,{roomCode:env.created.room.id,...env.created.you})).code,'SESSION_INVALID');
});
test('desconectar durante contagem cancela o início e limpa ready',async t=>{
  const env=await pair(t,{countdownMs:1000});await rpc(env.b,C2S.READY,{ready:true});await rpc(env.a,C2S.START);
  const canceled=waitEvent(env.a,S2C.STATE,({room})=>room.state==='LOBBY');env.b.disconnect();const {room}=await canceled;assert.equal(room.seed,null);assert.equal(room.players.find(p=>p.id===env.joined.you.playerId).ready,false);
});
test('kick remove sessão e uma sala vazia é coletada imediatamente',async t=>{
  const env=await pair(t),kicked=waitEvent(env.b,S2C.KICKED);await rpc(env.a,C2S.KICK,{playerId:env.joined.you.playerId});await kicked;
  assert.equal((await rpc(env.b,C2S.RESUME,{roomCode:env.created.room.id,...env.joined.you})).code,'SESSION_INVALID');
  await rpc(env.a,C2S.LEAVE);assert.equal(env.app.manager.rooms.size,0);
});
test('snapshots escondem adversários ocultos e memória, inclusive para espectadores',async t=>{
  const env=await pair(t);await startPair(env);const room=env.app.manager.get(env.created.room.id),runtime=room.runtime,g=runtime.game;
  const a=room.players.get(env.created.you.playerId),b=room.players.get(env.joined.you.playerId),hide=g.map.hideouts.find(h=>h.perfect),hider=g.actors[b.actorId];
  g.phase='active';Object.assign(hider,{x:hide.x,y:hide.y,hiding:hide});hide.occupants.add(hider.id);
  const snapshot=runtime.snapshot(a);assert.ok(!snapshot.actors.some(p=>p.id===hider.id));const serialized=JSON.stringify(snapshot);for(const field of ['occupants','tokenHash','sessionToken','threatMemory'])assert.equal(serialized.includes(field),false);
  const spectator=await env.connect(),joined=await rpc(spectator,C2S.JOIN,{code:room.id,name:'Carol',spectate:true});assert.equal(joined.ok,true);const viewer=room.players.get(joined.you.playerId),view=runtime.snapshot(viewer);assert.equal(view.readOnly,true);assert.ok(!view.actors.some(p=>p.id===hider.id));
});
test('input é intenção: sem teleporte, sem execução extra de física e com ack sequencial',async t=>{
  const env=await pair(t);await startPair(env);const room=env.app.manager.get(env.created.room.id),runtime=room.runtime,b=room.players.get(env.joined.you.playerId),actor=runtime.game.actors[b.actorId],initial={x:actor.x,y:actor.y};
  assert.equal((await rpc(env.b,C2S.INPUT,{frames:[{seq:1,command:{x:1,y:0,position:{x:500}}}]})).code,'INVALID_PAYLOAD');
  const ack=waitEvent(env.b,S2C.SNAPSHOT,s=>s.ackSeq>=3);
  assert.equal((await rpc(env.b,C2S.INPUT,{frames:[1,2,3].map(seq=>({seq,command:{x:1,y:1,sprint:true}}))})).ok,true);const snapshot=await ack;
  assert.ok(snapshot.own.x>initial.x);assert.ok(Math.hypot(snapshot.own.x-initial.x,snapshot.own.y-initial.y)<50);assert.equal(snapshot.ackSeq,3);
  assert.equal((await rpc(env.b,C2S.INPUT,{frames:[{seq:9000,command:{x:0,y:0}}]})).code,'INVALID_PAYLOAD');
});
test('reconexão durante jogo envia snapshot completo e preserva o mesmo ator',async t=>{
  const env=await pair(t,{graceMs:1500});const starts=await startPair(env),disconnected=waitEvent(env.a,S2C.DISCONNECTED);env.b.disconnect();await disconnected;
  const socket=await env.connect(),snapshot=waitEvent(socket,S2C.SNAPSHOT),start=waitEvent(socket,S2C.START);
  assert.equal((await rpc(socket,C2S.RESUME,{roomCode:env.created.room.id,...env.joined.you})).resumed,true);assert.equal((await start).actorId,starts[1].actorId);assert.equal((await snapshot).own.id,starts[1].actorId);
});
test('protocolo incompatível é recusado e health/metrics não expõem jogadores',async t=>{
  const env=await setup(t);assert.equal((await env.connect(999)).message,'PROTOCOL_MISMATCH');const health=await (await fetch(env.url+'/health')).json();assert.equal(health.ok,true);assert.equal(health.version,1);const metrics=await (await fetch(env.url+'/metrics')).json();assert.ok(Number.isFinite(metrics.tickP95Ms));assert.equal(metrics.sessionToken,undefined);
});
test('flood de 1000 inputs é bloqueado e o servidor continua respondendo',async t=>{
  const env=await pair(t);await startPair(env);const disconnected=waitEvent(env.b,'disconnect');
  for(let i=0;i<1000;i++)env.b.emit(C2S.INPUT,{frames:[{seq:i+1,command:{x:999,y:0}}]});
  await disconnected;assert.ok(env.app.metrics.rejectedInputs>=12);assert.equal((await fetch(env.url+'/health')).status,200);
});
