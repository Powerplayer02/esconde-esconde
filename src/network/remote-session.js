import { Game } from '../core/game.js';
import { predictMovement } from '../sim/movement.js';
import { BALANCE as B } from '../config/balance.js';
import { C2S, S2C, validateCommand } from '../../shared/protocol.js';
import { angleDelta, clamp } from '../core/math.js';

function applyActor(game,actor,data){
  Object.assign(actor,data);actor.human=data.id===game.localActorId;
  if(data.cooldowns)actor.cooldowns={...data.cooldowns};if(data.charges)actor.charges={...data.charges};
  actor.hiding=data.silhouette?{perfect:false}:data.hiding?game.map.hideouts.find(h=>h.id===data.hiding.id)||null:null;
  actor.action=data.action?{...data.action,target:data.action.kind==='objective'?game.map.objectives[data.action.targetId]:data.action.kind==='break'||data.action.kind==='lock'?game.map.doors[data.action.targetId]:data.action.kind==='push'?game.map.furniture[data.action.targetId]:game.map.hideouts[data.action.targetId]}:null;
  return actor;
}
const cloneActor=actor=>({...actor,cooldowns:{...actor.cooldowns},charges:{...actor.charges},action:actor.action?{...actor.action}:null});
export class RemoteSession {
  constructor(socket,mapData,start){
    this.socket=socket;this.start=start;this.game=new Game(mapData,{mode:'classic',seed:start.seed,players:start.players.map(p=>({id:p.networkId,name:p.name,role:p.role}))});
    this.templates=new Map(this.game.actors.map(a=>[a.id,a]));this.game.localActorId=start.actorId;
    this.game.player=this.templates.get(start.actorId)||this.game.seekers()[0];this.game.actors=[this.game.player];this.game.network=true;this.game.readOnly=start.actorId===null;this.game.tutorial=null;
    this.seq=0;this.pending=[];this.outgoing=[];this.frames=0;this.command={x:0,y:0};this.snapshots=[];this.latest=null;this.events=[];this.offset={x:0,y:0};this.predicted=null;this.rtt=0;this.active=true;
    this.onSnapshot=snapshot=>this.receive(snapshot);socket.on(S2C.SNAPSHOT,this.onSnapshot);
  }
  sendCommand(_id,command){this.command=validateCommand({x:command.x||0,y:command.y||0,...command})||{x:0,y:0};}
  tick(dt){
    if(!this.active||!this.latest||!this.socket.connected||this.game.phase==='finished'||this.game.readOnly)return;
    const command=this.command,frame={seq:++this.seq,command};this.pending.push(frame);this.outgoing.push(frame);
    if(this.pending.length>180)this.pending.shift();
    if(this.predicted)predictMovement(this.game.map,this.predicted,command,dt,this.game);
    if(++this.frames%3===0){this.socket.emit(C2S.INPUT,{frames:this.outgoing.splice(0,6)});}
  }
  receive(snapshot){
    if(!this.active||this.latest&&snapshot.tick<this.latest.tick)return;
    const old=this.game.player,previous={x:old.x,y:old.y,hidden:!!old.hiding};this.latest=snapshot;
    const game=this.game;Object.assign(game,{phase:snapshot.phase,elapsed:snapshot.elapsed,remaining:snapshot.remaining,prepLeft:snapshot.prepLeft,tick:snapshot.tick,remainingHiders:snapshot.remainingHiders,readOnly:snapshot.readOnly,result:snapshot.result});
    game.map.blackouts=[...snapshot.map.blackouts];
    for(const key of ['doors','furniture','hideouts','objectives'])for(const state of snapshot.map[key]){const target=game.map[key].find(item=>item.id===state.id);if(target)Object.assign(target,state);}
    game.footprints=snapshot.footprints;game.noises=snapshot.noises;game.traps=snapshot.traps;
    this.events.push(...snapshot.events);this.pending=this.pending.filter(frame=>frame.seq>snapshot.ackSeq);
    if(snapshot.own&&!snapshot.readOnly){
      const actor=applyActor(game,cloneActor(this.templates.get(snapshot.own.id)),snapshot.own);this.predicted=actor;
      for(const frame of this.pending)predictMovement(game.map,actor,frame.command,B.step,game);
      const error=Math.hypot(previous.x-actor.x,previous.y-actor.y);
      this.offset=error>4&&error<90&&previous.hidden===!!actor.hiding?{x:previous.x-actor.x,y:previous.y-actor.y}:{x:0,y:0};
    }else this.predicted=null;
    this.snapshots.push({time:performance.now(),snapshot});if(this.snapshots.length>12)this.snapshots.shift();
    this.render(0);
  }
  render(dt){
    if(!this.latest)return;
    const now=performance.now(),latest=this.latest,game=this.game,age=now-this.snapshots.at(-1).time;
    this.interpolationDelay=clamp(150+Math.max(0,age-100),150,300);const renderAt=now-this.interpolationDelay;
    let before=this.snapshots[0],after=this.snapshots.at(-1);
    for(let i=1;i<this.snapshots.length;i++)if(this.snapshots[i].time>=renderAt){before=this.snapshots[i-1];after=this.snapshots[i];break;}
    const amount=clamp((renderAt-before.time)/Math.max(1,after.time-before.time),0,1),actors=[];
    this.offset.x*=Math.exp(-dt*10);this.offset.y*=Math.exp(-dt*10);
    for(const data of latest.actors){
      const template=this.templates.get(data.id);if(!template)continue;
      let actor;
      if(this.predicted&&data.id===game.localActorId){actor=cloneActor(this.predicted);actor.x+=this.offset.x;actor.y+=this.offset.y;actor.human=true;}
      else{
        actor=applyActor(game,cloneActor(template),data);
        const a=before.snapshot.actors.find(p=>p.id===data.id),b=after.snapshot.actors.find(p=>p.id===data.id);
        // Desaparecimentos e esconderijos seguem o estado mais recente imediatamente.
        if(a&&b&&!data.silhouette&&!a.silhouette&&!b.silhouette){actor.x=a.x+(b.x-a.x)*amount;actor.y=a.y+(b.y-a.y)*amount;actor.angle=a.angle+angleDelta(b.angle,a.angle)*amount;}
      }
      actors.push(actor);
    }
    game.actors=actors;game.player=actors.find(a=>a.id===latest.observerId)||game.player;
  }
  drainEvents(){const events=this.events;this.events=[];return events;}
  snapshot(){return this.latest;}
  close(){this.active=false;this.socket.off(S2C.SNAPSHOT,this.onSnapshot);this.pending=[];this.outgoing=[];}
}
