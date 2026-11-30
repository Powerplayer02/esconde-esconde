import { BALANCE as B } from '../config/balance.js';

// O servidor e a predição usam exatamente os mesmos custos e colisões.
export function advanceActorTimers(actor,dt) {
  for(const key of Object.keys(actor.cooldowns))actor.cooldowns[key]=Math.max(0,actor.cooldowns[key]-dt);
  for(const key of ['invulnerable','exhaustion','gasp','stunned','revealed','regenWait'])actor[key]=Math.max(0,actor[key]-dt);
}
export function stepLocomotion(map,actor,command,dt,rules) {
  actor.moving=false;actor.sprinting=false;
  if(actor.captured||actor.stunned>0||(actor.role==='seeker'&&rules.phase==='preparation'))return {exhausted:false};
  if(Number.isFinite(command.angle))actor.angle=command.angle;
  actor.crouched=actor.role==='hider'&&!!command.crouch;
  const moving=Math.hypot(command.x||0,command.y||0)>.1;
  if(moving&&!actor.hiding&&!actor.action){
    actor.moving=true;
    if(!Number.isFinite(command.angle))actor.angle=Math.atan2(command.y,command.x);
    const seeker=actor.role==='seeker';
    if(seeker&&command.sprint&&actor.cooldowns.sprint<=0&&actor.sprintLeft<=0&&actor.stamina>30){actor.sprintLeft=B.seekerSprintDuration;actor.cooldowns.sprint=B.seekerSprintCooldown+B.seekerSprintDuration;}
    const sprint=!actor.crouched&&actor.exhaustion<=0&&actor.stamina>0&&(seeker?actor.sprintLeft>0:command.sprint);
    actor.sprinting=!!sprint;
    let speed=(seeker?B.seekerSpeed:B.hiderSpeed)*rules.speedScale;
    if(sprint){speed*=seeker?B.seekerSprintMultiplier:B.sprintMultiplier;actor.stamina-=(seeker?B.seekerDrain:B.sprintDrain)*dt;actor.regenWait=B.regenDelay;}
    if(actor.crouched)speed*=B.crouchMultiplier;
    if(actor.invulnerable>0&&!seeker)speed*=1.22;
    const length=Math.max(1,Math.hypot(command.x||0,command.y||0));
    map.move(actor,(command.x||0)/length*speed*dt,(command.y||0)/length*speed*dt);
  }
  actor.sprintLeft=Math.max(0,actor.sprintLeft-dt);
  const exhausted=actor.stamina<=0&&actor.sprinting;
  if(exhausted){actor.stamina=0;actor.exhaustion=B.exhaustionDuration;actor.gasp=B.gaspDuration;actor.sprintLeft=0;}
  if(!actor.sprinting&&actor.regenWait<=0)actor.stamina=Math.min(rules.staminaMax,actor.stamina+B.staminaRegen*dt);
  return {exhausted};
}
export function predictMovement(map,actor,command,dt,rules) {
  if(actor.captured)return;
  advanceActorTimers(actor,dt);stepLocomotion(map,actor,command,dt,rules);
}
