import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { CODE_ALPHABET, LIMITS, ERR } from '../shared/protocol.js';
import { randomGenerator } from '../src/core/math.js';

export class LobbyError extends Error { constructor(code){super(ERR[code]||code);this.code=code;} }
export function generateRoomCode(){return Array.from(randomBytes(4),byte=>CODE_ALPHABET[byte%CODE_ALPHABET.length]).join('');}
const tokenHash=token=>createHash('sha256').update(token).digest();
export function sanitizeName(raw){
  if(typeof raw!=='string')throw new LobbyError('NAME_INVALID');
  const name=raw.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  if([...name].length<LIMITS.nameMin||[...name].length>LIMITS.nameMax||!/[\p{L}\p{N}]/u.test(name)||new Set(['admin','server','bot','system','host']).has(name.toLowerCase()))throw new LobbyError('NAME_INVALID');
  return name;
}
export function validateSettings(patch={},current={mode:'classic',mapId:'house',difficulty:'normal',maxPlayers:5,isPrivate:true}){
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['mode','mapId','difficulty','maxPlayers','isPrivate'].includes(k)))throw new LobbyError('INVALID_PAYLOAD');
  const next={...current,...patch};
  if(next.mode!=='classic')throw new LobbyError('UNSUPPORTED_MODE');
  if(!['house','school','warehouse'].includes(next.mapId)||!['easy','normal','hard'].includes(next.difficulty)||!Number.isInteger(next.maxPlayers)||next.maxPlayers<2||next.maxPlayers>5||typeof next.isPrivate!=='boolean')throw new LobbyError('INVALID_PAYLOAD');
  return next;
}
export function computeCanStart(room){
  const blockers=[],active=[...room.players.values()].filter(p=>p.role!=='spectating');
  if(room.state!=='LOBBY')blockers.push('NOT_IN_LOBBY');
  if(active.filter(p=>p.connected).length<2)blockers.push('NEED_MORE_PLAYERS');
  if(active.some(p=>!p.connected))blockers.push('WAITING_RECONNECT');
  for(const p of active)if(p.connected&&p.id!==room.hostId&&!p.ready)blockers.push(`NOT_READY:${p.id}`);
  if(active.filter(p=>p.role==='seeker').length>1)blockers.push('NEED_ONE_SEEKER');
  if(active.length&&!active.some(p=>['unassigned','seeker'].includes(p.role)))blockers.push('NEED_ONE_SEEKER');
  if(active.length&&active.every(p=>p.role==='seeker'))blockers.push('NEED_HIDER');
  return {canStart:blockers.length===0,startBlockers:blockers};
}
export function publicRoom(room){
  return {id:room.id,state:room.state,hostId:room.hostId,settings:{...room.settings},players:[...room.players.values()].map(p=>({id:p.id,name:p.name,role:p.role,ready:p.connected&&(p.id===room.hostId||p.ready),connected:p.connected,afk:p.afk,isHost:p.id===room.hostId,joinedAt:p.joinedAt})),...computeCanStart(room),seed:room.seed,countdownEndsAt:room.countdownEndsAt,nextRoundAt:room.nextRoundAt,serverTime:room.manager.now()};
}

