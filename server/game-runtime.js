import { Game } from '../src/core/game.js';
import { BALANCE as B } from '../src/config/balance.js';
import { distance, angleDelta } from '../src/core/math.js';
import { LIMITS, ACTIONS, heldCommand, validateCommand } from '../shared/protocol.js';
import { LobbyError } from './rooms.js';

const PRIVATE_FIELDS=['id','networkId','name','role','originalRole','x','y','angle','radius','stamina','breath','fear','noise','hits','captured','invulnerable','warning','warningTarget','exhaustion','gasp','stunned','regenWait','sprintLeft','moving','sprinting','crouched','holdingBreath','flashlight','revealed','survived','score','escapes','objectives','distractions','tags','hideTime'];
const PUBLIC_FIELDS=['id','name','role','x','y','angle','radius','captured','invulnerable','warning','moving','sprinting','crouched','flashlight','stunned','revealed'];
const pick=(object,fields)=>Object.fromEntries(fields.map(key=>[key,object[key]]));
export function actorSnapshot(actor,privateView=false){
  const data=pick(actor,privateView?PRIVATE_FIELDS:PUBLIC_FIELDS);
  if(privateView){data.cooldowns={...actor.cooldowns};data.charges={...actor.charges};data.hiding=actor.hiding?{id:actor.hiding.id}:null;data.action=actor.action?{kind:actor.action.kind,targetId:actor.action.target.id,duration:actor.action.duration,left:actor.action.left,label:actor.action.label}:null;}
  else{data.silhouette=!!actor.hiding;data.action=actor.action?{kind:actor.action.kind,duration:actor.action.duration,left:actor.action.left,label:actor.action.label}:null;}
  return data;
}
export function pointVisible(game,observer,point){
  if(!observer||game.phase==='preparation'&&observer.role==='seeker'||!game.map.lineOfSight(observer,point))return false;
  return distance(observer,point)<2*B.tile||game.visible(observer,{...point,id:-1,moving:false});
}

