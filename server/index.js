import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { Server } from 'socket.io';
import { RoomManager, LobbyError, publicRoom } from './rooms.js';
import { RateLimiter } from './rate-limiter.js';
import { GameRuntime } from './game-runtime.js';
import { C2S, S2C, ERR, PROTOCOL_VERSION, LIMITS } from '../shared/protocol.js';
import { BALANCE as B } from '../src/config/balance.js';

const ROOT=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
const isRecord=p=>p&&typeof p==='object'&&!Array.isArray(p);
export async function createGameServer(options={}){
  const maps=new Map(await Promise.all(['house','school','warehouse'].map(async id=>[id,JSON.parse(await readFile(path.join(ROOT,'maps',id+'.json'),'utf8'))])));
  const metrics={rejectedInputs:0,snapshots:0,droppedTicks:0,tickDurations:[]},started=Date.now();
  const origins=new Set((process.env.CORS_ORIGIN||'https://powerplayer02.github.io,http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173,http://127.0.0.1:4173').split(',').map(s=>s.trim()).filter(Boolean));
  if(process.env.RENDER_EXTERNAL_URL)origins.add(process.env.RENDER_EXTERNAL_URL);
  const allowOrigin=(origin,host)=>{if(!origin)return true;try{return origins.has(origin)||new URL(origin).host===host;}catch{return false;}};
  let manager;
  const server=createServer(async(req,res)=>{
    const origin=req.headers.origin;if(origin&&allowOrigin(origin,req.headers.host))res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('X-Content-Type-Options','nosniff');
    try{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/health'||url.pathname==='/metrics'){
        const base={ok:true,version:PROTOCOL_VERSION,rooms:manager.rooms.size,players:[...manager.rooms.values()].reduce((n,r)=>n+r.players.size,0),uptimeSeconds:Math.floor((Date.now()-started)/1000)};
        if(url.pathname==='/metrics'){const ticks=[...metrics.tickDurations].sort((a,b)=>a-b);Object.assign(base,{rejectedInputs:metrics.rejectedInputs,snapshots:metrics.snapshots,droppedTicks:metrics.droppedTicks,tickP95Ms:Number((ticks[Math.floor(ticks.length*.95)]||0).toFixed(3))});}
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(base));return;
      }
      const name=decodeURIComponent(url.pathname),relative=name==='/'?'index.html':name.slice(1);
      if(!['index.html','styles.css','network-config.json'].includes(relative)&&!['src/','maps/','assets/','shared/'].some(prefix=>relative.startsWith(prefix))){res.writeHead(404);res.end('Não encontrado');return;}
      const file=path.resolve(ROOT,relative);if(!file.startsWith(ROOT+path.sep)||relative.split(/[\\/]/).some(p=>p==='..'||p.startsWith('.'))){res.writeHead(403);res.end('Acesso negado');return;}
      const contents=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(contents);
    }catch{res.writeHead(404);res.end('Não encontrado');}
  });
  const io=new Server(server,{maxHttpBufferSize:16_384,perMessageDeflate:false,cors:{origin:(origin,callback)=>callback(null,!origin||origins.has(origin)),methods:['GET','POST']},allowRequest:(req,callback)=>callback(null,allowOrigin(req.headers.origin,req.headers.host))});
  const limiter=new RateLimiter(),wire=(p,event,payload)=>{if(p.connected&&p.socketId)io.to(p.socketId).emit(event,payload);};
  function broadcast(room){
    if(room.lastBroadcastHost!==room.hostId){io.to(room.id).emit(S2C.HOST,{newHostId:room.hostId});room.lastBroadcastHost=room.hostId;}
    io.to(room.id).emit(S2C.STATE,{room:publicRoom(room)});
  }
  manager=new RoomManager({limits:options.limits,now:options.now,onChange:broadcast,
    onStart:(room,players)=>{room.runtime=new GameRuntime(room,players,maps.get(room.settings.mapId));for(const p of room.players.values())if(p.connected){wire(p,S2C.START,room.runtime.startPayload(p));wire(p,S2C.SNAPSHOT,room.runtime.snapshot(p));}},
    onRemove:(room,p)=>{room.runtime?.remove(p);const sock=io.sockets.sockets.get(p.socketId);if(sock){sock.leave(room.id);sock.data.context=null;}},
    onClose:(room,reason)=>{io.to(room.id).emit(S2C.CLOSED,{reason});for(const p of room.players.values()){const sock=io.sockets.sockets.get(p.socketId);if(sock){sock.leave(room.id);sock.data.context=null;}}},
  });
  io.use((socket,next)=>{if(socket.handshake.auth?.version!==PROTOCOL_VERSION)return next(new Error('PROTOCOL_MISMATCH'));next();});
  io.on('connection',socket=>{
    socket.data.context=null;socket.data.anomalies=[];
    const context=()=>{const ctx=socket.data.context;if(!ctx)throw new LobbyError('NOT_IN_LOBBY');const room=manager.get(ctx.code),player=room.players.get(ctx.id);if(!player||player.socketId!==socket.id||!player.connected)throw new LobbyError('SESSION_INVALID');return {room,player};};
    const unbound=()=>{if(socket.data.context)throw new LobbyError('ALREADY_IN_ROOM');};
    function fail(error,event,ack){
      const code=error instanceof LobbyError?error.code:'INVALID_PAYLOAD';
      if(code==='RATE_LIMITED'||code==='INVALID_PAYLOAD'){
        const now=Date.now();socket.data.anomalies=socket.data.anomalies.filter(t=>now-t<60_000);socket.data.anomalies.push(now);metrics.rejectedInputs++;
      }
      socket.emit(event===C2S.RESUME?S2C.RESUME_FAILED:S2C.ERROR,{code,reason:code,message:ERR[code]||ERR.INVALID_PAYLOAD});if(typeof ack==='function')ack({ok:false,code,message:ERR[code]||ERR.INVALID_PAYLOAD});
      if(socket.data.anomalies.length>=12){socket.emit(S2C.KICKED,{reason:'INVALID_INPUT'});socket.disconnect(true);}
    }
    const rates={ [C2S.CREATE]:[3,60_000],[C2S.JOIN]:[10,60_000],[C2S.READY]:[20,10_000],[C2S.SETTINGS]:[10,10_000],[C2S.INPUT]:[25,1_000],[C2S.PING]:[5,1_000] };
    function handle(event,fn){socket.on(event,(payload={},ack)=>{if(typeof payload==='function'){ack=payload;payload={};}try{
      const [max,window]=rates[event]||[20,10_000];
      if(!limiter.allow(socket.id+':'+event,max,window))throw new LobbyError('RATE_LIMITED');
      if(!options.disableIpLimits&&[C2S.CREATE,C2S.JOIN,C2S.RESUME].includes(event)&&!limiter.allow('ip:'+socket.handshake.address+':'+event,event===C2S.CREATE?3:20,60_000))throw new LobbyError('RATE_LIMITED');
      if(!isRecord(payload))throw new LobbyError('INVALID_PAYLOAD');
      const result=fn(payload);if(typeof ack==='function')ack({ok:true,...result});
    }catch(error){fail(error,event,ack);}});}
    function bind({room,player,token},resumed=false){
      socket.data.context={code:room.id,id:player.id};socket.join(room.id);
      const payload={room:publicRoom(room),you:{playerId:player.id,sessionToken:token,isHost:room.hostId===player.id},protocolVersion:PROTOCOL_VERSION,resumed};
      socket.emit(S2C.JOINED,payload);broadcast(room);
      if(room.runtime){room.runtime.clearInput(player,resumed);socket.emit(S2C.START,room.runtime.startPayload(player));socket.emit(S2C.SNAPSHOT,room.runtime.snapshot(player));if(room.state==='ENDED')socket.emit(S2C.END,{result:room.runtime.result(player),nextRoundAt:room.nextRoundAt});}
      return payload;
    }
    handle(C2S.CREATE,p=>{unbound();return bind(manager.create(p.name,p.settings||{},socket.id));});
    handle(C2S.JOIN,p=>{unbound();if(typeof p.spectate!=='undefined'&&typeof p.spectate!=='boolean')throw new LobbyError('INVALID_PAYLOAD');return bind(manager.join(p.code,p.name,socket.id,p.spectate===true));});
    handle(C2S.RESUME,p=>{unbound();const result=manager.resume(p.roomCode,p.playerId,p.sessionToken,socket.id);const joined=bind(result,true);io.to(result.room.id).emit(S2C.RECONNECTED,{playerId:result.player.id});return joined;});
    handle(C2S.LEAVE,()=>{const {room,player}=context();socket.leave(room.id);socket.data.context=null;manager.remove(room,player);return {};});
    handle(C2S.READY,p=>{const c=context();manager.ready(c.room,c.player,p.ready);return {};});
    handle(C2S.SETTINGS,p=>{const c=context();manager.settings(c.room,c.player,p.patch);return {};});
    handle(C2S.ROLE,p=>{const c=context();manager.assignRole(c.room,c.player,p.playerId,p.role);return {};});
    handle(C2S.START,()=>{const c=context();manager.start(c.room,c.player);io.to(c.room.id).emit(S2C.STARTING,{countdown:manager.limits.countdownMs,endsAt:c.room.countdownEndsAt});return {};});
    handle(C2S.CANCEL,()=>{const c=context();manager.cancel(c.room,c.player);return {};});
    handle(C2S.AGAIN,()=>{const c=context();manager.again(c.room,c.player);return {};});
    handle(C2S.KICK,p=>{const c=context();manager.host(c.room,c.player);if(p.playerId===c.player.id)throw new LobbyError('INVALID_PAYLOAD');const target=c.room.players.get(p.playerId);if(!target)throw new LobbyError('INVALID_PAYLOAD');wire(target,S2C.KICKED,{reason:'HOST_KICK'});manager.remove(c.room,target);return {};});
    handle(C2S.AFK,p=>{const c=context();if(typeof p.afk!=='boolean')throw new LobbyError('INVALID_PAYLOAD');c.player.afk=p.afk;c.room.runtime?.clearInput(c.player);broadcast(c.room);return {};});
    handle(C2S.INPUT,p=>{const c=context();if(c.room.state!=='PLAYING'||c.player.actorId===null)throw new LobbyError('NOT_IN_LOBBY');c.room.runtime.acceptInput(c.player,p,Date.now());return {};});
    handle(C2S.PING,()=>({serverTime:Date.now()}));
    socket.on('disconnect',()=>{limiter.deletePrefix(socket.id+':');try{const c=context();manager.disconnect(c.room,c.player);c.room.runtime?.clearInput(c.player);io.to(c.room.id).emit(S2C.DISCONNECTED,{playerId:c.player.id,graceEndsAt:c.player.disconnectedAt+manager.limits.graceMs});}catch{/* Socket removido por saída ou expulsão. */}});
  });
  function tick(){
    const before=performance.now();manager.sweep();
    for(const room of manager.rooms.values())if(room.state==='PLAYING'){
      room.runtime.update(Date.now());
      if(room.runtime.game.tick%3===0)for(const p of room.players.values())if(p.connected){wire(p,S2C.SNAPSHOT,room.runtime.snapshot(p));metrics.snapshots++;}
      if(room.runtime.game.result){manager.end(room);for(const p of room.players.values())if(p.connected){wire(p,S2C.SNAPSHOT,room.runtime.snapshot(p));wire(p,S2C.END,{result:room.runtime.result(p),nextRoundAt:room.nextRoundAt});}}
    }
    metrics.tickDurations.push(performance.now()-before);if(metrics.tickDurations.length>600)metrics.tickDurations.shift();limiter.sweep();
  }
  let previous=performance.now(),accumulator=0;
  const timer=options.autoLoop===false?null:setInterval(()=>{const now=performance.now();accumulator+=Math.min(.25,(now-previous)/1000);previous=now;let steps=0;while(accumulator>=B.step&&steps++<8){tick();accumulator-=B.step;}if(accumulator>=B.step){metrics.droppedTicks+=Math.floor(accumulator/B.step);accumulator%=B.step;}},1000/LIMITS.tickHz);
  return {server,io,manager,metrics,tick,async listen(port=3000,host='0.0.0.0'){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});return server.address();},async close(){if(timer)clearInterval(timer);await new Promise(resolve=>io.close(resolve));manager.rooms.clear();}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const app=await createGameServer();const address=await app.listen(Number(process.env.PORT||3000),process.env.HOST||'0.0.0.0');console.log(`Esconde-Esconde multiplayer: http://localhost:${address.port}`);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close().then(()=>process.exit(0)));
}