export class RoomManager {
  constructor(options={}){this.rooms=new Map();this.now=options.now||Date.now;this.limits={...LIMITS,...options.limits};this.onChange=options.onChange||(()=>{});this.onStart=options.onStart||(()=>{});this.onRemove=options.onRemove||(()=>{});this.onClose=options.onClose||(()=>{});this.serial=0;}
  player(name,socketId,spectate=false){const token=randomBytes(32).toString('base64url');return {player:{id:'p_'+randomBytes(10).toString('hex'),name:sanitizeName(name),socketId,tokenHash:tokenHash(token),role:spectate?'spectating':'unassigned',connected:true,ready:false,afk:false,joinedAt:this.now()+this.serial++*.001,disconnectedAt:null,actorId:null},token};}
  get(code){const room=this.rooms.get(typeof code==='string'?code.trim().toUpperCase():'');if(!room||room.state==='CLOSED')throw new LobbyError('ROOM_NOT_FOUND');return room;}
  create(name,settings,socketId){
    if(this.rooms.size>=this.limits.maxRooms)throw new LobbyError('SERVER_FULL');
    const normalized=validateSettings(settings),{player,token}=this.player(name,socketId);let id;
    for(let i=0;i<100;i++){const candidate=generateRoomCode();if(!this.rooms.has(candidate)){id=candidate;break;}}
    if(!id)throw new LobbyError('SERVER_FULL');
    player.ready=true;
    const room={id,manager:this,state:'LOBBY',hostId:player.id,settings:normalized,players:new Map([[player.id,player]]),createdAt:this.now(),lastActivityAt:this.now(),seed:null,countdownEndsAt:null,nextRoundAt:null,runtime:null};
    this.rooms.set(id,room);return {room,player,token};
  }
  join(code,name,socketId,spectate=false){
    const room=this.get(code);
    if(room.state==='STARTING')throw new LobbyError('ROOM_STARTING');
    if(room.state!=='LOBBY'&&!spectate)throw new LobbyError('ROOM_IN_PROGRESS');
    const safe=sanitizeName(name);if([...room.players.values()].some(p=>p.name.toLowerCase()===safe.toLowerCase()))throw new LobbyError('NAME_TAKEN');
    const count=[...room.players.values()].filter(p=>(p.role==='spectating')===spectate).length;
    if(count>=(spectate?this.limits.maxSpectators:room.settings.maxPlayers))throw new LobbyError('ROOM_FULL');
    const {player,token}=this.player(safe,socketId,spectate);room.players.set(player.id,player);room.lastActivityAt=this.now();return {room,player,token};
  }
  host(room,player){if(room.hostId!==player.id||!player.connected)throw new LobbyError('NOT_HOST');}
  lobby(room){if(room.state!=='LOBBY')throw new LobbyError('NOT_IN_LOBBY');}
  resetReady(room){for(const p of room.players.values())p.ready=p.id===room.hostId&&p.connected;}
  ready(room,player,ready){this.lobby(room);if(typeof ready!=='boolean')throw new LobbyError('INVALID_PAYLOAD');player.ready=player.id===room.hostId||ready;this.changed(room);}
  settings(room,player,patch){
    this.host(room,player);this.lobby(room);const next=validateSettings(patch,room.settings);
    if([...room.players.values()].filter(p=>p.role!=='spectating').length>next.maxPlayers)throw new LobbyError('ROOM_FULL');
    room.settings=next;this.resetReady(room);this.changed(room);
  }
  assignRole(room,host,id,role){
    this.host(room,host);this.lobby(room);const target=room.players.get(id);
    if(!target||!target.connected||!['unassigned','hider','seeker','spectating'].includes(role))throw new LobbyError('INVALID_PAYLOAD');
    if(role==='seeker'&&[...room.players.values()].some(p=>p.id!==id&&p.role==='seeker'))throw new LobbyError('INVALID_PAYLOAD');
    if(role==='spectating'&&id===room.hostId)throw new LobbyError('INVALID_PAYLOAD');
    if((target.role==='spectating')!==(role==='spectating')){const count=[...room.players.values()].filter(p=>(p.role==='spectating')===(role==='spectating')).length;if(count>=(role==='spectating'?this.limits.maxSpectators:room.settings.maxPlayers))throw new LobbyError('ROOM_FULL');}
    target.role=role;this.resetReady(room);this.changed(room);
  }
  start(room,host){this.host(room,host);if(!computeCanStart(room).canStart)throw new LobbyError('CANNOT_START');room.state='STARTING';room.seed=randomInt(0,2**31);room.countdownEndsAt=this.now()+this.limits.countdownMs;this.changed(room);}
  cancel(room,host){this.host(room,host);if(room.state!=='STARTING')throw new LobbyError('NOT_IN_LOBBY');this.cancelStart(room);}
  cancelStart(room){room.state='LOBBY';room.seed=null;room.countdownEndsAt=null;this.resetReady(room);this.changed(room);}
  chooseHost(room){
    const next=[...room.players.values()].filter(p=>p.connected&&p.role!=='spectating').sort((a,b)=>a.joinedAt-b.joinedAt)[0];
    room.hostId=next?.id||null;if(next)next.ready=true;
  }
  disconnect(room,player){
    if(!player.connected)return;player.connected=false;player.socketId=null;player.ready=false;player.afk=true;player.disconnectedAt=this.now();
    if(room.hostId===player.id)this.chooseHost(room);
    if(room.state==='STARTING')this.cancelStart(room);else this.changed(room);
  }
  remove(room,player){
    this.onRemove(room,player);room.players.delete(player.id);if(room.hostId===player.id)this.chooseHost(room);
    if(room.state==='STARTING')this.cancelStart(room);
    if(!room.players.size){this.close(room,'EMPTY');return;}
    if(![...room.players.values()].some(p=>p.role!=='spectating')){this.close(room,'NO_PLAYERS');return;}
    this.changed(room);
  }
  resume(code,id,token,socketId){
    let room;try{room=this.get(code);}catch{throw new LobbyError('SESSION_INVALID');}
    const p=room.players.get(id);
    if(!p||p.connected||p.disconnectedAt===null||this.now()-p.disconnectedAt>this.limits.graceMs||typeof token!=='string'||token.length>128||!timingSafeEqual(p.tokenHash,tokenHash(token)))throw new LobbyError('SESSION_INVALID');
    p.connected=true;p.socketId=socketId;p.disconnectedAt=null;p.afk=false;
    if(!room.hostId)this.chooseHost(room);this.changed(room);return {room,player:p,token};
  }
  again(room,host){
    this.host(room,host);if(room.state!=='ENDED')throw new LobbyError('NOT_IN_LOBBY');if(this.now()<room.nextRoundAt)throw new LobbyError('TOO_EARLY');
    room.state='LOBBY';room.runtime=null;room.seed=null;room.nextRoundAt=null;
    for(const p of room.players.values()){if(p.role!=='spectating')p.role='unassigned';p.actorId=null;}
    this.resetReady(room);this.changed(room);
  }
  end(room){if(room.state!=='PLAYING')return;room.state='ENDED';room.nextRoundAt=this.now()+this.limits.resultMs;this.changed(room);}
  changed(room){room.lastActivityAt=this.now();this.onChange(room);}
  close(room,reason){room.state='CLOSED';this.rooms.delete(room.id);this.onClose(room,reason);}
  sweep(){
    const now=this.now();
    for(const room of this.rooms.values()){
      for(const p of [...room.players.values()])if(!p.connected&&p.disconnectedAt!==null&&now-p.disconnectedAt>=this.limits.graceMs)this.remove(room,p);
      if(!this.rooms.has(room.id))continue;
      if(room.hostId&&!room.players.get(room.hostId)?.connected)this.chooseHost(room);
      if(room.state==='STARTING'&&now>=room.countdownEndsAt){
        if(!computeCanStart({...room,state:'LOBBY'}).canStart){this.cancelStart(room);continue;}
        const players=[...room.players.values()].filter(p=>p.connected&&p.role!=='spectating');
        const random=randomGenerator(room.seed),assigned=players.find(p=>p.role==='seeker');
        const candidates=players.filter(p=>p.role==='unassigned');
        if(!assigned&&!candidates.length){this.cancelStart(room);continue;}
        const seeker=assigned||candidates[Math.floor(random()*candidates.length)];
        for(const p of players)p.role=p===seeker?'seeker':'hider';
        room.state='PLAYING';room.countdownEndsAt=null;this.onStart(room,players);this.changed(room);
      }
      if(!room.hostId&&now-room.lastActivityAt>this.limits.emptyMs)this.close(room,'STALE');
    }
  }
}