export class TagHistory {
  constructor(){this.frames=[];}
  record(game){this.frames.push({time:game.elapsed,actors:game.actors.map(a=>({id:a.id,x:a.x,y:a.y,angle:a.angle,hidden:!!a.hiding,flashlight:a.flashlight,captured:a.captured,moving:a.moving}))});while(this.frames.length&&game.elapsed-this.frames[0].time>1)this.frames.shift();}
  contact(game,seeker,hider){
    if(seeker.offline||distance(seeker,hider)>B.tagRange*2||!game.map.lineOfSight(seeker,hider))return false;
    for(let i=this.frames.length-1;i>=0;i--){const frame=this.frames[i];if(game.elapsed-frame.time>LIMITS.lagWindowMs/1000)break;const a=frame.actors[seeker.id],b=frame.actors[hider.id];if(!a||!b||b.hidden||b.captured||distance(a,b)>B.tagRange||!game.map.lineOfSight(a,b))continue;const angle=a.flashlight?B.flashlightAngle:B.visionAngle;if(b.moving&&distance(a,b)<B.peripheralRange*B.tile||Math.abs(angleDelta(Math.atan2(b.y-a.y,b.x-a.x),a.angle))<angle/2)return true;}
    return false;
  }
}
export class GameRuntime {
  constructor(room,players,mapData){
    this.room=room;this.game=new Game(mapData,{mode:'classic',seed:room.seed,difficulty:room.settings.difficulty,players:players.map(p=>({id:p.id,name:p.name,role:p.role}))});
    this.inputs=new Map();this.history=new TagHistory();this.events=new Map();this.tickTimes=[];
    players.forEach((p,i)=>{p.actorId=i;this.inputs.set(p.id,{queue:[],receivedSeq:0,ackSeq:0,last:{x:0,y:0},lastAt:0});});
    this.game.contactResolver=(s,h)=>this.history.contact(this.game,s,h);this.history.record(this.game);
  }
  acceptInput(player,payload,now){
    const state=this.inputs.get(player.id);
    if(!state||!payload||Array.isArray(payload)||Object.keys(payload).some(k=>k!=='frames')||!Array.isArray(payload.frames)||!payload.frames.length||payload.frames.length>LIMITS.maxInputFrames)throw new LobbyError('INVALID_PAYLOAD');
    let expected=state.receivedSeq;const frames=[];
    for(const frame of payload.frames){
      if(!frame||Object.keys(frame).some(k=>!['seq','command'].includes(k))||!Number.isSafeInteger(frame.seq)||frame.seq!==expected+1)throw new LobbyError('INVALID_PAYLOAD');
      const command=validateCommand(frame.command);if(!command)throw new LobbyError('INVALID_PAYLOAD');expected=frame.seq;frames.push({seq:frame.seq,command});
    }
    if(state.queue.length+frames.length>LIMITS.maxInputQueue){
      // Descartar movimento antigo limita atraso sem executar passos extras de física.
      const removed=state.queue.splice(0,state.queue.length+frames.length-LIMITS.maxInputQueue);
      if(removed.length){state.ackSeq=removed.at(-1).seq;const next=state.queue[0]||frames[0];for(const action of ACTIONS)if(removed.some(frame=>frame.command[action]))next.command[action]=true;}
    }
    state.queue.push(...frames);state.receivedSeq=expected;state.lastAt=now;
  }
  clearInput(player,resetSequence=false){const state=this.inputs.get(player.id);if(!state)return;state.queue=[];state.last={x:0,y:0};state.ackSeq=state.receivedSeq;if(resetSequence){state.ackSeq=0;state.receivedSeq=0;}state.lastAt=0;}
  remove(player){const actor=this.game.actors[player.actorId];if(!actor)return;actor.hiding?.occupants.delete(actor.id);actor.hiding=null;actor.captured=true;actor.action=null;this.inputs.delete(player.id);}
  update(now){
    const game=this.game,commands=new Map();
    for(const p of this.room.players.values()){
      const actor=game.actors[p.actorId],state=this.inputs.get(p.id);if(!actor||!state)continue;
      actor.offline=!p.connected;
      let command={x:0,y:0};const frame=state.queue.shift();
      if(frame){state.ackSeq=frame.seq;state.last=heldCommand(frame.command);command=frame.command;}
      else if(now-state.lastAt<LIMITS.inputExpiryMs)command=heldCommand(state.last);
      if(!p.connected||p.afk)command={x:0,y:0};commands.set(actor.id,command);
    }
    if(!game.seekers().length&&game.phase!=='finished')game.finish('hiders','O procurador saiu da partida.');
    game.update(B.step,{},commands);this.history.record(game);
    const events=game.drainEvents();
    for(const p of this.room.players.values())if(p.connected){const own=game.actors[p.actorId],previous=this.events.get(p.id)||[];
      const safe=events.filter(e=>e.actorId===own?.id||['start','capture'].includes(e.type));
      this.events.set(p.id,[...previous,...safe].slice(-50));
    }
  }
  startPayload(player){return {roundId:this.room.id+':'+this.room.seed,seed:this.room.seed,settings:{...this.room.settings},mapId:this.room.settings.mapId,actorId:player.actorId,players:this.game.actors.map(a=>({id:a.id,networkId:a.networkId,name:a.name,role:a.role})),protocolVersion:1};}
  result(player){const actor=this.game.actors[player.actorId];return actor?this.game.resultFor(actor):{...this.game.result,won:false,xp:0,role:'spectating'};}
  snapshot(player){
    const game=this.game,own=player.actorId===null?null:game.actors[player.actorId],readOnly=!own||own.captured;
    const observer=readOnly?(game.seekers()[0]||game.actors.find(a=>a.role==='seeker')||own):own;
    const visible=observer?game.actors.filter(a=>a.id===observer.id||!a.captured&&(game.visible(observer,a)||game.canReveal(observer,a))):[];
    const actors=visible.map(a=>actorSnapshot(a,a.id===observer.id));
    const events=this.events.get(player.id)||[];this.events.delete(player.id);
    return {tick:game.tick,serverTime:this.room.manager.now(),ackSeq:this.inputs.get(player.id)?.ackSeq||0,phase:game.phase,elapsed:game.elapsed,remaining:game.remaining,prepLeft:game.prepLeft,remainingHiders:game.hiders().length,observerId:observer?.id??null,own:own?actorSnapshot(own,true):null,readOnly,actors,events,
      map:{blackouts:[...game.map.blackouts],doors:game.map.doors.filter(p=>pointVisible(game,observer,p)).map(p=>({id:p.id,locked:p.locked,cooldown:p.cooldown})),furniture:game.map.furniture.filter(p=>pointVisible(game,observer,p)).map(p=>({id:p.id,active:p.active,cooldown:p.cooldown})),hideouts:game.map.hideouts.filter(p=>pointVisible(game,observer,p)||own?.hiding?.id===p.id).map(p=>({id:p.id,uses:p.uses>=3?3:0,cooldown:p.cooldown})),objectives:game.map.objectives.map(p=>({id:p.id,progress:p.progress,complete:p.complete}))},
      footprints:observer?.role==='seeker'?game.footprints.filter(p=>pointVisible(game,observer,p)).map(p=>({...p})):[],
      noises:own&&!readOnly?game.noises.filter(n=>n.actorId===own.id).map(n=>({...n})):[],
      traps:game.traps.filter(t=>!readOnly&&t.owner===own?.id||pointVisible(game,observer,t)&&distance(observer,t)<80).map(t=>({...t})),result:game.result?this.result(player):null};
  }
}
